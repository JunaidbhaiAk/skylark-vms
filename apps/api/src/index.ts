import { Hono } from "hono";
import { logger } from "hono/logger";
import { cors } from "hono/cors";
import authRoutes from "./routes/auth";
import userRoutes from "./routes/users";
import cameraRoutes from "./routes/cameras";
import alertRoutes from "./routes/alerts";
import webrtcRoutes from "./routes/webrtc";
import { errorHandler } from "./middleware/errorHandler";
import { wsHandler, wsHandlers } from "./ws/handler";
import { startKafkaConsumer, stopKafkaConsumer } from "./kafka/consumer";
import { initKeys } from "./lib/jwt";
import { prisma } from "./lib/prisma";

const app = new Hono();

app.use("*", logger());
app.use("*", cors({ origin: process.env.CORS_ORIGIN ?? "*" }));

app.get("/health", (c) => c.json({ status: "ok" }));
app.route("/auth", authRoutes);
app.route("/users", userRoutes);
app.route("/cameras", cameraRoutes);
app.route("/cameras", webrtcRoutes);
app.route("/alerts", alertRoutes);

app.onError(errorHandler);

const PORT = Number(process.env.PORT ?? 3000);

async function bootstrap() {
  await initKeys();

  // Worker starts fresh on every restart — reset stale stream states so cameras
  // return to idle and users can click Start again without removing/re-adding.
  const reset = await prisma.camera.updateMany({
    where: { streamState: { in: ["live", "connecting"] } },
    data: { streamState: "idle" },
  });
  if (reset.count > 0) {
    console.log(`[api] reset ${reset.count} stale camera stream state(s) to idle`);
  }

  await startKafkaConsumer();

  const server = Bun.serve({
    port: PORT,
    async fetch(req, server) {
      if (req.headers.get("upgrade") === "websocket") {
        return wsHandler(req, server);
      }
      return app.fetch(req);
    },
    websocket: wsHandlers,
  });

  console.log(`[api] listening on :${PORT}`);

  process.on("SIGTERM", async () => {
    await stopKafkaConsumer();
    server.stop();
    process.exit(0);
  });
}

bootstrap().catch((err) => {
  console.error("[api] bootstrap failed:", err);
  process.exit(1);
});
