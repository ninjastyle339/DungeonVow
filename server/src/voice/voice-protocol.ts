export type TransportDirection = "send" | "recv";
export type JsonObject = object;

interface RequestBase {
  requestId: string;
}
export type VoiceRequest =
  | (RequestBase & {
      type: "join-room";
      roomId: string;
    })
  | (RequestBase & {
      type: "create-transport";
      direction: TransportDirection;
    })
  | (RequestBase & {
      type: "connect-transport";
      direction: TransportDirection;
      dtlsParameters: JsonObject;
    })
  | (RequestBase & {
      type: "produce";
      kind: "audio";
      rtpParameters: JsonObject;
    })
  | (RequestBase & {
      type: "consume";
      producerId: string;
      rtpCapabilities: JsonObject;
    })
  | (RequestBase & {
      type: "resume-consumer";
      consumerId: string;
    })
  | (RequestBase & {
      type: "leave-room";
    });
interface ResponseBase {
  requestId: string;
}
export type VoiceResponse =
  | (ResponseBase & {
      type: "room-joined";
      roomId: string;
      routerRtpCapabilities: JsonObject;
    })
  | (ResponseBase & {
      type: "transport-created";
      direction: TransportDirection;
      id: string;
      iceParameters: JsonObject;
      iceCandidates: JsonObject[];
      dtlsParameters: JsonObject;
    })
  | (ResponseBase & {
      type: "transport-connected";
      direction: TransportDirection;
    })
  | (ResponseBase & {
      type: "producer-created";
      producerId: string;
    })
  | (ResponseBase & {
      type: "consumer-created";
      consumerId: string;
      producerId: string;
      kind: "audio";
      rtpParameters: JsonObject;
      type_: string;
      producerPaused: boolean;
    })
  | (ResponseBase & {
      type: "consumer-resumed";
      consumerId: string;
    })
  | (ResponseBase & {
      type: "room-left";
    })
  | (ResponseBase & {
      type: "error";
      message: string;
    });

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
