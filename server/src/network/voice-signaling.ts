import type { Client } from "./webtransport.js";

type VoiceSignalMessage =
  | {
      type: "offer" | "answer" | "ice-candidate";
      target: string;
      [keyof: string]: unknown;
    }
  | {
      type: "voice-ready" | "voice-unavailable";
    };
const encoder = new TextEncoder();
function isWebTransportError(err: unknown): boolean {
  return (
    (err instanceof Error && err.name === "WebTransportError") ||
    Object.prototype.toString.call(err) === "[object WebTransportError]"
  );
}
export function startVoiceSignaling(
  session: WebTransport,
  client: Client,
  clients: Map<string, Client>,
) {
  handleIncomingStreams(session, client, clients).catch((err) => {
    if (!(err instanceof WebTransportError)) {
      console.error(`Voice signaling error for ${client.id}:`, err);
    }
  });
}

async function handleIncomingStreams(
  session: WebTransport,
  client: Client,
  clients: Map<string, Client>,
): Promise<void> {
  try {
    for await (const stream of session.incomingBidirectionalStreams) {
      const reader = stream.readable.getReader();
      const writer = stream.writable.getWriter();
      client.signalWriter = writer;

      try {
        for (const pending of client.pendingSignals) {
          await writer.write(encoder.encode(pending));
        }
        client.pendingSignals.length = 0;

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let newlineIndex: number;
          while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
            const line = buffer.slice(0, newlineIndex);
            buffer = buffer.slice(newlineIndex + 1);
            if (!line) continue;
            try {
              const message = JSON.parse(line) as VoiceSignalMessage;
              if (message.type === "voice-ready") {
                const wasReady = client.voiceEnabled;
                client.voiceEnabled = true;
                const readyPeers = [...clients.values()]
                  .filter((peer) => peer.id !== client.id && peer.voiceEnabled)
                  .map((peer) => peer.id);
                await sendToClient(client, {
                  type: "voice-state",
                  peers: readyPeers,
                });
                if (!wasReady) {
                  await broadcastVoiceMessage(
                    {
                      type: "voice-ready",
                      from: client.id,
                    },
                    clients,
                    client.id,
                  );
                }
                continue;
              }
              if (message.type === "voice-unavailable") {
                if (client.voiceEnabled) {
                  client.voiceEnabled = false;
                  await broadcastVoiceMessage(
                    {
                      type: "voice-unavailable",
                      from: client.id,
                    },
                    clients,
                    client.id,
                  );
                }
                continue;
              }
              if (
                !["offer", "answer", "ice-candidate"].includes(message.type) ||
                !("target" in message) ||
                typeof message.target !== "string"
              ) {
                continue;
              }
              await forwardSignal(client, message, clients);
            } catch {
              console.error("Invalid voice signaling message");
            }
          }
        }
      } catch (err) {
        if (!isWebTransportError(err)) {
          console.error(`Voice stream error for ${client.id}:`, err);
        }
      } finally {
        reader.releaseLock();
        writer.releaseLock();
        if (client.signalWriter === writer) {
          client.signalWriter = undefined;
        }
      }
    }
  } catch (err) {
    // Expected when the client closes the WebTransport session
    if (!(err instanceof WebTransportError)) {
      console.error(`Voice signaling loop error for ${client.id}:`, err);
    }
  }
}
async function forwardSignal(
  sender: Client,
  message: Extract<
    VoiceSignalMessage,
    { type: "offer" | "answer" | "ice-candidate" }
  >,
  clients: Map<string, Client>,
): Promise<void> {
  const target = clients.get(message.target);
  if (!target || target.id === sender.id) return;
  const forwarded =
    JSON.stringify({
      ...message,
      from: sender.id,
    }) + "\n";
  if (!target.signalWriter) {
    target.pendingSignals.push(forwarded);
    return;
  }
  try {
    await target.signalWriter.write(encoder.encode(forwarded));
  } catch (error) {
    console.error("Failed to forward voice signal:", error);
  }
}
async function sendToClient(client: Client, message: object): Promise<void> {
  const serialized = JSON.stringify(message) + "\n";
  if (!client.signalWriter) {
    client.pendingSignals.push(serialized);
    return;
  }
  try {
    await client.signalWriter.write(encoder.encode(serialized));
  } catch (error) {
    console.error(`Failed to send voice message to ${client.id}`, error);
  }
}
async function broadcastVoiceMessage(
  message: object,
  clients: Map<string, Client>,
  excludeId?: string,
): Promise<void> {
  for (const client of clients.values()) {
    if (client.id === excludeId) continue;
    await sendToClient(client, message);
  }
}
