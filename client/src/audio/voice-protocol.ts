export type TransportDirection = "send" | "recv";

export type VoiceRequest =
  | {
      type: "join-room";
      requestId: string;
      roomId: string;
    }
  | {
      type: "create-transport";
      requestId: string;
      direction: TransportDirection;
    }
  | {
      type: "connect-transport";
      requestId: string;
      direction: TransportDirection;
      dtlsParameters: object;
    }
  | {
      type: "produce";
      requestId: string;
      kind: "audio";
      rtpParameters: object;
    }
  | {
      type: "consume";
      requestId: string;
      producerId: string;
      rtpCapabilities: object;
    }
  | {
      type: "resume-consumer";
      requestId: string;
      consumerId: string;
    }
  | {
      type: "leave-room";
      requestId: string;
    };

export type VoiceResponse =
  | {
      type: "room-joined";
      requestId: string;
      roomId: string;
      routerRtpCapabilities: object;
    }
  | {
      type: "transport-created";
      requestId: string;
      direction: TransportDirection;
      id: string;
      iceParameters: object;
      iceCandidates: object[];
      dtlsParameters: object;
    }
  | {
      type: "transport-connected";
      requestId: string;
      direction: TransportDirection;
    }
  | {
      type: "producer-created";
      requestId: string;
      producerId: string;
    }
  | {
      type: "consumer-created";
      requestId: string;
      consumerId: string;
      producerId: string;
      kind: "audio";
      rtpParameters: object;
      type_: string;
      producerPaused: boolean;
    }
  | {
      type: "consumer-resumed";
      requestId: string;
      consumerId: string;
    }
  | {
      type: "room-left";
      requestId: string;
    }
  | {
      type: "error";
      requestId: string;
      message: string;
    };

export type VoiceNotification =
  | {
      type: "new-producer";
      peerId: string;
      producerId: string;
      kind: "audio";
    }
  | {
      type: "producer-closed";
      producerId: string;
    };

export type IncomingVoiceMessage = VoiceResponse | VoiceNotification;
