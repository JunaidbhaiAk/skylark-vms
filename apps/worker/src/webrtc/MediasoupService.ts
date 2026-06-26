import * as mediasoup from "mediasoup";
import { networkInterfaces } from "node:os";
import type {
  Worker,
  Router,
  PlainTransport,
  WebRtcTransport,
  Producer,
  Consumer,
  RtpCapabilities,
  RtpParameters,
  RtpCodecCapability,
} from "mediasoup/types";

function detectAnnouncedIp(): string {
  if (process.env.ANNOUNCED_IP) return process.env.ANNOUNCED_IP;
  const ifaces = networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const iface of list ?? []) {
      if (iface.family === "IPv4" && !iface.internal) return iface.address;
    }
  }
  return "127.0.0.1";
}

const ANNOUNCED_IP = detectAnnouncedIp();
console.log(`[mediasoup] ANNOUNCED_IP = ${ANNOUNCED_IP}`);

// Must match ffmpeg -payload_type and -ssrc in RtpIngestor
export const RTP_PAYLOAD_TYPE = 102;
export const RTP_SSRC = 22222222;

const H264_CODEC: RtpCodecCapability = {
  kind: "video",
  mimeType: "video/H264",
  clockRate: 90000,
  parameters: {
    "packetization-mode": 1,
    "profile-level-id": "42e01f",
    "level-asymmetry-allowed": 1,
  },
  preferredPayloadType: RTP_PAYLOAD_TYPE,
};

interface CameraIngest {
  plainTransport: PlainTransport;
  producer: Producer;
}

interface BrowserPeer {
  transport: WebRtcTransport;
  consumer: Consumer | null;
}

class MediasoupService {
  private worker: Worker | null = null;
  private router: Router | null = null;
  private ingests = new Map<string, CameraIngest>(); // cameraId → ingest
  private peers = new Map<string, BrowserPeer>(); // transportId → peer

  async init(): Promise<void> {
    this.worker = await mediasoup.createWorker({
      logLevel: "warn",
      rtcMinPort: parseInt(process.env.RTC_MIN_PORT ?? "41000"),
      rtcMaxPort: parseInt(process.env.RTC_MAX_PORT ?? "41999"),
    });

    this.worker.on("died", (err) => {
      console.error("[mediasoup] worker died:", err.message);
      process.exit(1);
    });

    this.router = await this.worker.createRouter({ mediaCodecs: [H264_CODEC] });
    console.log("[mediasoup] worker + router ready");
  }

  get rtpCapabilities(): RtpCapabilities {
    if (!this.router) throw new Error("mediasoup not initialized");
    return this.router.rtpCapabilities;
  }

  // Called when a camera stream starts — returns the UDP port ffmpeg should send RTP to
  async createCameraIngest(cameraId: string): Promise<number> {
    if (!this.router) throw new Error("mediasoup not initialized");

    this.closeCameraIngest(cameraId); // idempotent

    const plainTransport = await this.router.createPlainTransport({
      listenIp: { ip: "127.0.0.1", announcedIp: "127.0.0.1" },
      rtcpMux: true,
      comedia: true, // auto-detect ffmpeg sender from first packet
    });

    const producer = await plainTransport.produce({
      kind: "video",
      rtpParameters: {
        codecs: [
          {
            mimeType: "video/H264",
            payloadType: RTP_PAYLOAD_TYPE,
            clockRate: 90000,
            parameters: {
              "packetization-mode": 1,
              "profile-level-id": "42e01f",
              "level-asymmetry-allowed": 1,
            },
          },
        ],
        encodings: [{ ssrc: RTP_SSRC }],
      },
    });

    this.ingests.set(cameraId, { plainTransport, producer });
    return plainTransport.tuple.localPort;
  }

  closeCameraIngest(cameraId: string): void {
    const ingest = this.ingests.get(cameraId);
    if (!ingest) return;
    ingest.producer.close();
    ingest.plainTransport.close();
    this.ingests.delete(cameraId);
  }

  getProducerId(cameraId: string): string | null {
    return this.ingests.get(cameraId)?.producer.id ?? null;
  }

  isCameraStreaming(cameraId: string): boolean {
    return this.ingests.has(cameraId);
  }

  // Called by browser to set up a WebRTC receive transport
  async createBrowserTransport(): Promise<{
    id: string;
    iceParameters: object;
    iceCandidates: object[];
    dtlsParameters: object;
  }> {
    if (!this.router) throw new Error("mediasoup not initialized");

    const transport = await this.router.createWebRtcTransport({
      listenIps: [{ ip: "0.0.0.0", announcedIp: ANNOUNCED_IP }],
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
    });

    transport.on("dtlsstatechange", (state) => {
      if (state === "closed") this.closeBrowserTransport(transport.id);
    });

    this.peers.set(transport.id, { transport, consumer: null });

    return {
      id: transport.id,
      iceParameters: transport.iceParameters,
      iceCandidates: transport.iceCandidates,
      dtlsParameters: transport.dtlsParameters,
    };
  }

  async connectBrowserTransport(
    transportId: string,
    dtlsParameters: object,
  ): Promise<void> {
    const peer = this.peers.get(transportId);
    if (!peer) throw new Error(`Transport ${transportId} not found`);
    await peer.transport.connect({ dtlsParameters } as {
      dtlsParameters: mediasoup.types.DtlsParameters;
    });
  }

  async consumeCamera(
    transportId: string,
    cameraId: string,
    rtpCapabilities: RtpCapabilities,
  ): Promise<{
    id: string;
    producerId: string;
    kind: string;
    rtpParameters: RtpParameters;
  }> {
    const peer = this.peers.get(transportId);
    if (!peer) throw new Error(`Transport ${transportId} not found`);

    const producerId = this.getProducerId(cameraId);
    if (!producerId)
      throw new Error(`Camera ${cameraId} has no active producer`);

    if (!this.router!.canConsume({ producerId, rtpCapabilities })) {
      throw new Error("Cannot consume: incompatible RTP capabilities");
    }

    if (peer.consumer) {
      peer.consumer.close();
      peer.consumer = null;
    }

    const consumer = await peer.transport.consume({
      producerId,
      rtpCapabilities,
      paused: false,
    });
    peer.consumer = consumer;

    return {
      id: consumer.id,
      producerId: consumer.producerId,
      kind: consumer.kind,
      rtpParameters: consumer.rtpParameters,
    };
  }

  closeBrowserTransport(transportId: string): void {
    const peer = this.peers.get(transportId);
    if (!peer) return;
    peer.consumer?.close();
    peer.transport.close();
    this.peers.delete(transportId);
  }

  async close(): Promise<void> {
    this.worker?.close();
  }
}

export const mediasoupService = new MediasoupService();
