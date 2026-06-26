import { Kafka, logLevel } from "kafkajs";
import { TOPICS } from "./topics";
import { alertService } from "../services/alertService";
import { statsService } from "../services/statsService";
import { broadcaster } from "../ws/broadcaster";
import { prisma } from "../lib/prisma";

const kafka = new Kafka({
  clientId: "api-service",
  brokers: (process.env.KAFKA_BROKERS ?? "kafka:29092").split(","),
  logLevel: logLevel.WARN,
});

const consumer = kafka.consumer({ groupId: "api-service" });

function buildStatsPayload(cameraId: string) {
  const { fps, detectionsPerMinute } = statsService.getStats(cameraId);
  return {
    type: "stats" as const,
    payload: { cameraId, fps, detectionsPerMinute, updatedAt: new Date().toISOString() },
  };
}

export async function startKafkaConsumer(): Promise<void> {
  await consumer.connect();
  await consumer.subscribe({
    topics: [TOPICS.DETECTED, TOPICS.FRAMES],
    fromBeginning: false,
  });

  await consumer.run({
    eachMessage: async ({ topic, message }) => {
      // ── cam.frames: count for FPS, broadcast stats on interval ──
      if (topic === TOPICS.FRAMES) {
        const cameraId = message.headers?.["cameraId"]?.toString();
        if (!cameraId) return;
        const shouldBroadcast = statsService.recordFrame(cameraId);
        if (shouldBroadcast) {
          broadcaster.broadcast(cameraId, buildStatsPayload(cameraId));
        }
        return;
      }

      // ── cam.detected: save alert + broadcast detection + stats ──
      if (!message.value) return;

      let event: any;
      try {
        event = JSON.parse(message.value.toString());
      } catch {
        return;
      }

      if (!event.eventId || !event.cameraId) return;

      if (alertService.isDuplicate(event.cameraId)) return;

      try {
        await alertService.save(event);
      } catch (err: any) {
        if (err?.code !== "P2002") throw err;
      }

      statsService.recordDetection(event.cameraId);

      broadcaster.broadcast(event.cameraId, { type: "detection", payload: event });
      broadcaster.broadcast(event.cameraId, buildStatsPayload(event.cameraId));

      // Mark camera live on first detection
      await prisma.camera
        .update({ where: { id: event.cameraId }, data: { streamState: "live" } })
        .catch(() => {});
    },
  });

  console.log(`[kafka] consuming ${TOPICS.DETECTED} + ${TOPICS.FRAMES}`);
}

export async function stopKafkaConsumer(): Promise<void> {
  await consumer.disconnect();
}
