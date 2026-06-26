import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { authenticate } from "../middleware/auth";
import { prisma } from "../lib/prisma";
import { cameraService } from "../services/cameraService";

const cameras = new Hono();
cameras.use("*", authenticate);

const createSchema = z.object({
  name: z.string().min(1).max(100),
  rtspUrl: z.string().url(),
  location: z.string().optional(),
});

const updateSchema = createSchema.partial().extend({
  enabled: z.boolean().optional(),
});

cameras.get("/", async (c) => {
  const userId = c.get("userId");
  const cams = await prisma.camera.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
  return c.json(cams);
});

cameras.post("/", zValidator("json", createSchema), async (c) => {
  const userId = c.get("userId");
  const camera = await prisma.camera.create({
    data: { ...c.req.valid("json"), userId },
  });
  return c.json(camera, 201);
});

cameras.get("/:id", async (c) => {
  const camera = await prisma.camera.findFirst({
    where: { id: c.req.param("id"), userId: c.get("userId") },
  });
  if (!camera) return c.json({ error: "Not found" }, 404);
  return c.json(camera);
});

cameras.put("/:id", zValidator("json", updateSchema), async (c) => {
  const camera = await prisma.camera.findFirst({
    where: { id: c.req.param("id"), userId: c.get("userId") },
  });
  if (!camera) return c.json({ error: "Not found" }, 404);
  const updated = await prisma.camera.update({
    where: { id: camera.id },
    data: c.req.valid("json"),
  });
  return c.json(updated);
});

cameras.delete("/:id", async (c) => {
  const camera = await prisma.camera.findFirst({
    where: { id: c.req.param("id"), userId: c.get("userId") },
  });
  if (!camera) return c.json({ error: "Not found" }, 404);

  if (camera.streamState === "live" || camera.streamState === "connecting") {
    try {
      await cameraService.stop(camera.id);
    } catch (err) {
      console.warn(`[cameras] stop before delete failed for ${camera.id}:`, err);
    }
  }

  await prisma.camera.delete({ where: { id: camera.id } });
  return c.body(null, 204);
});

cameras.post("/:id/start", async (c) => {
  const camera = await prisma.camera.findFirst({
    where: { id: c.req.param("id"), userId: c.get("userId") },
  });
  if (!camera) return c.json({ error: "Not found" }, 404);
  if (!camera.enabled) return c.json({ error: "Camera disabled" }, 400);
  if (camera.streamState === "live" || camera.streamState === "connecting") {
    return c.json({ error: "Already running" }, 409);
  }
  await cameraService.start(camera);
  return c.json({ cameraId: camera.id, status: "connecting" });
});

cameras.post("/:id/stop", async (c) => {
  const camera = await prisma.camera.findFirst({
    where: { id: c.req.param("id"), userId: c.get("userId") },
  });
  if (!camera) return c.json({ error: "Not found" }, 404);
  await cameraService.stop(camera.id);
  return c.json({ cameraId: camera.id, status: "stopping" });
});

export default cameras;
