import type { Server, ServerWebSocket } from "bun";
import { broadcaster } from "./broadcaster";
import { verifyToken } from "../lib/jwt";

export interface WsData {
  clientId: string;
  userId: string;
  cameraIds: Set<string>;
}

export async function wsHandler(req: Request, server: Server): Promise<Response | undefined> {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  if (!token) return new Response("Unauthorized", { status: 401 });

  let userId: string;
  try {
    const payload = await verifyToken(token);
    userId = payload.sub as string;
  } catch {
    return new Response("Invalid token", { status: 401 });
  }

  const data: WsData = {
    clientId: crypto.randomUUID(),
    userId,
    cameraIds: new Set(["*"]),
  };

  const upgraded = server.upgrade(req, { data });
  if (upgraded) return undefined;
  return new Response("WS upgrade failed", { status: 400 });
}

export const wsHandlers = {
  open(ws: ServerWebSocket<WsData>) {
    broadcaster.register(ws.data.clientId, {
      cameraIds: ws.data.cameraIds,
      send: (data) => ws.send(data),
    });
    ws.send(JSON.stringify({ type: "connected", clientId: ws.data.clientId }));
  },

  close(ws: ServerWebSocket<WsData>) {
    broadcaster.unregister(ws.data.clientId);
  },

  message(ws: ServerWebSocket<WsData>, message: string | Buffer) {
    try {
      const msg = JSON.parse(message as string);
      // { type: "subscribe", cameraIds: ["id1", "id2"] } or ["*"] for all
      if (msg.type === "subscribe" && Array.isArray(msg.cameraIds)) {
        broadcaster.update(ws.data.clientId, new Set(msg.cameraIds));
      }
    } catch {}
  },
};
