import type { Router } from "mediasoup/types";
import { VoicePeer } from "./voice-peer.js";
export class VoiceRoom {
  readonly id: string;
  readonly router: Router;
  private peers = new Map<string, VoicePeer>();
  constructor(id: string, router: Router) {
    this.id = id;
    this.router = router;
  }
  addPeer(peerId: string): VoicePeer {
    const existing = this.peers.get(peerId);
    if (existing) return existing;
    const peer = new VoicePeer(peerId, this.router);
    this.peers.set(peerId, peer);
    console.log(`Peer ${peerId} joined voice room ${this.id}`);
    return peer;
  }
  getPeer(peerId: string): VoicePeer | undefined {
    return this.peers.get(peerId);
  }
  removePeer(peerId: string): void {
    const peer = this.peers.get(peerId);
    if (!peer) return;
    peer.close();
    this.peers.delete(peerId);
    console.log(`Peer ${peerId} left voice room ${this.id}`);
  }
  hasPeer(peerId: string): boolean {
    return this.peers.has(peerId);
  }
  getPeerCount(): number {
    return this.peers.size;
  }
  getPeers(): VoicePeer[] {
    return [...this.peers.values()];
  }
  close(): void {
    this.router.close();
    console.log(`Voice room ${this.id} closed`);
  }
}
