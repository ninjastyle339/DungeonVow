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
    <div className="h-full w-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center px-5 py-10">
        <div className="view-fade w-full max-w-[420px] rounded-2xl border border-white/10 bg-[#0f151c]/85 p-7 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.9)] backdrop-blur-md sm:p-8">
          <h1 className="text-center text-[26px] font-semibold tracking-tight text-white">
            Choose a lobby
          </h1>
          <p className="mt-2 text-center text-sm text-slate-400">
            Signed in as <span className="text-slate-200">{user.username}</span>
          </p>

          {notice && (
            <p
              role="status"
              className="mt-5 rounded-lg border border-[#e9b866]/30 bg-[#e9b866]/10 px-3.5 py-3 text-sm text-[#f3dcae]"
            >
              {notice}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="mt-5 rounded-lg border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
            >
              {error}
            </p>
          )}

          <ul className="mx-auto mt-7 flex w-full max-w-[320px] flex-col gap-2.5">
            {lobbies === null && !error && (
              <li className="py-3 text-center text-sm text-slate-400">
                Loading lobbies…
              </li>
            )}
            {lobbies?.map((lobby) => (
              <li
                key={lobby.id}
                className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium text-white">{lobby.name}</p>
                  <p className="text-xs text-slate-400">
                    {lobby.players} online
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onJoin(lobby)}
                  className="rounded-lg bg-[#e9b866] px-4 py-2 text-sm font-semibold text-[#191207] transition hover:bg-[#f3c77e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc574]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 active:translate-y-px"
                >
                  Join
                </button>
              </li>
            ))}
          </ul>

          <div className="mx-auto mt-7 flex w-full max-w-[320px] items-center justify-between border-t border-white/10 pt-5">
            <button
              type="button"
              onClick={onOpenFriends}
              aria-label={
                pendingFriendRequests > 0
                  ? `Friends, ${pendingFriendRequests} pending requests`
                  : "Friends"
              }
              className="inline-flex items-center gap-1.5 rounded-md text-sm text-slate-300 transition hover:text-white focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none"
            >
              Friends
              {pendingFriendRequests > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e9b866] px-1 text-[10px] leading-none font-bold text-[#191207]">
                  {pendingFriendRequests > 9 ? "9+" : pendingFriendRequests}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              disabled={signingOut}
              className="rounded-md text-sm font-medium text-[#ffc574] transition hover:text-[#ffd899] focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none disabled:opacity-60"
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>

          <div className="mt-4 text-center">
            <button
              type="button"
              onClick={() => void onDeleteAccount()}
              className="rounded-md text-xs text-red-300/70 transition hover:text-red-300 focus-visible:ring-2 focus-visible:ring-red-300/50 focus-visible:outline-none"
            >
              Delete account
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
