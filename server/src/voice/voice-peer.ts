import type {
  Router,
  WebRtcTransport,
  Producer,
  Consumer,
  RtpParameters,
  RtpCapabilities,
} from "mediasoup/types";
import { env } from "../env.js";
export class VoicePeer {
  readonly id: string;
  private router: Router;
  private sendTransport: WebRtcTransport | null = null;
  private recvTransport: WebRtcTransport | null = null;
  private producers = new Map<string, Producer>();
  private consumers = new Map<string, Consumer>();
  constructor(id: string, router: Router) {
    this.id = id;
    this.router = router;
  }
  async createSendTransport(): Promise<WebRtcTransport> {
    if (this.sendTransport) return this.sendTransport;
    this.sendTransport = await this.createTransport();
    return this.sendTransport;
  }
  async createRecvTransport(): Promise<WebRtcTransport> {
    if (this.recvTransport) return this.recvTransport;
    this.recvTransport = await this.createTransport();
    return this.recvTransport;
  }
  private async createTransport(): Promise<WebRtcTransport> {
    const transport = await this.router.createWebRtcTransport({
      listenInfos: [
        {
          protocol: "udp",
          ip: "0.0.0.0",
          announcedAddress: "192.168.2.13",
        },
      ],
      enableUdp: true,
      enableTcp: false,
      preferUdp: true,
    });

    transport.on("@close", () => {
      console.log(`Transport ${transport.id} closed for peer ${this.id}`);
    });
    return transport;
  }
  getSendTransport(): WebRtcTransport {
    if (!this.sendTransport) {
      throw new Error("Send transport has not been created");
    }
    return this.sendTransport;
  }
  getRecvTransport(): WebRtcTransport {
    if (!this.recvTransport) {
      throw new Error("Receive transport has not been created");
    }
    return this.recvTransport;
  }
  async produce(rtpParameters: RtpParameters): Promise<Producer> {
    const transport = this.getSendTransport();
    const producer = await transport.produce({
      kind: "audio",
      rtpParameters,
    });
    this.producers.set(producer.id, producer);
    producer.on("transportclose", () => {
      this.producers.delete(producer.id);
    });
    return producer;
  }
  async consume(
    producerId: string,
    rtpCapabilities: RtpCapabilities,
  ): Promise<Consumer> {
    const transport = this.getRecvTransport();
    const consumer = await transport.consume({
      producerId,
      rtpCapabilities,
      paused: true,
    });
    this.consumers.set(consumer.id, consumer);
    consumer.on("transportclose", () => {
      this.consumers.delete(consumer.id);
    });
    consumer.on("producerclose", () => {
      this.consumers.delete(consumer.id);
    });
    return consumer;
  }
  getProducers(): Producer[] {
    return [...this.producers.values()];
  }
  getConsumer(consumerId: string): Consumer | undefined {
    return this.consumers.get(consumerId);
  }
  close() {
    this.sendTransport?.close();
    this.recvTransport?.close();
    this.sendTransport = null;
    this.recvTransport = null;
    for (const producer of this.producers.values()) {
      producer.close();
    }
    this.producers.clear();
    for (const consumer of this.consumers.values()) {
      consumer.close();
    }
    this.consumers.clear();
  }
}
