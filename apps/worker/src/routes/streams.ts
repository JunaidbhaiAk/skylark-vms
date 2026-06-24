import { Router } from "express";
import { streamManager } from "../streams/StreamManager.js";

const router = Router();

router.post("/:id/start", async (req, res) => {
  const { id } = req.params;
  const { rtspUrl } = req.body as { rtspUrl?: string };

  if (!rtspUrl) {
    res.status(400).json({ error: "BAD_REQUEST", message: "rtspUrl required" });
    return;
  }

  try {
    const state = await streamManager.start(id, rtspUrl);
    res.json({ cameraId: id, state });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "STREAM_START_FAILED", message: msg });
  }
});

router.post("/:id/stop", (req, res) => {
  const { id } = req.params;
  const state = streamManager.stop(id);
  res.json({ cameraId: id, state });
});

router.get("/:id/status", (req, res) => {
  const { id } = req.params;
  const stats = streamManager.getStats(id);
  if (!stats) {
    res.json({ cameraId: id, state: "idle" });
    return;
  }
  res.json(stats);
});

router.get("/", (_req, res) => {
  res.json(streamManager.listAll());
});

export { router as streamsRouter };
