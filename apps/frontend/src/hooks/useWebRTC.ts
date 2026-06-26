import { useEffect, useRef, useState, useCallback } from "react";
import type { RefObject } from "react";
import {
  getWebRTCCapabilities,
  createWebRTCTransport,
  connectWebRTCTransport,
  consumeWebRTC,
  closeWebRTCTransport,
} from "@/api/cameras";

type WebRTCState = "idle" | "loading" | "playing" | "error";

interface UseWebRTCReturn {
  videoRef: RefObject<HTMLVideoElement>;
  state: WebRTCState;
  error: string | null;
  retry: () => void;
}

export function useWebRTC(cameraId: string, enabled: boolean): UseWebRTCReturn {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<WebRTCState>("idle");
  const [error, setError] = useState<string | null>(null);
  const transportIdRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const attemptRef = useRef(0);

  const cleanup = useCallback(async () => {
    const transportId = transportIdRef.current;
    transportIdRef.current = null;

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (transportId) {
      try {
        await closeWebRTCTransport(cameraId, transportId);
      } catch {
        // Best-effort cleanup
      }
    }
  }, [cameraId]);

  const connect = useCallback(async () => {
    const attempt = ++attemptRef.current;

    setState("loading");
    setError(null);

    try {
      // Dynamically import mediasoup-client to avoid bundle bloat when not used
      const { Device } = await import("mediasoup-client");

      if (!mountedRef.current || attempt !== attemptRef.current) return;

      // 1. Get RTP capabilities from server
      const capabilitiesData = await getWebRTCCapabilities(cameraId);
      if (!mountedRef.current || attempt !== attemptRef.current) return;

      // 2. Load device with server capabilities
      const device = new Device();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await device.load({ routerRtpCapabilities: capabilitiesData.rtpCapabilities as any });
      if (!mountedRef.current || attempt !== attemptRef.current) return;

      // 3. Create recv transport on server
      const transportParams = await createWebRTCTransport(cameraId);
      if (!mountedRef.current || attempt !== attemptRef.current) return;

      transportIdRef.current = transportParams.id;

      // 4. Create local recv transport
      // iceServers: [] — skip STUN/TURN, gather only local host candidates.
      // Without this, Chrome waits 30s+ for STUN responses on Windows (Docker/WSL adapters).
      const recvTransport = device.createRecvTransport({
        id: transportParams.id,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        iceParameters: transportParams.iceParameters as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        iceCandidates: transportParams.iceCandidates as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        dtlsParameters: transportParams.dtlsParameters as any,
        iceServers: [],
      });

      // 5. Handle connect event — send dtlsParameters to server
      recvTransport.on("connect", async ({ dtlsParameters }, callback, errback) => {
        try {
          await connectWebRTCTransport(cameraId, transportParams.id, dtlsParameters);
          callback();
        } catch (err) {
          errback(err instanceof Error ? err : new Error(String(err)));
        }
      });

      if (!mountedRef.current || attempt !== attemptRef.current) {
        recvTransport.close();
        return;
      }

      // 6. Consume the media track
      const consumerParams = await consumeWebRTC(
        cameraId,
        transportParams.id,
        device.rtpCapabilities
      );
      if (!mountedRef.current || attempt !== attemptRef.current) {
        recvTransport.close();
        return;
      }

      const consumer = await recvTransport.consume({
        id: consumerParams.id,
        producerId: consumerParams.producerId,
        kind: consumerParams.kind,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rtpParameters: consumerParams.rtpParameters as any,
      });

      if (!mountedRef.current || attempt !== attemptRef.current) {
        consumer.close();
        recvTransport.close();
        return;
      }

      // 7. Attach track to video element
      const stream = new MediaStream([consumer.track]);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {
          // Autoplay may be blocked; video will play when user interacts
        });
      }

      // Listen for transport close
      recvTransport.on("connectionstatechange", (connectionState) => {
        if (connectionState === "failed" || connectionState === "closed") {
          if (mountedRef.current && attempt === attemptRef.current) {
            setState("error");
            setError("WebRTC connection lost");
          }
        }
      });

      if (mountedRef.current && attempt === attemptRef.current) {
        setState("playing");
      }
    } catch (err) {
      if (!mountedRef.current || attempt !== attemptRef.current) return;
      const message = err instanceof Error ? err.message : "Failed to connect to stream";
      setState("error");
      setError(message);
    }
  }, [cameraId]);

  const retry = useCallback(() => {
    cleanup().then(() => {
      if (mountedRef.current) {
        connect();
      }
    });
  }, [cleanup, connect]);

  useEffect(() => {
    mountedRef.current = true;

    if (enabled) {
      connect();
    }

    return () => {
      mountedRef.current = false;
      attemptRef.current++; // Invalidate in-flight attempts
      cleanup();
    };
  }, [cameraId, enabled, connect, cleanup]);

  return { videoRef, state, error, retry };
}
