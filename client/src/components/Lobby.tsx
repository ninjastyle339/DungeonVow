import { useRef, useState } from "react";
import { useAshenVowViewer } from "../hooks/useAshenVowViewer";
import type { SessionUser } from "../lib/api";
import { VoiceChat } from "./VoiceChat";
interface LobbyProps {
  user: SessionUser;
  onSignOut: () => void | Promise<void>;
  signingOut: boolean;
  pendingFriendRequests: number;
  onOpenFriends: () => void;
  lobbyId: string;
  lobbyName: string;
  onChangeLobby: () => void;
  onReplaced: () => void;
  pendingPartyInvites: number;
  onOpenParty: () => void;
}

export default function Lobby({
  user,
  onSignOut,
  signingOut,
  pendingFriendRequests,
  onOpenFriends,
  lobbyId,
  lobbyName,
  onChangeLobby,
  onReplaced,
  pendingPartyInvites,
  onOpenParty,
}: LobbyProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);

  const [crowd, setCrowd] = useState(false);
  const [routes, setRoutes] = useState(false);
  const [collision, setCollision] = useState(false);

  const { progress, error, api, voiceTransport, playerId, playerNames } =
    useAshenVowViewer({
      containerRef,
      tipRef,
      noticeRef,
      statusRef,
      assetsBaseURL: "/assets/",
      lobbyId,
      onAuthRequired: onSignOut,
      onReplaced,
    });

  const ready = api !== null;

  return (
    <div className="relative w-full h-screen overflow-hidden bg-[#151b20]">
      <div ref={containerRef} className="absolute inset-0" />

      {/* Account chip */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-3 rounded-full border border-white/10 bg-black/45 px-3 py-1.5 backdrop-blur">
        <button
          type="button"
          onClick={onOpenParty}
          aria-label={
            pendingPartyInvites > 0
              ? `Party, ${pendingPartyInvites} pending invites`
              : "Party"
          }
          className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-white/85 transition hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none"
        >
          Party
          {pendingPartyInvites > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e9b866] px-1 text-[10px] leading-none font-bold text-[#191207]">
              {pendingPartyInvites > 9 ? "9+" : pendingPartyInvites}
            </span>
          )}
        </button>
        <span className="h-4 w-px bg-white/10" aria-hidden="true" />
        
        <button
          type="button"
          onClick={onOpenFriends}
          aria-label={
            pendingFriendRequests > 0
              ? `Friends, ${pendingFriendRequests} pending requests`
              : "Friends"
          }
          className="inline-flex items-center gap-1.5 rounded-md text-xs font-medium text-white/85 transition hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none"
        >
          Friends
          {pendingFriendRequests > 0 && (
            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e9b866] px-1 text-[10px] leading-none font-bold text-[#191207]">
              {pendingFriendRequests > 9 ? "9+" : pendingFriendRequests}
            </span>
          )}
        </button>
        <span className="h-4 w-px bg-white/10" aria-hidden="true" />
        <span className="text-xs font-medium text-white/60">{lobbyName}</span>
        <span className="h-4 w-px bg-white/10" aria-hidden="true" />
        <span className="max-w-[140px] truncate text-xs font-medium text-white/85">
          {user.username}
        </span>
        <button
          type="button"
          onClick={() => void onSignOut()}
          disabled={signingOut}
          className="text-xs font-medium text-[#ffc574] transition hover:text-[#ffd899] focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none disabled:opacity-60"
        >
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>

      {/* Toolbar */}
      <div className="absolute top-3 left-3 flex gap-2 z-10">
        <button onClick={onChangeLobby}>Change lobby</button>

        <button disabled={!ready} onClick={() => api?.overview()}>
          Overview
        </button>

        <button disabled={!ready} onClick={() => api?.startWalk()}>
          Walk
        </button>

        <button disabled={!ready} onClick={() => api?.topDown()}>
          Top
        </button>

        <label>
          <input
            type="checkbox"
            disabled={!ready}
            checked={crowd}
            onChange={(e) => {
              setCrowd(e.target.checked);
              api?.setCrowdVisible(e.target.checked);
            }}
          />
          Crowd
        </label>

        <label>
          <input
            type="checkbox"
            disabled={!ready}
            checked={routes}
            onChange={(e) => {
              setRoutes(e.target.checked);
              api?.setRoutesVisible(e.target.checked);
            }}
          />
          Routes
        </label>

        <label>
          <input
            type="checkbox"
            disabled={!ready}
            checked={collision}
            onChange={(e) => {
              setCollision(e.target.checked);
              api?.setCollisionVisible(e.target.checked);
            }}
          />
          Collision
        </label>
      </div>

      {/* Voice chat */}
      {voiceTransport && api && (
        <div className="absolute top-16 left-3 z-10">
          <VoiceChat
            sendSignal={voiceTransport.sendSignal}
            subscribeToSignals={voiceTransport.subscribeToSignals}
            localPlayerId={playerId}
            localUsername={user.username ?? ""}
            playerNames={playerNames}
            roomId={lobbyId}
            getSpatialAudioState={api.getSpatialAudioState}
          />
        </div>
      )}

      {/* Crosshair (pointer-lock) */}
      <div
        ref={tipRef}
        className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 text-sm text-white/80 z-10 pointer-events-none"
      />

      {/* Interaction notice */}
      <div
        ref={noticeRef}
        style={{ display: "none" }}
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-black/70 text-white p-4 rounded whitespace-pre-wrap max-w-md z-20"
      />

      {/* Status */}
      <div
        ref={statusRef}
        className="absolute bottom-3 right-3 text-xs text-white/60 whitespace-pre text-right z-10 pointer-events-none"
      />

      {/* Loading / error */}
      {!ready && !error && (
        <div className="absolute inset-0 grid place-items-center text-white z-30">
          Opening the sanctuary… {progress}%
        </div>
      )}

      {error && (
        <div className="absolute inset-0 grid place-items-center text-red-300 p-8 text-center z-30">
          Unable to load the viewer. {error}
        </div>
      )}
    </div>
  );
}
