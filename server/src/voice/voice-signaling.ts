import type {
  DtlsParameters,
  WebRtcTransport,
  RtpParameters,
  RtpCapabilities,
} from "mediasoup/types";

import type { Client } from "../network/webtransport.js";
import type { VoiceManager } from "./voice-manager.js";
import type {
  VoiceRequest,
  VoiceResponse,
  TransportDirection,
  VoiceNotification,
} from "./voice-protocol.js";
import type { VoicePeer } from "./voice-peer.js";
const encoder = new TextEncoder();
const decoder = new TextDecoder();
function sendNotification(
  client: Client,
  notification: VoiceNotification,
): void {
  const message = JSON.stringify(notification) + "\n";
  if (client.signalWriter) {
    void client.signalWriter.write(encoder.encode(message)).catch((err) => {
      console.error("failed to send voice notification, ", err);
    });
  } else {
    client.pendingSignals.push(message);
  }
}
function sendResponse(client: Client, response: VoiceResponse): void {
  const message = JSON.stringify(response) + "\n";
  const bytes = encoder.encode(message);
  if (client.signalWriter) {
    void client.signalWriter.write(bytes).catch((error) => {
      console.error("Failed to send voice response: ", error);
    });
  } else {
    client.pendingSignals.push(message);
  }
}
function leaveVoiceRoom(
  client: Client,
  voiceManager: VoiceManager,
  clients: Map<string, Client>,
): void {
  const roomId = client.voiceRoomId;
  if (!roomId) return;
  const room = voiceManager.getRoom(roomId);
  const producerIds =
    room
      ?.getPeer(client.id)
      ?.getProducers()
      .map((producer) => producer.id) ?? [];
  const otherPeers =
    room?.getPeers().filter((peer) => peer.id !== client.id) ?? [];
  voiceManager.leaveRoom(roomId, client.id);
  client.voiceRoomId = undefined;
  for (const otherPeer of otherPeers) {
    const otherClient = clients.get(otherPeer.id);
    if (!otherClient) continue;
    for (const producerId of producerIds) {
      sendNotification(otherClient, { type: "producer-closed", producerId });
    }
  }
}
function getTransport(
  peer: VoicePeer,
  direction: TransportDirection,
): WebRtcTransport {
  return direction === "send"
    ? peer.getSendTransport()
    : peer.getRecvTransport();
}
export async function handleVoiceRequest(
  client: Client,
  voiceManager: VoiceManager,
  request: VoiceRequest,
  clients: Map<string, Client>,
): Promise<void> {
  try {
    switch (request.type) {
      case "join-room": {
        leaveVoiceRoom(client, voiceManager, clients);
        // The voice room is always the player's lobby, whatever the client asks for.
        const roomId = client.lobbyId;
        const peer = await voiceManager.joinRoom(roomId, client.id);
        client.voiceRoomId = roomId;
        const room = voiceManager.getRoom(roomId);
        if (!room) throw new Error("Voice room was not found");
        sendResponse(client, {
          type: "room-joined",
          requestId: request.requestId,
          roomId,
          routerRtpCapabilities: room.router.rtpCapabilities,
        });
        for (const existingPeer of room.getPeers()) {
          if (existingPeer.id === client.id) continue;
          const existingClient = clients.get(existingPeer.id);
          if (!existingClient) continue;
          for (const producer of existingPeer.getProducers()) {
            sendNotification(client, {
              type: "new-producer",
              peerId: existingPeer.id,
              producerId: producer.id,
              kind: "audio",
            });
          }
        }
        break;
      }
      case "create-transport": {
        if (!client.voiceRoomId) {
          throw new Error("You must join a voice room first");
        }
        const peer = voiceManager
          .getRoom(client.voiceRoomId)
          ?.getPeer(client.id);
        if (!peer) throw new Error("Voice peer was not found");
        const transport =
          request.direction === "send"
            ? await peer.createSendTransport()
            : await peer.createRecvTransport();
        sendResponse(client, {
          type: "transport-created",
          requestId: request.requestId,
          direction: request.direction,
          id: transport.id,
          iceParameters: transport.iceParameters,
          iceCandidates: transport.iceCandidates,
          dtlsParameters: transport.dtlsParameters,
        });
        break;
      }
      case "connect-transport": {
        if (!client.voiceRoomId) {
          throw new Error("You must join a voice room first");
        }
        const peer = voiceManager
          .getRoom(client.voiceRoomId)
          ?.getPeer(client.id);
        if (!peer) throw new Error("Voice peer was not found");
        const transport = getTransport(peer, request.direction);
        await transport.connect({
          dtlsParameters: request.dtlsParameters as DtlsParameters,
        });
        sendResponse(client, {
          type: "transport-connected",
          requestId: request.requestId,
          direction: request.direction,
        });
        break;
      }
      case "leave-room": {
        leaveVoiceRoom(client, voiceManager, clients);
        sendResponse(client, {
          type: "room-left",
          requestId: request.requestId,
        });
        break;
      }
      case "produce":
        if (!client.voiceRoomId) {
          throw new Error("You muist join a voice room first");
        }
        const peer = voiceManager
          .getRoom(client.voiceRoomId)
          ?.getPeer(client.id);
        if (!peer) throw new Error("Voice peer was not found");
        const producer = await peer.produce(
          request.rtpParameters as RtpParameters,
        );
        console.log("Producer created: ", {
          id: producer.id,
          kind: producer.kind,
          paused: producer.paused,
        });
        const stats = await producer.getStats();
        console.log("Initial producer stats: ", stats);
        sendResponse(client, {
          type: "producer-created",
          requestId: request.requestId,
          producerId: producer.id,
        });
        const room = voiceManager.getRoom(client.voiceRoomId);
        if (!room) throw new Error("Voice peer not found");
        for (const otherPeer of room.getPeers()) {
          if (otherPeer.id === client.id) continue;
          const otherClient = clients.get(otherPeer.id);
          if (!otherClient) continue;
          sendNotification(otherClient, {
            type: "new-producer",
            peerId: client.id,
            producerId: producer.id,
            kind: "audio",
          });
        }
        break;
      case "consume": {
        if (!client.voiceRoomId) throw new Error("You must join a room first");
        const room = voiceManager.getRoom(client.voiceRoomId);
        const peer = room?.getPeer(client.id);
        if (!room || !peer) throw new Error("Voice peer was not found");
        const rtpCapabilities = request.rtpCapabilities as RtpCapabilities;
        if (
          !room.router.canConsume({
            producerId: request.producerId,
            rtpCapabilities,
          })
        )
          throw new Error("Cannot consume this producer");
        const consumer = await peer?.consume(
          request.producerId,
          rtpCapabilities,
        );
        console.log("Server consumer created: ", {
          id: consumer.id,
          producerId: consumer.producerId,
          kind: consumer.kind,
          type: consumer.type,
          paused: consumer.paused,
        });
        sendResponse(client, {
          type: "consumer-created",
          requestId: request.requestId,
          consumerId: consumer.id,
          producerId: consumer.producerId,
          kind: "audio",
          rtpParameters: consumer.rtpParameters,
          type_: consumer.type,
          producerPaused: consumer.producerPaused,
        });
        break;
      }
      case "resume-consumer": {
        if (!client.voiceRoomId) throw new Error("You must join a room first");
        const peer = voiceManager
          .getRoom(client.voiceRoomId)
          ?.getPeer(client.id);
        const consumer = peer?.getConsumer(request.consumerId);
        if (!consumer) throw new Error("Consumer not found");
        console.log("Resuming consumer: ", consumer.id);
        await consumer.resume();
        console.log("Consumer resumed: ", {
          id: consumer.id,
          paused: consumer.paused,
        });
        sendResponse(client, {
          type: "consumer-resumed",
          requestId: request.requestId,
          consumerId: consumer.id,
        });
        break;
      }
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown voice error";
    sendResponse(client, {
      type: "error",
      requestId: request.requestId,
      message,
    });
  }
}
export async function handleVoiceStream(
  stream: WebTransportBidirectionalStream,
  client: Client,
  voiceManager: VoiceManager,
  clients: Map<string, Client>,
): Promise<void> {
  const reader = stream.readable.getReader();
  const writer = stream.writable.getWriter();
  client.signalWriter = writer;

  for (const message of client.pendingSignals.splice(0)) {
    await writer.write(encoder.encode(message));
  }
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex: number;
      while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        if (!line) continue;
        try {
          const request = JSON.parse(line) as VoiceRequest;
          await handleVoiceRequest(client, voiceManager, request, clients);
        } catch (error) {
          console.error("Invalid voice signaling message: ", error);
        }
      }
    }
  } catch (error) {
    console.error(`Voice signaling stream closed for ${client.id}:`);
  } finally {
    if (client.signalWriter === writer) {
      client.signalWriter = undefined;
    }
    reader.releaseLock();
    writer.releaseLock();
  }
}
export function startVoiceSignaling(
  session: WebTransport,
  client: Client,
  voiceManager: VoiceManager,
  clients: Map<string, Client>,
): void {
  void (async () => {
    const reader = session.incomingBidirectionalStreams.getReader();

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        await handleVoiceStream(value, client, voiceManager, clients);
      }
    } catch (error) {
      console.error(`Voice signaling failed for ${client.id}:`, error);
    } finally {
      leaveVoiceRoom(client, voiceManager, clients);
      reader.releaseLock();
    }
  })();
}
