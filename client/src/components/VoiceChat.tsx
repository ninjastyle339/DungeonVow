import { useEffect, useRef, useState } from "react";
import { SfuVoiceClient } from "../audio/sfu-voice-client";
import type {
  VoiceRequest,
  IncomingVoiceMessage,
} from "../audio/voice-protocol";
import type { SpatialAudioState } from "../hooks/useAshenVowViewer";

type VoiceChatProps = {
  roomId: string;

  sendSignal: (message: VoiceRequest) => Promise<void>;
  subscribeToSignals: (
    handler: (message: IncomingVoiceMessage) => void,
  ) => () => void;

  localPlayerId: string | null;
  localUsername: string;
  playerNames: Record<string, string>;
  getSpatialAudioState: () => SpatialAudioState;
};

type PeerAudioNodes = {
  source: MediaStreamAudioSourceNode;
  panner: PannerNode;
  gain: GainNode;
};

export function VoiceChat({
  roomId,
  sendSignal,
  subscribeToSignals,
  localPlayerId,
  localUsername,
  playerNames,
  getSpatialAudioState,
}: VoiceChatProps) {
  const voiceRef = useRef<SfuVoiceClient | null>(null);

  const audioNodes = useRef<Map<string, PeerAudioNodes>>(new Map());

  const audioContextRef = useRef<AudioContext | null>(null);

  const cleanupRef = useRef<(() => void) | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connectedPeers, setConnectedPeers] = useState<Set<string>>(new Set());

  function removePeerAudio(peerId: string) {
    const nodes = audioNodes.current.get(peerId);

    if (!nodes) return;

    nodes.source.disconnect();
    nodes.panner.disconnect();
    nodes.gain.disconnect();

    audioNodes.current.delete(peerId);

    setConnectedPeers((current) => {
      const updated = new Set(current);
      updated.delete(peerId);
      return updated;
    });
  }

  async function enableVoice() {
    if (enabled || connecting) return;

    if (!localPlayerId) {
      setError("Waiting for your player ID.");
      return;
    }

    if (!roomId) {
      setError("No voice room has been specified.");
      return;
    }

    setConnecting(true);
    setError(null);

    let localStream: MediaStream | null = null;
    let audioContext: AudioContext | null = null;
    let voice: SfuVoiceClient | null = null;

    try {
      // 1. Initialize the audio context.
      audioContext = new AudioContext();
      await audioContext.resume();

      audioContextRef.current = audioContext;

      // 2. Request microphone permission.
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      // 3. Create our SFU client.
      voice = new SfuVoiceClient(
        sendSignal,
        subscribeToSignals,

        // Called when another player starts sending audio.
        (remotePeerId, remoteStream) => {
          removePeerAudio(remotePeerId);

          const source = audioContext!.createMediaStreamSource(remoteStream);

          const panner = audioContext!.createPanner();
          const gain = audioContext!.createGain();

          panner.panningModel = "HRTF";
          panner.distanceModel = "inverse";

          panner.refDistance = 1;
          panner.maxDistance = 30;
          panner.rolloffFactor = 1;

          gain.gain.value = 1;

          source.connect(panner);
          panner.connect(gain);
          gain.connect(audioContext!.destination);

          audioNodes.current.set(remotePeerId, {
            source,
            panner,
            gain,
          });
          const audio = new Audio();
          audio.srcObject = remoteStream;
          audio.muted = true;
          void audio.play().catch(console.error);

          const track = remoteStream.getAudioTracks()[0];

          console.log("Remote track diagnostics:", {
            id: track.id,
            enabled: track.enabled,
            muted: track.muted,
            readyState: track.readyState,
            settings: track.getSettings(),
          });
          setConnectedPeers((current) => {
            const updated = new Set(current);
            updated.add(remotePeerId);
            return updated;
          });
        },

        // Called when another player's audio ends.
        (remotePeerId) => {
          removePeerAudio(remotePeerId);
        },
      );

      voiceRef.current = voice;

      // 4. Join the SFU room.
      await voice.joinRoom(roomId);

      // 5. Publish our microphone audio.
      const audioTrack = localStream.getAudioTracks()[0];

      if (!audioTrack) {
        throw new Error("No microphone audio track was found");
      }

      await voice.publishAudio(audioTrack);

      // 6. Set up cleanup for unmounting.
      cleanupRef.current = () => {
        void voice!.close();

        localStream!.getTracks().forEach((track) => track.stop());

        for (const nodes of audioNodes.current.values()) {
          nodes.source.disconnect();
          nodes.panner.disconnect();
          nodes.gain.disconnect();
        }

        audioNodes.current.clear();

        setConnectedPeers(new Set());

        if (audioContext!.state !== "closed") {
          void audioContext!.close();
        }

        audioContextRef.current = null;
        voiceRef.current = null;
      };

      setEnabled(true);
    } catch (err) {
      console.error("Failed to initialize voice:", err);

      // Clean up partially initialized resources.
      if (voice) {
        await voice.close();
      }

      localStream?.getTracks().forEach((track) => track.stop());

      if (audioContext && audioContext.state !== "closed") {
        await audioContext.close();
      }

      audioContextRef.current = null;
      voiceRef.current = null;

      setError(
        err instanceof Error ? err.message : "Could not initialize voice chat.",
      );
    } finally {
      setConnecting(false);
    }
  }

  // --------------------------------------------------
  // Spatial audio updates
  // --------------------------------------------------

  useEffect(() => {
    if (!enabled) return;

    const audioContext = audioContextRef.current;
    if (!audioContext) return;

    let animationFrame = 0;

    function updateSpatialAudio() {
      const state = getSpatialAudioState();
      const listener = audioContext!.listener;
      const now = audioContext!.currentTime;

      const smooth = (param: AudioParam, value: number) => {
        param.setTargetAtTime(value, now, 0.05);
      };

      // Update the listener (our local player).
      smooth(listener.positionX, state.listener.position.x);
      smooth(listener.positionY, state.listener.position.y);
      smooth(listener.positionZ, state.listener.position.z);

      smooth(listener.forwardX, state.listener.forward.x);
      smooth(listener.forwardY, state.listener.forward.y);
      smooth(listener.forwardZ, state.listener.forward.z);

      smooth(listener.upX, 0);
      smooth(listener.upY, 1);
      smooth(listener.upZ, 0);

      const MAX_VOICE_DISTANCE = 20;

      // Update every remote player's spatial audio.
      for (const player of state.players) {
        const nodes = audioNodes.current.get(player.id);

        if (!nodes) continue;

        smooth(nodes.panner.positionX, player.position.x);
        smooth(nodes.panner.positionY, player.position.y);
        smooth(nodes.panner.positionZ, player.position.z);

        const dx = state.listener.position.x - player.position.x;
        const dy = state.listener.position.y - player.position.y;
        const dz = state.listener.position.z - player.position.z;

        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);

        const volume = distance >= MAX_VOICE_DISTANCE ? 0 : 1;

        smooth(nodes.gain.gain, volume);
      }

      animationFrame = requestAnimationFrame(updateSpatialAudio);
    }

    updateSpatialAudio();

    return () => {
      cancelAnimationFrame(animationFrame);
    };
  }, [enabled, getSpatialAudioState]);

  // --------------------------------------------------
  // Cleanup on component unmount
  // --------------------------------------------------

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  return (
    <div className="flex flex-col gap-2 rounded bg-black/80 p-3 text-white">
      <button
        onClick={enableVoice}
        disabled={enabled || connecting}
        className="rounded bg-blue-600 px-3 py-1 disabled:opacity-50"
      >
        {connecting
          ? "Enabling..."
          : enabled
            ? "Voice enabled"
            : "Enable voice"}
      </button>

      {enabled && (
        <div className="flex flex-col gap-2">
          <p className="text-sm">
            You: {localUsername}
          </p>

          <p className="text-sm">Voice room: {roomId}</p>

          <p className="text-sm">Connected players: {connectedPeers.size}</p>

          {connectedPeers.size > 0 && (
            <div className="text-xs text-white/70">
              {[...connectedPeers].map((peerId) => (
                <p key={peerId}>{playerNames[peerId] ?? peerId}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {error && <p className="text-sm text-red-300">{error}</p>}
    </div>
  );
}
