type WebRTCSignal =
  | {
      type: "offer" | "answer";
      target: string;
      sdp: RTCSessionDescriptionInit;
    }
  | {
      type: "ice-candidate";
      target: string;
      candidate: RTCIceCandidateInit;
    };
type VoiceControlSignal =
  | { type: "voice-ready"; from: string }
  | { type: "voice-unavailable"; from: string }
  | { type: "voice-state"; peers: string[]; from: string };

export type IncomingVoiceSignal =
  | (WebRTCSignal & { from: string })
  | VoiceControlSignal;
export type OutgoingVoiceSignal = WebRTCSignal | VoiceControlSignal;
