export interface DetectionEvent {
  eventId: string;
  cameraId: string;
  timestamp: string;
  confidence: number;
  personCount: number;
  boundingBoxes: BoundingBox[];
  frameWidth: number;
  frameHeight: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
}

export interface CameraStats {
  cameraId: string;
  fps: number;
  detectionsPerMinute: number;
  streamState: StreamState;
  updatedAt: string;
}

export type StreamState =
  | "idle"
  | "connecting"
  | "live"
  | "stopping"
  | "stopped"
  | "error";

export interface CameraCommand {
  commandId: string;
  cameraId: string;
  action: "start" | "stop";
  rtspUrl: string;
  issuedAt: string;
}
