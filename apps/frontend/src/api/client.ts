import { getApiBaseUrl } from "@/lib/utils";
import { useAuthStore } from "@/store/authStore";

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly error: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let isRefreshing = false;
let refreshPromise: Promise<string | null> | null = null;

async function doRefresh(): Promise<string | null> {
  const { refreshToken, updateAccessToken, clearAuth } =
    useAuthStore.getState();
  if (!refreshToken) {
    clearAuth();
    return null;
  }

  try {
    const res = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      clearAuth();
      return null;
    }

    const data = await res.json();
    updateAccessToken(data.accessToken, data.refreshToken);
    return data.accessToken as string;
  } catch {
    clearAuth();
    return null;
  }
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit = {},
  skipAuth = false
): Promise<T> {
  const { accessToken } = useAuthStore.getState();
  const baseUrl = getApiBaseUrl();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (!skipAuth && accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers,
  });

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as T;
  }

  // Handle 401: attempt token refresh once
  if (response.status === 401 && !skipAuth) {
    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = doRefresh().finally(() => {
        isRefreshing = false;
        refreshPromise = null;
      });
    }

    const newToken = await refreshPromise;
    if (!newToken) {
      throw new ApiError(401, "Unauthorized", "Session expired. Please log in again.");
    }

    // Retry original request with new token
    const retryHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      ...(options.headers as Record<string, string>),
      Authorization: `Bearer ${newToken}`,
    };

    const retryResponse = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: retryHeaders,
    });

    if (retryResponse.status === 204) {
      return undefined as T;
    }

    if (!retryResponse.ok) {
      const errBody = await retryResponse.json().catch(() => ({
        error: "Request failed",
        message: retryResponse.statusText,
      }));
      throw new ApiError(
        retryResponse.status,
        errBody.error ?? "Error",
        errBody.message ?? retryResponse.statusText
      );
    }

    return retryResponse.json() as Promise<T>;
  }

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({
      error: "Request failed",
      message: response.statusText,
    }));
    throw new ApiError(
      response.status,
      errBody.error ?? "Error",
      errBody.message ?? response.statusText
    );
  }

  return response.json() as Promise<T>;
}
