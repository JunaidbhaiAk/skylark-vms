import express from "express";
import { config } from "./config.js";
import { streamsRouter } from "./routes/streams.js";
import { webrtcRouter } from "./routes/webrtc.js";
import { kafkaProducer } from "./kafka/producer.js";
import { mediasoupService } from "./webrtc/MediasoupService.js";

const app = express();
app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.use("/streams", streamsRouter);
app.use("/webrtc", webrtcRouter);

async function main() {
  await mediasoupService.init();

  try {
    await kafkaProducer.connect();
  } catch (err) {
    console.warn("Kafka unavailable, running without Kafka:", err instanceof Error ? err.message : err);
  }

  app.listen(config.port, () => {
    console.log(`Worker listening on port ${config.port}`);
  });
}

main().catch(console.error);

process.on("SIGTERM", async () => {
  await kafkaProducer.disconnect();
  await mediasoupService.close();
  process.exit(0);
});
