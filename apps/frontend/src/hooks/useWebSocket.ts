import { useEffect, useRef } from "react";
import { useAuthStore } from "@/store/authStore";
import { useCameraStore } from "@/store/cameraStore";
import { useWsStore } from "@/store/wsStore";
import { getWsUrl } from "@/lib/utils";
import type { WebSocketMessage } from "@/types";

// Singleton WS instance shared across the app
let wsInstance: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_DELAY = 30000;

function getReconnectDelay(): number {
  const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), MAX_RECONNECT_DELAY);
  reconnectAttempts++;
  return delay;
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  const delay = getReconnectDelay();
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    const { accessToken } = useAuthStore.getState();
    if (accessToken) {
      connectWebSocket(accessToken);
    }
  }, delay);
}

export function connectWebSocket(accessToken: string) {
  // Don't open a second connection if already open or connecting
  if (
    wsInstance &&
    (wsInstance.readyState === WebSocket.OPEN ||
      wsInstance.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  const url = getWsUrl(accessToken);
  const ws = new WebSocket(url);
  wsInstance = ws;

  ws.onopen = () => {
    reconnectAttempts = 0;
    useWsStore.getState().setConnected(true);
    // Subscribe to all cameras
    ws.send(JSON.stringify({ type: "subscribe", cameraIds: ["*"] }));
  };

  ws.onmessage = (event) => {
    try {
      const msg: WebSocketMessage = JSON.parse(event.data as string);
      const cameraStore = useCameraStore.getState();
      const wsStore = useWsStore.getState();

      switch (msg.type) {
        case "connected":
          // Server acknowledged connection
          break;
        case "stream_state":
          cameraStore.setStreamState(msg.payload.cameraId, msg.payload.state);
          break;
        case "stats":
          cameraStore.setStats(msg.payload.cameraId, msg.payload);
          break;
        case "detection":
          wsStore.handleDetection(msg.payload);
          break;
      }
    } catch {
      // Ignore malformed messages
    }
  };

  ws.onerror = () => {
    useWsStore.getState().setConnected(false);
  };

  ws.onclose = () => {
    useWsStore.getState().setConnected(false);
    wsInstance = null;
    const { accessToken: currentToken } = useAuthStore.getState();
    if (currentToken) {
      scheduleReconnect();
    }
  };
}

export function disconnectWebSocket() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectAttempts = 0;
  if (wsInstance) {
    wsInstance.onclose = null; // prevent reconnect loop
    wsInstance.close();
    wsInstance = null;
  }
  useWsStore.getState().setConnected(false);
}

export function isWebSocketConnected(): boolean {
  return wsInstance?.readyState === WebSocket.OPEN;
}

/**
 * Hook that manages the WS lifecycle: connect on mount if authed,
 * disconnect on auth loss. Safe to call from multiple components —
 * only one WS is ever open.
 */
export function useWebSocket() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const connected = useWsStore((s) => s.connected);
  const connectedRef = useRef(connected);
  connectedRef.current = connected;

  useEffect(() => {
    if (accessToken) {
      connectWebSocket(accessToken);
    } else {
      disconnectWebSocket();
    }

    return () => {
      // Only tear down on full unmount (app exit)
    };
  }, [accessToken]);

  return { connected };
}
