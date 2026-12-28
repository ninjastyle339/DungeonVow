import { ApiError, getPlayTicket } from "../../lib/api";
import { encodeInput, decodeSnapshot } from "../../network/binary-protocol";
import { connectWebTransport } from "../../network/webtransport";
import { connectVoiceTransport } from "../../audio/voice-transport";
import { handleIncomingControlStreams } from "../../control/control-stream";
import type { PlayerState } from "../types";

export type VoiceTransport = Awaited<ReturnType<typeof connectVoiceTransport>>;

export interface MultiplayerEvents {
  onPlayerId: Parameters<typeof handleIncomingControlStreams>[1];
  onPlayerName: (id: string, username: string) => void;
  onPlayerState: (state: PlayerState) => void;
  onPlayerLeft: (id: string) => void;
  onVoice: (voice: VoiceTransport) => void;
  onAuthRequired: () => void | Promise<void>;
  onReplaced: () => void;
}

interface Options extends MultiplayerEvents {
  lobbyId: string;
  getInput: () => Parameters<typeof encodeInput>[0];
  isCancelled: () => boolean;
}

export function createMultiplayer(options: Options) {
  let transport: WebTransport | null = null;
  let datagramWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;
  let voice: VoiceTransport | null = null;
  let connecting = false;

  function send() {
    if (!datagramWriter) return;
    const payload = encodeInput(options.getInput());
    datagramWriter.write(new Uint8Array(payload)).catch(console.error);
  }

  async function receive(
    reader: ReadableStreamDefaultReader<Uint8Array>,
    ownId: unknown,
  ) {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        const packet = value.slice();
        const players = decodeSnapshot(packet.buffer as ArrayBuffer);
        if (!players) continue;
        for (const player of players) {
          if (ownId === player.id) continue;
          // console.log("update players");
          options.onPlayerState(player);
        }
      }
    } catch (err) {
      console.error("Datagram receive error:", err);
    } finally {
      reader.releaseLock();
    }
  }

  async function connect() {
    if (transport || connecting) return;
    connecting = true;

    let ticket: string;
    try {
      ticket = await getPlayTicket(options.lobbyId);
    } catch (err) {
      connecting = false;
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        // The session expired or was revoked; send the player back to auth.
        await options.onAuthRequired();
        return;
      }
      console.error("Could not get a play ticket:", err);
      return;
    }

    try {
      transport = await connectWebTransport(ticket);
      connecting = false;
      const id = await handleIncomingControlStreams(
        transport,
        options.onPlayerId,
        options.onPlayerLeft,
        options.onPlayerName,
      );
      console.log("Connected to multiplayer server");
      transport.closed
        .then((info) => {
          console.log("CLOSED OK", info.closeCode, info.reason);
          // 4000: the same account joined from somewhere else.
          if (info.closeCode === 4000 && !options.isCancelled()) {
            options.onReplaced();
          }
        })
        .catch((err) => console.log("CLOSED ERR ", err));
      transport.closed
        .catch(() => { })
        .finally(() => {
          datagramWriter = null;
        });
      voice = await connectVoiceTransport(transport);
      if (options.isCancelled()) {
        await voice?.close();
        transport.close();
        return;
      }
      options.onVoice(voice);
      console.log("Voice signaling stream established");

      datagramWriter = transport.datagrams.writable.getWriter();
      const reader = transport.datagrams.readable.getReader();
      send();
      await receive(reader, id);
      console.log("Disconnected from multiplayer server");
    } catch (err) {
      console.error("WebTransport connection failed:", err);
      connecting = false;
      transport = null;
    }
  }

  return {
    connect,
    send,
    close() {
      voice?.close();
      transport?.close();
    },
  };
}
