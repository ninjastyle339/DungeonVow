import { useEffect, useState } from "react";
import { ApiError, getLobbies } from "../lib/api";
import type { LobbyInfo, SessionUser } from "../lib/api";

const REFRESH_INTERVAL_MS = 5000;

interface LobbyPickerProps {
  user: SessionUser;
  onJoin: (lobby: LobbyInfo) => void;
  onSignOut: () => void | Promise<void>;
  signingOut: boolean;
  pendingFriendRequests: number;
  onOpenFriends: () => void;
  /** Why the player was sent back here, if they were. */
  notice: string | null;
  onDeleteAccount: () => void | Promise<void>;
}

export default function LobbyPicker({
  user,
  onJoin,
  onSignOut,
  signingOut,
  pendingFriendRequests,
  onOpenFriends,
  notice,
  onDeleteAccount,
}: LobbyPickerProps) {
  const [lobbies, setLobbies] = useState<LobbyInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // poll for player counts
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const next = await getLobbies();
        if (!active) return;
        setLobbies(next);
        setError(null);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          await onSignOut();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Could not load the lobbies.",
        );
      }
    }
    void load();
    const timer = setInterval(() => void load(), REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [onSignOut]);
   
return (
  <div className="relative isolate h-full w-full overflow-y-auto bg-[#100b0b]">

    {/* Background artwork - same as AuthScreen */}
    <div className="pointer-events-none fixed inset-0 z-0">
      <img
        src="/images/AuthScreen.png"
        alt=""
        className="ashen-background h-full w-full object-cover object-center"
      />
      <div className="absolute inset-0 bg-[#100b0b]/25" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#100b0b]/65 via-transparent to-[#100b0b]/20" />
    </div>

    {/* Main content */}
    <div className="relative z-10 flex min-h-full items-center justify-center px-5 py-10">

      {/* Main lobby panel */}
      <div className="ashen-panel view-fade relative w-full max-w-[480px] p-6 sm:p-9">

        {/* Decorative corners */}
        <span className="ashen-corner ashen-corner-tl" />
        <span className="ashen-corner ashen-corner-tr" />
        <span className="ashen-corner ashen-corner-bl" />
        <span className="ashen-corner ashen-corner-br" />

        {/* Header */}
        <div className="mb-7 text-center">
          <p className="mb-2 font-pixel text-[9px] tracking-[0.2em] text-[#a9784c]">
            THE FALLEN KINGDOM
          </p>

          <h1 className="ashen-title text-3xl sm:text-4xl">
            CHOOSE A LOBBY
          </h1>

          <div className="mx-auto mt-4 flex max-w-[260px] items-center gap-3">
            <span className="h-[2px] flex-1 bg-[#8e5935]" />
            <span className="text-lg text-[#d9a15e]">✥</span>
            <span className="h-[2px] flex-1 bg-[#8e5935]" />
          </div>

          <p className="mt-4 font-retro text-xl text-[#b99a7b]">
            Signed in as{' '}
            <span className="text-[#e8bd82]">{user.username}</span>
          </p>
        </div>

        {/* Notice */}
        {notice && (
          <p
            role="status"
            className="mb-4 border border-[#a9784c]/50 bg-[#a9784c]/10 px-3 py-3 font-retro text-lg text-[#e8bd82]"
          >
            {notice}
          </p>
        )}

        {/* Error */}
        {error && (
          <p
            role="alert"
            className="mb-4 border border-red-800 bg-[#351411]/80 px-3 py-3 font-retro text-lg text-red-300"
          >
            {error}
          </p>
        )}

        {/* Lobby list */}
        <div className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="font-pixel text-[9px] text-[#b98a5c]">
              AVAILABLE WORLDS
            </span>

            <span className="font-retro text-base text-[#907861]">
              {lobbies === null
                ? 'Searching...'
                : `${lobbies.length} worlds found`}
            </span>
          </div>

          <ul className="flex flex-col gap-3">

            {lobbies === null && !error && (
              <li className="border border-[#75503a] bg-[#17100e]/80 px-4 py-6 text-center font-retro text-xl text-[#b99a7b]">
                Searching for worlds...
              </li>
            )}

            {lobbies?.map((lobby) => (
              <li
                key={lobby.id}
                className="ashen-lobby-row flex w-full items-center justify-between gap-4 px-4 py-3"
              >
               <div className="min-w-0 flex-1">

                  <div className="mt-1 flex items-center gap-2">
                    <span className="h-2 w-2 bg-[#b98a5c]" />
                    <p className="font-retro text-lg text-[#9b826b]">
                      {lobby.players} online
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onJoin(lobby)}
                  className="ashen-button shrink-0 px-4 py-2 text-xs tracking-wider flex-1"
                >
                  Enter
                </button>
              </li>
            ))}

            {lobbies?.length === 0 && !error && (
              <li className="border border-[#75503a] bg-[#17100e]/80 px-4 py-6 text-center font-retro text-xl text-[#b99a7b]">
                No worlds are available.
              </li>
            )}
          </ul>
        </div>

        {/* Footer divider */}
        <div className="mb-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-[#68452f]" />
          <span className="text-[#b98a5c]">✥</span>
          <span className="h-px flex-1 bg-[#68452f]" />
        </div>

        {/* Friends and sign out */}
        <div className="flex items-center justify-between gap-3">

          <button
            type="button"
            onClick={onOpenFriends}
            aria-label={
              pendingFriendRequests > 0
                ? `Friends, ${pendingFriendRequests} pending requests`
                : 'Friends'
            }
            className="flex items-center gap-2 border border-[#75503a] bg-[#211711] px-3 py-2 font-retro text-xl text-[#d6b28a] transition hover:border-[#d09a5b] hover:text-[#f0c28e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c18a52]"
          >
            Friends

            {pendingFriendRequests > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center bg-[#b87935] px-1 font-pixel text-[9px] text-[#1b1009]">
                {pendingFriendRequests > 9 ? '9+' : pendingFriendRequests}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => void onSignOut()}
            disabled={signingOut}
            className="font-retro text-xl text-[#c99b6b] transition hover:text-[#f0c28e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c18a52] disabled:opacity-50"
          >
            {signingOut ? 'Signing out...' : 'Sign out'}
          </button>
        </div>

        {/* Delete account */}
        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => void onDeleteAccount()}
            className="font-retro text-lg text-red-400/70 transition hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50"
          >
            Delete account
          </button>
        </div>

      </div>
    </div>
  </div>
);
}
