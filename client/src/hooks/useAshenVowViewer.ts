import { useEffect, useRef, useState, type RefObject } from "react";
import { createViewer } from "../game/createViewer";
import { MAPS, type MapId } from "../game/config/maps";
import type { VoiceTransport } from "../game/network/multiplayer";
import type { ViewerApi } from "../game/types";

export type {
  ViewerApi,
  AudioPosition,
  SpatialAudioState,
} from "../game/types";

interface Options {
  containerRef: RefObject<HTMLDivElement | null>;
  tipRef: RefObject<HTMLDivElement | null>;
  noticeRef: RefObject<HTMLDivElement | null>;
  statusRef: RefObject<HTMLDivElement | null>;
  assetsBaseURL?: string;
  lobbyId: string;
  mapId?: MapId;
  onAuthRequired?: () => void | Promise<void>;
  /** The same account joined from another tab or device. */
  onReplaced?: () => void;
}

export function useAshenVowViewer({
  containerRef,
  tipRef,
  noticeRef,
  statusRef,
  assetsBaseURL = "/assets/",
  lobbyId,
  mapId = "ashenVow",
  onAuthRequired,
  onReplaced,
}: Options) {
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [api, setApi] = useState<ViewerApi | null>(null);
  const [voiceTransport, setVoiceTransport] = useState<VoiceTransport | null>(
    null,
  );
  const [playerId, setPlayerId] = useState<string | null>(null);
  // Remote player id -> username, from the control stream.
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});

  const onAuthRequiredRef = useRef(onAuthRequired);
  const onReplacedRef = useRef(onReplaced);
  useEffect(() => {
    onAuthRequiredRef.current = onAuthRequired;
    onReplacedRef.current = onReplaced;
  }, [onAuthRequired, onReplaced]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const dispose = createViewer({
      container,
      tipRef,
      noticeRef,
      statusRef,
      assetsBaseURL,
      lobbyId,
      map: MAPS[mapId],
      onProgress: setProgress,
      onReady: setApi,
      onError: setError,
      onVoice: setVoiceTransport,
      onPlayerId: setPlayerId,
      onPlayerName: (id, username) =>
        setPlayerNames((current) => ({ ...current, [id]: username })),
      onPlayerLeft: (id) =>
        setPlayerNames((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        }),
      onAuthRequired: () => onAuthRequiredRef.current?.(),
      onReplaced: () => onReplacedRef.current?.(),
    });

    return () => {
      dispose();
      setApi(null);
      setVoiceTransport(null);
      setPlayerId(null);
      setPlayerNames({});
    };
  }, [assetsBaseURL, lobbyId, mapId]);

  return { progress, error, api, voiceTransport, playerId, playerNames };
}
