import { EventEmitter } from "node:events";
import { StreamState } from "@skylark/shared-types";
import { RtspIngestor } from "./RtspIngestor.js";
import { RtpIngestor } from "./RtpIngestor.js";
import { FrameQueue } from "./FrameQueue.js";
import { kafkaProducer } from "../kafka/producer.js";
import { mediasoupService } from "../webrtc/MediasoupService.js";
import { config } from "../config.js";

export class StreamSession extends EventEmitter {
  readonly cameraId: string;
  private ingestor: RtspIngestor;
  private rtpIngestor: RtpIngestor;
  private frameQueue: FrameQueue;
  private _state: StreamState = "idle";
  private frameCount = 0;
  private startTime = Date.now();

  constructor(cameraId: string) {
    super();
    this.cameraId = cameraId;
    this.ingestor = new RtspIngestor();
    this.rtpIngestor = new RtpIngestor();
    this.frameQueue = new FrameQueue();
  }

  get state(): StreamState {
    return this._state;
  }

  get stats() {
    const elapsed = (Date.now() - this.startTime) / 1000;
    return {
      frameCount: this.frameCount,
      fps: elapsed > 0 ? Math.round(this.frameCount / elapsed) : 0,
      queueSize: this.frameQueue.size,
    };
  }

  async start(rtspUrl: string): Promise<void> {
    if (this._state === "live" || this._state === "connecting") return;
    this.setState("connecting");

    this.ingestor.on("frame", (jpeg: Buffer) => this.frameQueue.push(jpeg));
    this.ingestor.on("error", (err: Error) => this.handleError(err));

    this.frameQueue.on("frame", async (jpeg: Buffer) => {
      this.frameCount++;
      try {
        await kafkaProducer.sendFrame(this.cameraId, jpeg);
      } catch (err) {
        console.error(`[${this.cameraId}] kafka send error:`, err);
      }
    });

    // JPEG pipe → Kafka (for detector)
    this.ingestor.start(rtspUrl, config.ffmpegFps, config.ffmpegScale);

    // H.264 RTP → mediasoup (for WebRTC viewers)
    try {
      const rtpPort = await mediasoupService.createCameraIngest(this.cameraId);
      this.rtpIngestor.start(rtspUrl, rtpPort);
    } catch (err) {
      console.warn(`[${this.cameraId}] mediasoup ingest failed (WebRTC unavailable):`, err instanceof Error ? err.message : err);
    }

    this.startTime = Date.now();
    this.frameCount = 0;

    // give ffmpeg 2s to connect before marking live
    await new Promise<void>((resolve) => setTimeout(resolve, 2000));
    if (this._state !== "error" && this._state !== "stopped" && this._state !== "stopping") this.setState("live");
  }

  stop(): void {
    this.setState("stopping");
    this.ingestor.stop();
    this.rtpIngestor.stop();
    mediasoupService.closeCameraIngest(this.cameraId);
    this.frameQueue.clear();
    this.frameQueue.removeAllListeners();
    this.ingestor.removeAllListeners();
    this.setState("stopped");
  }

  private handleError(err: Error): void {
    console.error(`[${this.cameraId}] stream error:`, err.message);
    this.stop();
    this.setState("error");
  }

  private setState(state: StreamState): void {
    this._state = state;
    this.emit("stateChange", { cameraId: this.cameraId, state });
  }
}
