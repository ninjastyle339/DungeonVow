import type { Worker, Router } from "mediasoup/types";
import * as mediasoup from "mediasoup";
export class Sfu {
  private worker!: Worker;

  async initialize(): Promise<void> {
    this.worker = await mediasoup.createWorker({
      rtcMinPort: Number(process.env.RTC_MIN_PORT ?? 40000),
      rtcMaxPort: Number(process.env.RTC_MAX_PORT ?? 40100),
    });
    this.worker.on("died", (error) => {
      console.error("mediasoup worker died: ", error);

      process.exit(1);
    });
    console.log(`mediasoup worker has started (PID: ${this.worker.pid})`);
  }
  async createRouter(): Promise<Router> {
    if (!this.worker) {
      throw new Error("SFU has not been init");
    }
    return this.worker.createRouter({
      mediaCodecs: [
        {
          kind: "audio",
          mimeType: "audio/opus",
          clockRate: 48000,
          channels: 2,
        },
      ],
    });
  }
  async close(): Promise<void> {
    if (!this.worker) return;
    this.worker?.close();
    console.log("mediasoup worker closed");
  }
}
