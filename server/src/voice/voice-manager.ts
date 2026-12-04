import { Sfu } from "./sfu.js";
import { VoiceRoom } from "./voice-room.js";
import { VoicePeer } from "./voice-peer.js";
export class VoiceManager {
  private rooms = new Map<string, VoiceRoom>();
  private pendingCreations = new Map<string, Promise<VoiceRoom>>();
  private sfu: Sfu;
  private closed = false;
  constructor(sfu: Sfu) {
    this.sfu = sfu;
  }
  async createRoom(roomId: string): Promise<VoiceRoom> {
    if (this.closed) {
      throw new Error("VoiceManager is closed");
    }
    if (!roomId.trim()) {
      throw new Error("Room ID cannot be empty");
    }
    const existing = this.rooms.get(roomId);
    if (existing) return existing;
    //avoid creating duplicate routers
    const pending = this.pendingCreations.get(roomId);
    if (pending) return pending;
    const creation = this.createRoomInternal(roomId);
    this.pendingCreations.set(roomId, creation);

    try {
      return await creation;
    } finally {
      if (this.pendingCreations.get(roomId) === creation) {
        this.pendingCreations.delete(roomId);
      }
    }
  }
  private async createRoomInternal(roomId: string): Promise<VoiceRoom> {
    const router = await this.sfu.createRouter();
    if (this.closed) {
      router.close();
      throw new Error("VoiceManager is closed");
    }
    const room = new VoiceRoom(roomId, router);
    this.rooms.set(roomId, room);
    console.log(`Voice room created: ${roomId}`);
    return room;
  }
  getRoom(roomId: string): VoiceRoom | undefined {
    return this.rooms.get(roomId);
  }
  hasRoom(roomId: string): boolean {
    return this.rooms.has(roomId);
  }
  closeRoom(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.close();
    this.rooms.delete(roomId);
  }
  getRoomCount(): number {
    return this.rooms.size;
  }
  async joinRoom(roomId: string, peerId: string): Promise<VoicePeer> {
    const room = await this.createRoom(roomId);
    return room.addPeer(peerId);
  }
  leaveRoom(roomId: string, peerId: string) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    room.removePeer(peerId);
    if (room.getPeerCount() === 0) {
      this.closeRoom(roomId);
    }
  }
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await Promise.allSettled(this.pendingCreations.values());
    for (const room of this.rooms.values()) {
      room.close();
    }
    this.rooms.clear();
    this.pendingCreations.clear();
  }
}
