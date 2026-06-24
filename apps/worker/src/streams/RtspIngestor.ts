import { spawn, ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";

export class RtspIngestor extends EventEmitter {
  private process: ChildProcess | null = null;
  private frameBuffer: Buffer = Buffer.alloc(0);
  private stopped = false;
  private readonly SOI = Buffer.from([0xff, 0xd8]);
  private readonly EOI = Buffer.from([0xff, 0xd9]);

  start(rtspUrl: string, fps: number, scale: string): void {
    this.process = spawn("ffmpeg", [
      "-rtsp_transport", "tcp",
      "-i", rtspUrl,
      "-vf", `fps=${fps},scale=${scale}`,
      "-f", "image2pipe",
      "-vcodec", "mjpeg",
      "-q:v", "5",
      "pipe:1",
    ], { stdio: ["ignore", "pipe", "pipe"] });

    let stderrTail = "";
    this.process.stdout!.on("data", (chunk: Buffer) => this.parseFrames(chunk));
    this.process.stderr!.on("data", (data: Buffer) => {
      stderrTail = (stderrTail + data.toString()).slice(-2000);
    });
    this.process.on("error", (err) => this.emit("error", err));
    this.process.on("exit", (code) => {
      if (!this.stopped && code !== 0 && code !== null) {
        console.error("[ffmpeg stderr]", stderrTail.split("\n").slice(-10).join("\n"));
        this.emit("error", new Error(`ffmpeg exited with code ${code}`));
      }
    });
  }

  stop(): void {
    this.stopped = true;
    this.process?.kill("SIGTERM");
    this.process = null;
    this.frameBuffer = Buffer.alloc(0);
  }

  private parseFrames(chunk: Buffer): void {
    this.frameBuffer = Buffer.concat([this.frameBuffer, chunk]);

    let start = 0;
    while (true) {
      const soiIdx = this.frameBuffer.indexOf(this.SOI, start);
      if (soiIdx === -1) break;
      const eoiIdx = this.frameBuffer.indexOf(this.EOI, soiIdx + 2);
      if (eoiIdx === -1) break;

      const frame = this.frameBuffer.subarray(soiIdx, eoiIdx + 2);
      this.emit("frame", frame);
      start = eoiIdx + 2;
    }

    // keep only unprocessed tail
    this.frameBuffer = start > 0
      ? this.frameBuffer.subarray(start)
      : this.frameBuffer;
  }
}
