export type StreamState =
  | "idle"
  | "connecting"
  | "live"
  | "stopping"
  | "stopped"
  | "error";

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
}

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

export interface CameraStats {
  cameraId: string;
  fps: number;
  detectionsPerMinute: number;
  streamState?: StreamState;
  updatedAt: string;
}

export interface Camera {
  id: string;
  userId: string;
  name: string;
  rtspUrl: string;
  location: string | null;
  enabled: boolean;
  streamState: StreamState;
  createdAt: string;
  updatedAt: string;
}

export interface Alert {
  id: string;
  cameraId: string;
  eventId: string;
  timestamp: string;
  confidence: number;
  personCount: number;
  boundingBoxes: BoundingBox[];
  frameWidth: number;
  frameHeight: number;
  createdAt: string;
}

export interface User {
  id: string;
  username: string;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface PaginatedAlerts {
  items: Alert[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface ApiError {
  error: string;
  message: string;
  statusCode?: number;
}

export interface AlertsQuery {
  cameraId?: string;
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export type WebSocketMessage =
  | { type: "connected"; clientId: string }
  | { type: "detection"; payload: DetectionEvent }
  | { type: "stats"; payload: CameraStats }
  | { type: "stream_state"; payload: { cameraId: string; state: StreamState } };

export interface WebRTCCapabilities {
  rtpCapabilities: object;
}

export interface WebRTCTransport {
  id: string;
  iceParameters: object;
  iceCandidates: object[];
  dtlsParameters: object;
}

export interface WebRTCConsumer {
  id: string;
  producerId: string;
  kind: "audio" | "video";
  rtpParameters: object;
}
