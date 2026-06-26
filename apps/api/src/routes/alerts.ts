import { Hono } from "hono";
import { authenticate } from "../middleware/auth";
import { prisma } from "../lib/prisma";

const alerts = new Hono();
alerts.use("*", authenticate);

alerts.get("/", async (c) => {
  const userId = c.get("userId");
  const { cameraId, from, to, page = "1", limit = "20" } = c.req.query();

  const pageNum = Math.max(1, parseInt(page));
  const limitNum = Math.min(100, Math.max(1, parseInt(limit)));

  // Restrict to cameras owned by this user
  const userCameraIds = (
    await prisma.camera.findMany({ where: { userId }, select: { id: true } })
  ).map((cam) => cam.id);

  const where = {
    cameraId: cameraId
      ? userCameraIds.includes(cameraId)
        ? cameraId
        : "never"
      : { in: userCameraIds },
    ...(from || to
      ? {
          timestamp: {
            ...(from ? { gte: new Date(from) } : {}),
            ...(to ? { lte: new Date(to) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.alert.findMany({
      where,
      orderBy: { timestamp: "desc" },
      skip: (pageNum - 1) * limitNum,
      take: limitNum,
    }),
    prisma.alert.count({ where }),
  ]);

  return c.json({ items, total, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) });
});

alerts.get("/:id", async (c) => {
  const userId = c.get("userId");
  const alert = await prisma.alert.findUnique({
    where: { id: c.req.param("id") },
    include: { camera: { select: { userId: true } } },
  });
  if (!alert || alert.camera.userId !== userId) return c.json({ error: "Not found" }, 404);
  return c.json(alert);
});

export default alerts;
