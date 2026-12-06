import type { Worker, Router, WebRtcServer } from "mediasoup/types";
import * as mediasoup from "mediasoup";
import { env } from "../env.js";
export class Sfu {
  private worker!: Worker;
  private webRtcServer!: WebRtcServer;

  async initialize(): Promise<void> {
    this.worker = await mediasoup.createWorker();
    // Every voice transport shares this one UDP port.
    this.webRtcServer = await this.worker.createWebRtcServer({
      listenInfos: [
        {
          protocol: "udp",
          ip: "0.0.0.0",
          announcedAddress: env.rtc.announcedAddress,
          port: env.rtc.port,
        },
      ],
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
      appData: { webRtcServer: this.webRtcServer },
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
