import { Router } from "express";
import { mediasoupService } from "../webrtc/MediasoupService.js";
import { RtpCapabilities } from "mediasoup/types";

const router = Router();

// Step 1: Browser calls this to load device capabilities
router.get("/capabilities", (_req, res) => {
  try {
    res.json({ rtpCapabilities: mediasoupService.rtpCapabilities });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(503).json({ error: msg });
  }
});

// Step 2: Browser creates a recv WebRTC transport
router.post("/transport", async (_req, res) => {
  try {
    const params = await mediasoupService.createBrowserTransport();
    res.json(params);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
  }
});

// Step 3: Browser sends back its DTLS params to finalize connection
router.post("/transport/:id/connect", async (req, res) => {
  const { dtlsParameters } = req.body as { dtlsParameters: object };
  if (!dtlsParameters) {
    res.status(400).json({ error: "dtlsParameters required" });
    return;
  }
  try {
    await mediasoupService.connectBrowserTransport(
      req.params.id,
      dtlsParameters,
    );
    res.json({ connected: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
});

// Step 4: Browser requests a consumer for a specific camera
router.post("/transport/:id/consume", async (req, res) => {
  const { cameraId, rtpCapabilities } = req.body as {
    cameraId: string;
    rtpCapabilities: RtpCapabilities;
  };
  if (!cameraId || !rtpCapabilities) {
    res.status(400).json({ error: "cameraId and rtpCapabilities required" });
    return;
  }
  try {
    const params = await mediasoupService.consumeCamera(
      req.params.id,
      cameraId,
      rtpCapabilities,
    );
    res.json(params);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: msg });
  }
});

// Cleanup when browser disconnects
router.delete("/transport/:id", (req, res) => {
  mediasoupService.closeBrowserTransport(req.params.id);
  res.json({ closed: true });
});

export { router as webrtcRouter };
