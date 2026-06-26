export const config = {
  port: parseInt(process.env.PORT ?? "3001"),
  kafkaBrokers: (process.env.KAFKA_BROKERS ?? "localhost:9092").split(","),
  framesTopic: "cam.frames",
  ffmpegFps: parseInt(process.env.FFMPEG_FPS ?? "5"),
  ffmpegScale: process.env.FFMPEG_SCALE ?? "640:360",
};
