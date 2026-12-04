import { Device } from "mediasoup-client";
import type { types as mediasoupTypes } from "mediasoup-client";

import { VoiceSignalingClient } from "./voice-signaling-client";
import type {
  VoiceNotification,
  VoiceResponse,
  VoiceRequest,
  IncomingVoiceMessage,
} from "./voice-protocol";

type SendSignal = (message: VoiceRequest) => Promise<void>;

type SubscribeToSignals = (
  handler: (message: IncomingVoiceMessage) => void,
) => () => void;

type RemoteStreamHandler = (peerId: string, stream: MediaStream) => void;

type RemoteStreamEndedHandler = (peerId: string) => void;

type TransportCreatedResponse = Extract<
  VoiceResponse,
  { type: "transport-created" }
>;

export class SfuVoiceClient {
  private signaling: VoiceSignalingClient;

  private device: Device | null = null;

  private sendTransport: mediasoupTypes.Transport | null = null;
  private recvTransport: mediasoupTypes.Transport | null = null;

  private sendProducer: mediasoupTypes.Producer | null = null;

  // Maps the SFU's producer IDs to our local consumers.
  private consumers = new Map<string, mediasoupTypes.Consumer>();

  // Maps producer IDs to the player who owns them.
  private producerOwners = new Map<string, string>();

  // Prevents us from consuming the same producer twice.
  private consumingProducerIds = new Set<string>();

  // Producers can arrive before the receive transport is ready.
  private pendingProducers: Extract<
    VoiceNotification,
    { type: "new-producer" }
  >[] = [];

  private joined = false;
  private closed = false;

  private unsubscribeNotifications: () => void;

  private onRemoteStream: RemoteStreamHandler;
  private onRemoteStreamEnded: RemoteStreamEndedHandler;

  constructor(
    sendSignal: SendSignal,
    subscribeToSignals: SubscribeToSignals,
    onRemoteStream: RemoteStreamHandler,
    onRemoteStreamEnded: RemoteStreamEndedHandler,
  ) {
    this.signaling = new VoiceSignalingClient(sendSignal, subscribeToSignals);

    this.onRemoteStream = onRemoteStream;
    this.onRemoteStreamEnded = onRemoteStreamEnded;

    this.unsubscribeNotifications = this.signaling.onNotification(
      (notification) => {
        void this.handleNotification(notification);
      },
    );
  }

  // --------------------------------------------------
  // Room lifecycle
  // --------------------------------------------------

  async joinRoom(roomId: string) {
    if (this.closed) {
      throw new Error("Voice client is closed");
    }

    if (this.joined) {
      throw new Error("Already joined a voice room");
    }

    try {
      const response = await this.signaling.request({
        type: "join-room",
        roomId,
      });

      // The Device needs to know which codecs the SFU supports.
      this.device = new Device();

      await this.device.load({
        routerRtpCapabilities:
          response.routerRtpCapabilities as mediasoupTypes.RtpCapabilities,
      });

      this.joined = true;

      // Create both transports before consuming incoming producers.
      await this.createSendTransport();
      await this.createRecvTransport();

      // Process producers that arrived while transports were being created.
      await this.processPendingProducers();
    } catch (error) {
      await this.leaveRoom();
      throw error;
    }
  }

  // --------------------------------------------------
  // Transport creation
  // --------------------------------------------------

  private async requestTransport(
    direction: "send" | "recv",
  ): Promise<TransportCreatedResponse> {
    return this.signaling.request({
      type: "create-transport",
      direction,
    });
  }

  private async createSendTransport() {
    if (!this.device) {
      throw new Error("Device has not been initialized");
    }

    const params = await this.requestTransport("send");

    const transport = this.device.createSendTransport({
      id: params.id,
      iceParameters: params.iceParameters as mediasoupTypes.IceParameters,
      iceCandidates: params.iceCandidates as mediasoupTypes.IceCandidate[],
      dtlsParameters: params.dtlsParameters as mediasoupTypes.DtlsParameters,
    });

    // mediasoup-client fires this when it needs to establish
    // the DTLS connection with the server-side transport.
    transport.on("connect", ({ dtlsParameters }, callback, errback) => {
      void this.signaling
        .request({
          type: "connect-transport",
          direction: "send",
          dtlsParameters,
        })
        .then(() => callback())
        .catch((error) => errback(error));
    });
    transport.on("connectionstatechange", (state) => {
      console.log("send transport:", state);
    });
    // mediasoup-client fires this when we produce a new track.
    transport.on("produce", ({ kind, rtpParameters }, callback, errback) => {
      if (kind !== "audio") {
        errback(new Error("Only audio production is supported"));
        return;
      }

      void this.signaling
        .request({
          type: "produce",
          kind: "audio",
          rtpParameters,
        })
        .then((response) => {
          callback({ id: response.producerId });
        })
        .catch((error) => errback(error));
    });

    this.sendTransport = transport;
  }

  private async createRecvTransport() {
    if (!this.device) {
      throw new Error("Device has not been initialized");
    }

    const params = await this.requestTransport("recv");

    const transport = this.device.createRecvTransport({
      id: params.id,
      iceParameters: params.iceParameters as mediasoupTypes.IceParameters,
      iceCandidates: params.iceCandidates as mediasoupTypes.IceCandidate[],
      dtlsParameters: params.dtlsParameters as mediasoupTypes.DtlsParameters,
    });

    transport.on("connect", ({ dtlsParameters }, callback, errback) => {
      void this.signaling
        .request({
          type: "connect-transport",
          direction: "recv",
          dtlsParameters,
        })
        .then(() => callback())
        .catch((error) => errback(error));
    });
    transport.on("connectionstatechange", (state) => {
      console.log("recv transport; ", state);
    });
    this.recvTransport = transport;
  }

  // --------------------------------------------------
  // Local audio production
  // --------------------------------------------------

  async publishAudio(track: MediaStreamTrack) {
    if (!this.sendTransport) {
      throw new Error("Send transport is not ready");
    }

    if (track.kind !== "audio") {
      throw new Error("Expected an audio track");
    }

    if (this.sendProducer) {
      this.sendProducer.close();
      this.sendProducer = null;
    }

    this.sendProducer = await this.sendTransport.produce({
      track,
    });
    setTimeout(async () => {
      if (!this.sendProducer) return;
      const stats = await this.sendProducer.getStats();
      for (const s of stats.values()) {
        if (s.type === "outbound-rtp") {
          console.log("Outbound audio:", {
            packetsSent: s.packetsSent,
            bytesSent: s.bytesSent,
          });
        }
      }
    }, 2000);
  }

  // --------------------------------------------------
  // Remote audio consumption
  // --------------------------------------------------

  private async handleNotification(notification: VoiceNotification) {
    console.log("NEW PRODCER NTICIATION RECEIVED");
    if (notification.type === "new-producer") {
      if (!this.recvTransport || !this.device) {
        this.pendingProducers.push(notification);
        return;
      }
      console.log("Attempting to consume producer:", {
        peerId: notification.peerId,
        producerId: notification.producerId,
        recvTransportExists: !!this.recvTransport,
        deviceLoaded: this.device?.loaded,
      });
      await this.consumeProducer(notification);
      return;
    }

    if (notification.type === "producer-closed") {
      this.closeConsumer(notification.producerId);
    }
  }

  private async processPendingProducers() {
    const pending = this.pendingProducers;
    this.pendingProducers = [];

    for (const notification of pending) {
      await this.consumeProducer(notification);
    }
  }

  private async consumeProducer(
    notification: Extract<VoiceNotification, { type: "new-producer" }>,
  ) {
    const { producerId, peerId } = notification;

    if (!this.device || !this.recvTransport) {
      return;
    }

    if (this.consumingProducerIds.has(producerId)) {
      return;
    }

    if (this.consumers.has(producerId)) {
      return;
    }

    this.consumingProducerIds.add(producerId);

    try {
      // Ask the server to create a paused Consumer.
      const response = await this.signaling.request({
        type: "consume",
        producerId,
        rtpCapabilities: this.device.recvRtpCapabilities,
      });

      // Create the corresponding local Consumer.
      const consumer = await this.recvTransport.consume({
        id: response.consumerId,
        producerId: response.producerId,
        kind: response.kind,
        rtpParameters: response.rtpParameters as mediasoupTypes.RtpParameters,
      });

      this.consumers.set(producerId, consumer);
      this.producerOwners.set(producerId, peerId);

      // Notify VoiceChat when this remote track disappears.
      const cleanup = () => {
        this.closeConsumer(producerId);
      };

      consumer.on("transportclose", cleanup);
      consumer.track.onended = cleanup;

      // Resume the Consumer only after the local Consumer exists.
      await this.signaling.request({
        type: "resume-consumer",
        consumerId: response.consumerId,
      });
      await new Promise((resolve) => setTimeout(resolve, 2000));

      const stats = await consumer.getStats();
      console.log("Consumer statsL ", [...stats.values()]);
      for (const stat of stats.values()) {
        if (stat.type === "inbound-rtp") {
          console.log("Incoming audio RTP stats:", {
            packetsReceived: stat.packetsReceived,
            bytesReceived: stat.bytesReceived,
            packetsLost: stat.packetsLost,
            audioLevel: stat.audioLevel,
            totalSamplesReceived: stat.totalSamplesReceived,
          });
        }
      }
      // Give VoiceChat the remote audio stream.
      const stream = new MediaStream([consumer.track]);
      console.log("Consumer created: ", {
        peerId,
        consumerId: consumer.id,
        producerId: consumer.producerId,
        trackState: consumer.track.readyState,
      });
      this.onRemoteStream(peerId, stream);
    } catch (error) {
      console.error(`Failed to consume producer ${producerId}:`, error);
    } finally {
      this.consumingProducerIds.delete(producerId);
    }
  }

  private closeConsumer(producerId: string) {
    const consumer = this.consumers.get(producerId);
    const peerId = this.producerOwners.get(producerId);

    if (!consumer) return;

    this.consumers.delete(producerId);
    this.producerOwners.delete(producerId);

    consumer.close();

    if (peerId) {
      this.onRemoteStreamEnded(peerId);
    }
  }

  // --------------------------------------------------
  // Cleanup
  // --------------------------------------------------

  async leaveRoom() {
    if (this.joined) {
      try {
        await this.signaling.request({
          type: "leave-room",
        });
      } catch (error) {
        console.error("Error leaving voice room:", error);
      }
    }

    this.joined = false;

    this.sendProducer?.close();
    this.sendProducer = null;

    for (const producerId of this.consumers.keys()) {
      this.closeConsumer(producerId);
    }

    this.sendTransport?.close();
    this.recvTransport?.close();

    this.sendTransport = null;
    this.recvTransport = null;
    this.device = null;

    this.pendingProducers = [];
    this.consumingProducerIds.clear();
  }

  async close() {
    if (this.closed) return;

    await this.leaveRoom();

    this.closed = true;

    this.unsubscribeNotifications();
    this.signaling.close();
  }
}
