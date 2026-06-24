export interface CreateCameraDto {
  name: string;
  rtspUrl: string;
  location?: string;
}

export interface UpdateCameraDto {
  name?: string;
  rtspUrl?: string;
  location?: string;
  enabled?: boolean;
}

export interface StartStreamDto {
  rtspUrl: string;
  cameraId: string;
}

export interface ApiError {
  error: string;
  message: string;
}
