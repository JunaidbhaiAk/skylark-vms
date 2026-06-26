import { Kafka, logLevel } from "kafkajs";
import { TOPICS } from "./topics";
import { alertService } from "../services/alertService";
import { broadcaster } from "../ws/broadcaster";
import { prisma } from "../lib/prisma";

const kafka = new Kafka({
  clientId: "api-service",
  brokers: (process.env.KAFKA_BROKERS ?? "kafka:29092").split(","),
  logLevel: logLevel.WARN,
});

const consumer = kafka.consumer({ groupId: "api-service" });

export async function startKafkaConsumer(): Promise<void> {
  await consumer.connect();
  await consumer.subscribe({ topic: TOPICS.DETECTED, fromBeginning: false });

  await consumer.run({
    eachMessage: async ({ message }) => {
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
        if (err?.code !== "P2002") throw err; // re-throw non-unique errors
      }

      broadcaster.broadcast(event.cameraId, { type: "detection", payload: event });

      // Mark camera live on first detection
      await prisma.camera
        .update({ where: { id: event.cameraId }, data: { streamState: "live" } })
        .catch(() => {});
    },
  });

  console.log(`[kafka] consuming ${TOPICS.DETECTED}`);
}

export async function stopKafkaConsumer(): Promise<void> {
  await consumer.disconnect();
}
