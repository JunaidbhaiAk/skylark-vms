import { prisma } from "../lib/prisma";
import { broadcaster } from "../ws/broadcaster";

const WORKER_URL = process.env.WORKER_URL ?? "http://worker:3001";

export const cameraService = {
  async start(camera: { id: string; rtspUrl: string }): Promise<void> {
    await prisma.camera.update({
      where: { id: camera.id },
      data: { streamState: "connecting" },
    });
    broadcaster.broadcast(camera.id, {
      type: "stream_state",
      payload: { cameraId: camera.id, state: "connecting" },
    });

    const res = await fetch(`${WORKER_URL}/streams/${camera.id}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rtspUrl: camera.rtspUrl, cameraId: camera.id }),
    });

    if (!res.ok) {
      const body = await res.text();
      await prisma.camera.update({
        where: { id: camera.id },
        data: { streamState: "error" },
      });
      broadcaster.broadcast(camera.id, {
        type: "stream_state",
        payload: { cameraId: camera.id, state: "error" },
      });
      throw new Error(`Worker rejected start: ${res.status} ${body}`);
    }

    // Worker awaits 2s then returns the actual state ("live" or "error")
    const data = await res.json() as { cameraId: string; state: string };
    const finalState = (data.state ?? "connecting") as string;

    await prisma.camera.update({
      where: { id: camera.id },
      data: { streamState: finalState },
    });
    broadcaster.broadcast(camera.id, {
      type: "stream_state",
      payload: { cameraId: camera.id, state: finalState },
    });
  },

  async stop(cameraId: string): Promise<void> {
    await prisma.camera.update({
      where: { id: cameraId },
      data: { streamState: "stopping" },
    });
    broadcaster.broadcast(cameraId, {
      type: "stream_state",
      payload: { cameraId, state: "stopping" },
    });

    const res = await fetch(`${WORKER_URL}/streams/${cameraId}/stop`, {
      method: "POST",
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Worker rejected stop: ${res.status} ${body}`);
    }

    await prisma.camera.update({
      where: { id: cameraId },
      data: { streamState: "stopped" },
    });
    broadcaster.broadcast(cameraId, {
      type: "stream_state",
      payload: { cameraId, state: "stopped" },
    });
  },
};
