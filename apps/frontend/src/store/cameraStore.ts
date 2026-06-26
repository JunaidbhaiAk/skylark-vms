import { create } from "zustand";
import type { StreamState, CameraStats } from "@/types";

interface CameraStoreState {
  streamStates: Record<string, StreamState>;
  stats: Record<string, CameraStats>;
  setStreamState: (cameraId: string, state: StreamState) => void;
  setStats: (cameraId: string, stats: CameraStats) => void;
  clearCamera: (cameraId: string) => void;
}

export const useCameraStore = create<CameraStoreState>()((set) => ({
  streamStates: {},
  stats: {},

  setStreamState: (cameraId, state) =>
    set((prev) => ({
      streamStates: { ...prev.streamStates, [cameraId]: state },
    })),

  setStats: (cameraId, stats) =>
    set((prev) => ({
      stats: { ...prev.stats, [cameraId]: stats },
    })),

  clearCamera: (cameraId) =>
    set((prev) => {
      const streamStates = { ...prev.streamStates };
      const stats = { ...prev.stats };
      delete streamStates[cameraId];
      delete stats[cameraId];
      return { streamStates, stats };
    }),
}));
