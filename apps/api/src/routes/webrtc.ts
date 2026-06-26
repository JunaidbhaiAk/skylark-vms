import { Hono } from "hono";
import { authenticate } from "../middleware/auth";
import { prisma } from "../lib/prisma";

const webrtc = new Hono();
webrtc.use("*", authenticate);

const WORKER_URL = process.env.WORKER_URL ?? "http://worker:3001";

async function ownsCamera(cameraId: string, userId: string): Promise<boolean> {
  const cam = await prisma.camera.findFirst({ where: { id: cameraId, userId } });
  return !!cam;
}

async function proxy(workerPath: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${WORKER_URL}${workerPath}`, init);
  const body = await res.text();
  return new Response(body, {
    status: res.status,
    headers: { "Content-Type": "application/json" },
  });
}

// Step 1: get router RTP capabilities (same for all cameras)
webrtc.get("/:id/webrtc/capabilities", async (c) => {
  if (!await ownsCamera(c.req.param("id"), c.get("userId"))) {
    return c.json({ error: "Not found" }, 404);
  }
  return proxy("/webrtc/capabilities");
});

// Step 2: create a recv transport
webrtc.post("/:id/webrtc/transport", async (c) => {
  if (!await ownsCamera(c.req.param("id"), c.get("userId"))) {
    return c.json({ error: "Not found" }, 404);
  }
  return proxy("/webrtc/transport", { method: "POST" });
});

// Step 3: connect transport (browser sends dtlsParameters)
webrtc.post("/:id/webrtc/transport/:transportId/connect", async (c) => {
  if (!await ownsCamera(c.req.param("id"), c.get("userId"))) {
    return c.json({ error: "Not found" }, 404);
  }
  const body = await c.req.text();
  return proxy(`/webrtc/transport/${c.req.param("transportId")}/connect`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
});

// Step 4: consume — inject cameraId so worker knows which producer
webrtc.post("/:id/webrtc/transport/:transportId/consume", async (c) => {
  const cameraId = c.req.param("id");
  if (!await ownsCamera(cameraId, c.get("userId"))) {
    return c.json({ error: "Not found" }, 404);
  }
  const body = await c.req.json();
  const res = await fetch(
    `${WORKER_URL}/webrtc/transport/${c.req.param("transportId")}/consume`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...body, cameraId }),
    }
  );
  const text = await res.text();
  // Worker lost its in-memory producer (restarted without API restart).
  // Reset DB so the user can click Start again without removing the camera.
  if (!res.ok) {
    try {
      const errObj = JSON.parse(text) as { error?: string };
      if (errObj.error?.includes("no active producer")) {
        await prisma.camera
          .update({ where: { id: cameraId }, data: { streamState: "idle" } })
          .catch(() => {});
      }
    } catch {}
  }
  return new Response(text, {
    status: res.status,
    headers: { "Content-Type": "application/json" },
  });
});

// Cleanup when viewer disconnects
webrtc.delete("/:id/webrtc/transport/:transportId", async (c) => {
  if (!await ownsCamera(c.req.param("id"), c.get("userId"))) {
    return c.json({ error: "Not found" }, 404);
  }
  return proxy(`/webrtc/transport/${c.req.param("transportId")}`, { method: "DELETE" });
});

export default webrtc;
