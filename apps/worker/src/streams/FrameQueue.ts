import { EventEmitter } from "node:events";

export class FrameQueue extends EventEmitter {
  private queue: Buffer[] = [];
  private readonly MAX = 10;

  push(frame: Buffer): void {
    if (this.queue.length >= this.MAX) {
      this.queue.shift();
    }
    this.queue.push(frame);
    this.emit("frame", frame);
  }

  clear(): void {
    this.queue = [];
  }

  get size(): number {
    return this.queue.length;
  }
}
