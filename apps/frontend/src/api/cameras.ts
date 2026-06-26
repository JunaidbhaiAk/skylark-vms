import { apiFetch } from "./client";
import type { Camera, WebRTCCapabilities, WebRTCTransport, WebRTCConsumer } from "@/types";

export interface CreateCameraInput {
  name: string;
  rtspUrl: string;
  location?: string;
}

export interface UpdateCameraInput {
  name?: string;
  rtspUrl?: string;
  location?: string;
  enabled?: boolean;
}

export async function getCameras(): Promise<Camera[]> {
  return apiFetch<Camera[]>("/cameras");
}

export async function getCamera(id: string): Promise<Camera> {
  return apiFetch<Camera>(`/cameras/${id}`);
}

export async function createCamera(data: CreateCameraInput): Promise<Camera> {
  return apiFetch<Camera>("/cameras", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateCamera(id: string, data: UpdateCameraInput): Promise<Camera> {
  return apiFetch<Camera>(`/cameras/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteCamera(id: string): Promise<void> {
  return apiFetch<void>(`/cameras/${id}`, { method: "DELETE" });
}

export async function startCamera(id: string): Promise<{ cameraId: string; status: string }> {
  return apiFetch(`/cameras/${id}/start`, { method: "POST" });
}

export async function stopCamera(id: string): Promise<{ cameraId: string; status: string }> {
  return apiFetch(`/cameras/${id}/stop`, { method: "POST" });
}

// WebRTC endpoints
export async function getWebRTCCapabilities(cameraId: string): Promise<WebRTCCapabilities> {
  return apiFetch<WebRTCCapabilities>(`/cameras/${cameraId}/webrtc/capabilities`);
}

export async function createWebRTCTransport(cameraId: string): Promise<WebRTCTransport> {
  return apiFetch<WebRTCTransport>(`/cameras/${cameraId}/webrtc/transport`, {
    method: "POST",
  });
}

export async function connectWebRTCTransport(
  cameraId: string,
  transportId: string,
  dtlsParameters: object
): Promise<{ connected: boolean }> {
  return apiFetch(`/cameras/${cameraId}/webrtc/transport/${transportId}/connect`, {
    method: "POST",
    body: JSON.stringify({ dtlsParameters }),
  });
}

export async function consumeWebRTC(
  cameraId: string,
  transportId: string,
  rtpCapabilities: object
): Promise<WebRTCConsumer> {
  return apiFetch<WebRTCConsumer>(
    `/cameras/${cameraId}/webrtc/transport/${transportId}/consume`,
    {
      method: "POST",
      body: JSON.stringify({ rtpCapabilities, cameraId }),
    }
  );
}

export async function closeWebRTCTransport(
  cameraId: string,
  transportId: string
): Promise<{ closed: boolean }> {
  return apiFetch(`/cameras/${cameraId}/webrtc/transport/${transportId}`, {
    method: "DELETE",
  });
}
