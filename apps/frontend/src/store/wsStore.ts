import { create } from "zustand";
import type { DetectionEvent } from "@/types";

interface WsState {
  connected: boolean;
  lastDetections: Record<string, DetectionEvent>;
  setConnected: (v: boolean) => void;
  handleDetection: (event: DetectionEvent) => void;
  clearDetection: (cameraId: string) => void;
}

export const useWsStore = create<WsState>()((set) => ({
  connected: false,
  lastDetections: {},

  setConnected: (v) => set({ connected: v }),

  handleDetection: (event) =>
    set((prev) => ({
      lastDetections: {
        ...prev.lastDetections,
        [event.cameraId]: event,
      },
    })),

  clearDetection: (cameraId) =>
    set((prev) => {
      const lastDetections = { ...prev.lastDetections };
      delete lastDetections[cameraId];
      return { lastDetections };
    }),
}));
