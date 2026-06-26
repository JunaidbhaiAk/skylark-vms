const FPS_WINDOW_MS = 5_000;
const DPM_WINDOW_MS = 60_000;
const BROADCAST_INTERVAL_MS = 2_000;

const frameWindows = new Map<string, number[]>();
const detectWindows = new Map<string, number[]>();
const lastBroadcast = new Map<string, number>();

export const statsService = {
  // Returns true when broadcast interval has elapsed (caller should broadcast)
  recordFrame(cameraId: string): boolean {
    const now = Date.now();
    const frames = frameWindows.get(cameraId) ?? [];
    const pruned = frames.filter((t) => now - t < FPS_WINDOW_MS);
    pruned.push(now);
    frameWindows.set(cameraId, pruned);

    const last = lastBroadcast.get(cameraId) ?? 0;
    if (now - last >= BROADCAST_INTERVAL_MS) {
      lastBroadcast.set(cameraId, now);
      return true;
    }
    return false;
  },

  recordDetection(cameraId: string): void {
    const now = Date.now();
    const detects = detectWindows.get(cameraId) ?? [];
    const pruned = detects.filter((t) => now - t < DPM_WINDOW_MS);
    pruned.push(now);
    detectWindows.set(cameraId, pruned);
  },

  getStats(cameraId: string): { fps: number; detectionsPerMinute: number } {
    const now = Date.now();
    const frames = (frameWindows.get(cameraId) ?? []).filter((t) => now - t < FPS_WINDOW_MS);
    const detects = (detectWindows.get(cameraId) ?? []).filter((t) => now - t < DPM_WINDOW_MS);
    return {
      fps: Math.round((frames.length / (FPS_WINDOW_MS / 1000)) * 10) / 10,
      detectionsPerMinute: detects.length,
    };
  },

  clear(cameraId: string): void {
    frameWindows.delete(cameraId);
    detectWindows.delete(cameraId);
    lastBroadcast.delete(cameraId);
  },
};
