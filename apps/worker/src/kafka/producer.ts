import { Kafka, Producer } from "kafkajs";
import { config } from "../config.js";

class KafkaFrameProducer {
  private kafka: Kafka;
  private producer: Producer;
  private connected = false;

  constructor() {
    this.kafka = new Kafka({
      clientId: "worker-producer",
      brokers: config.kafkaBrokers,
      retry: { retries: 5 },
    });
    this.producer = this.kafka.producer({
      allowAutoTopicCreation: false,
    });
  }

  async connect(): Promise<void> {
    if (this.connected) return;
    await this.producer.connect();
    this.connected = true;
    console.log("Kafka producer connected");
  }

  async disconnect(): Promise<void> {
    await this.producer.disconnect();
    this.connected = false;
  }

  async sendFrame(cameraId: string, jpeg: Buffer): Promise<void> {
    if (!this.connected) return;
    await this.producer.send({
      topic: config.framesTopic,
      messages: [{
        key: cameraId,
        value: jpeg,
        headers: {
          cameraId,
          timestamp: Date.now().toString(),
          width: "640",
          height: "360",
        },
      }],
    });
  }
}

export const kafkaProducer = new KafkaFrameProducer();
