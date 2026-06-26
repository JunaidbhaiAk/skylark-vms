import { spawn, ChildProcess } from "node:child_process";
import { RTP_PAYLOAD_TYPE, RTP_SSRC } from "../webrtc/MediasoupService.js";

export class RtpIngestor {
  private process: ChildProcess | null = null;
  private stopped = false;

  // Spawns ffmpeg to transcode RTSP → H.264 RTP → mediasoup PlainTransport
  start(rtspUrl: string, rtpPort: number): void {
    this.stopped = false;
    let stderrTail = "";

    this.process = spawn("ffmpeg", [
      "-rtsp_transport", "tcp",
      "-i", rtspUrl,
      "-an",
      "-vf", "scale=640:360",
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-tune", "zerolatency",
      "-profile:v", "baseline",
      "-level", "3.1",
      "-g", "60",
      "-r", "15",
      "-payload_type", String(RTP_PAYLOAD_TYPE),
      "-ssrc", String(RTP_SSRC),
      "-f", "rtp",
      `rtp://127.0.0.1:${rtpPort}`,
    ], { stdio: ["ignore", "ignore", "pipe"] });

    this.process.stderr!.on("data", (d: Buffer) => {
      stderrTail = (stderrTail + d.toString()).slice(-2000);
    });

    this.process.on("exit", (code) => {
      if (!this.stopped && code !== 0 && code !== null) {
        console.error(`[ffmpeg-rtp] exit ${code}\n${stderrTail.split("\n").slice(-5).join("\n")}`);
      }
    });
  }

  stop(): void {
    this.stopped = true;
    this.process?.kill("SIGTERM");
    this.process = null;
  }
}
