import { prisma } from "../lib/prisma";

const DEDUP_WINDOW_MS = 3_000;
const lastSeen = new Map<string, number>();

export interface DetectionEventPayload {
  eventId: string;
  cameraId: string;
  timestamp: string;
  confidence: number;
  personCount: number;
  boundingBoxes: unknown[];
  frameWidth?: number;
  frameHeight?: number;
}

export const alertService = {
  isDuplicate(cameraId: string): boolean {
    const last = lastSeen.get(cameraId);
    if (last && Date.now() - last < DEDUP_WINDOW_MS) return true;
    lastSeen.set(cameraId, Date.now());
    return false;
  },

  async save(event: DetectionEventPayload) {
    return prisma.alert.create({
      data: {
        eventId: event.eventId,
        cameraId: event.cameraId,
        timestamp: new Date(event.timestamp),
        confidence: event.confidence,
        personCount: event.personCount,
        boundingBoxes: event.boundingBoxes,
        frameWidth: event.frameWidth,
        frameHeight: event.frameHeight,
      },
    });
  },
};
