import type { VoiceRequest, IncomingVoiceMessage } from "./voice-protocol";

export async function connectVoiceTransport(transport: WebTransport) {
  const stream = await transport.createBidirectionalStream();
  const writer = stream.writable.getWriter();
  const reader = stream.readable.getReader();

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const subscribers = new Set<(message: IncomingVoiceMessage) => void>();

  let buffer = "";
  let closed = false;

  async function readLoop() {
    try {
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
            const message = JSON.parse(line) as IncomingVoiceMessage;
            for (const handler of subscribers) {
              handler(message);
            }
          } catch (error) {
            console.error("Invalid voice signaling message:", error);
          }
        }
      }
    } catch (error) {
      if (!closed) {
        console.error("Voice signaling read error:", error);
      }
    }
  }

  void readLoop();

  function sendSignal(message: VoiceRequest): Promise<void> {
    if (closed) return Promise.reject(new Error("Voice transport is closed"));

    const payload = encoder.encode(JSON.stringify(message) + "\n");

    return writer.write(payload);
  }

  function subscribeToSignals(
    handler: (message: IncomingVoiceMessage) => void,
  ) {
    subscribers.add(handler);
    return () => {
      subscribers.delete(handler);
    };
  }

  async function close() {
    if (closed) return;
    closed = true;

    try {
      await reader.cancel();
      await writer.close();
    } catch (error) {
      console.error("Error closing voice transport:", error);
    } finally {
      reader.releaseLock();
      writer.releaseLock();
      subscribers.clear();
    }
  }

  return {
    sendSignal,
    subscribeToSignals,
    close,
  };
}
