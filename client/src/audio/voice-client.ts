import type {
  OutgoingVoiceSignal,
  IncomingVoiceSignal,
} from "./voice-signaling";

export class VoiceClient {
  private sendSignal: (message: OutgoingVoiceSignal) => void;
  private onRemoteStream: (peerId: string, stream: MediaStream) => void;

  private localStream: MediaStream;
  private peers = new Map<string, RTCPeerConnection>();
  private pendingCandidates = new Map<string, RTCIceCandidateInit[]>();
  private onPeerDisconnected: (peerId: string) => void;
  constructor(
    localStream: MediaStream,
    sendSignal: (message: OutgoingVoiceSignal) => void,
    onRemoteStream: (peerId: string, stream: MediaStream) => void,
    onPeerDisconnected: (peerId: string) => void,
  ) {
    this.localStream = localStream;
    this.sendSignal = sendSignal;
    this.onRemoteStream = onRemoteStream;
    this.onPeerDisconnected = onPeerDisconnected;
  }
  private createPeerConnection(peerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection({
      iceServers: [
        {
          urls: "stun:stun.l.google.com:19302",
        },
      ],
    });

    this.peers.set(peerId, pc);
    for (const track of this.localStream.getAudioTracks()) {
      pc.addTrack(track, this.localStream);
    }
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal({
          type: "ice-candidate",
          target: peerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };
    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (stream) {
        this.onRemoteStream(peerId, stream);
      }
    };

    pc.onconnectionstatechange = () => {
      console.log(`Peer ${peerId}`, pc.connectionState);
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.removePeer(peerId);
      }
    };
    return pc;
  }
  private removePeer(peerId: string, notify = true) {
    const pc = this.peers.get(peerId);
    if (!pc) return;
    this.peers.delete(peerId);
    this.pendingCandidates.delete(peerId);
    if (pc.connectionState !== "closed") {
      pc.close();
    }
    if (notify) {
      this.onPeerDisconnected(peerId);
    }
  }
  async connectTo(peerId: string): Promise<void> {
    const pc = this.createPeerConnection(peerId);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    this.sendSignal({
      type: "offer",
      target: peerId,
      sdp: pc.localDescription!,
    });
  }
  async handleSignal(message: IncomingVoiceSignal): Promise<void> {
    const peerId = message.from;
    switch (message.type) {
      case "offer": {
        const pc = this.peers.get(peerId) ?? this.createPeerConnection(peerId);
        await pc.setRemoteDescription(message.sdp);
        await this.flushCandidates(peerId);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.sendSignal({
          type: "answer",
          target: peerId,
          sdp: pc.localDescription!,
        });
        break;
      }
      case "answer": {
        const pc = this.peers.get(peerId);
        if (!pc) {
          console.error("Received answer without peer");
          return;
        }
        await pc.setRemoteDescription(message.sdp);
        await this.flushCandidates(peerId);
        break;
      }
      case "ice-candidate": {
        const pc = this.peers.get(peerId);
        if (!pc || !pc.remoteDescription) {
          const candidates = this.pendingCandidates.get(peerId) ?? [];
          candidates.push(message.candidate);
          this.pendingCandidates.set(peerId, candidates);
          return;
        }
        await pc.addIceCandidate(message.candidate);
        break;
      }
    }
  }
  private async flushCandidates(peerId: string): Promise<void> {
    const pc = this.peers.get(peerId);
    if (!pc) return;
    const candidates = this.pendingCandidates.get(peerId) ?? [];
    this.pendingCandidates.delete(peerId);
    for (const candidate of candidates) {
      await pc.addIceCandidate(candidate);
    }
  }
  disconnectFrom(peerId: string) {
    this.removePeer(peerId);
  }
  close() {
    for (const peerId of [...this.peers.keys()]) {
      this.removePeer(peerId, false);
    }
    this.pendingCandidates.clear();
  }
}
