import type {
  VoiceRequest,
  VoiceResponse,
  VoiceNotification,
  IncomingVoiceMessage,
} from "./voice-protocol";

// The request types without their requestId field.
type VoiceRequestPayload = VoiceRequest extends infer Request
  ? Request extends VoiceRequest
    ? Omit<Request, "requestId">
    : never
  : never;

// Maps each request to the response type it expects.
type ResponseTypeByRequest = {
  "join-room": "room-joined";
  "create-transport": "transport-created";
  "connect-transport": "transport-connected";
  produce: "producer-created";
  consume: "consumer-created";
  "resume-consumer": "consumer-resumed";
  "leave-room": "room-left";
};

type ResponseFor<Request extends VoiceRequestPayload> = Extract<
  VoiceResponse,
  { type: ResponseTypeByRequest[Request["type"]] }
>;

type SendSignal = (message: VoiceRequest) => Promise<void>;

type SubscribeToSignals = (
  handler: (message: IncomingVoiceMessage) => void,
) => () => void;

type PendingRequest = {
  resolve: (response: VoiceResponse) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
};

export class VoiceSignalingClient {
  private sendSignal: SendSignal;
  private unsubscribe: () => void;

  private pending = new Map<string, PendingRequest>();

  private notificationHandlers = new Set<
    (notification: VoiceNotification) => void
  >();

  private nextRequestId = 0;
  private timeoutMs: number;

  constructor(
    sendSignal: SendSignal,
    subscribeToSignals: SubscribeToSignals,
    timeoutMs = 10000,
  ) {
    this.sendSignal = sendSignal;
    this.timeoutMs = timeoutMs;

    this.unsubscribe = subscribeToSignals((message) => {
      if ("requestId" in message) {
        const pending = this.pending.get(message.requestId);

        if (!pending) return;

        clearTimeout(pending.timeout);
        this.pending.delete(message.requestId);

        if (message.type === "error") {
          pending.reject(new Error(message.message));
        } else {
          pending.resolve(message);
        }

        return;
      }

      for (const handler of this.notificationHandlers) {
        handler(message);
      }
    });
  }

  async request<Request extends VoiceRequestPayload>(
    request: Request,
  ): Promise<ResponseFor<Request>> {
    const requestId = String(++this.nextRequestId);

    return new Promise<ResponseFor<Request>>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Voice request timed out: ${request.type}`));
      }, this.timeoutMs);

      // Register before sending, so we can't miss a fast response.
      this.pending.set(requestId, {
        resolve: (response) => {
          resolve(response as ResponseFor<Request>);
        },
        reject,
        timeout,
      });

      const message = {
        ...request,
        requestId,
      } as VoiceRequest;

      // Handle failed writes as well as failed responses.
      this.sendSignal(message).catch((error) => {
        const pending = this.pending.get(requestId);

        if (!pending) return;

        clearTimeout(pending.timeout);
        this.pending.delete(requestId);

        pending.reject(
          error instanceof Error ? error : new Error(String(error)),
        );
      });
    });
  }

  onNotification(
    handler: (notification: VoiceNotification) => void,
  ): () => void {
    this.notificationHandlers.add(handler);

    return () => {
      this.notificationHandlers.delete(handler);
    };
  }

  close() {
    this.unsubscribe();

    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error("Voice signaling closed"));
    }

    this.pending.clear();
    this.notificationHandlers.clear();
  }
}
