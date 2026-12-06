import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ApiError,
  acceptFriendRequest,
  deleteFriendRequest,
  removeFriend,
  sendFriendRequest,
  type FriendsPayload,
} from "../lib/api";

interface FriendsProps {
  friends: FriendsPayload | null;
  onRefresh: () => Promise<void>;
  onClose: () => void;
  /** The lobby the player is in, or null in the picker. */
  currentLobbyId: string | null;
  onJoinLobby: (lobby: { id: string; name: string }) => void;
}

const PRIMARY_BUTTON =
  "rounded-md bg-[#e9b866] px-3 py-1.5 text-xs font-semibold text-[#191207] transition hover:bg-[#f3c77e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc574]/60 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60";

const SECONDARY_BUTTON =
  "rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-white/20 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60";

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="mb-2 text-[11px] font-medium tracking-wider text-slate-500 uppercase">
      {children}
    </h2>
  );
}


//  Full-screen friends page, renders above the running game.
export default function Friends({
  friends,
  onRefresh,
  onClose,
  currentLobbyId,
  onJoinLobby,
}: FriendsProps) {
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  // Refetch on open. SSE keeps the lists live after that, but this covers the
  // case where an event was missed while the stream was reconnecting.
  useEffect(() => {
    void onRefresh();
  }, [onRefresh]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  async function runAction(
    key: string,
    action: () => Promise<void>,
  ): Promise<void> {
    if (pending) return;
    setPending(key);
    setError(null);
    setNotice(null);
    try {
      await action();
      await onRefresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // turns a 401 from the refresh into a sign-out.
        await onRefresh();
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setPending(null);
    }
  }

  function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = username.trim();
    if (!name) {
      setError("Enter a username.");
      return;
    }

    void runAction("send", async () => {
      const result = await sendFriendRequest(name);
      setUsername("");
      setNotice(
        result.autoAccepted
          ? `You and ${name} are now friends.`
          : `Request sent to ${name}.`,
      );
    });
  }

  const incoming = friends?.incoming ?? [];
  const outgoing = friends?.outgoing ?? [];
  const accepted = friends?.friends ?? [];
  const busy = pending !== null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="friends-title"
      className="fixed inset-0 z-50 h-full w-full overflow-y-auto bg-slate-950"
    >
      <div className="flex min-h-full items-center justify-center px-5 py-10">
        <div className="view-fade w-full max-w-[440px] rounded-2xl border border-white/10 bg-[#0f151c]/90 p-7 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.9)] sm:p-8">
          <button
            type="button"
            onClick={onClose}
            className="mb-6 inline-flex items-center gap-1.5 rounded-md text-sm text-slate-400 transition hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Back
          </button>

          <h1
            id="friends-title"
            className="text-center text-[26px] font-semibold tracking-tight text-white"
          >
            Friends
          </h1>

          {error && (
            <p
              role="alert"
              className="mt-6 rounded-lg border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
            >
              {error}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className="mt-6 rounded-lg border border-[#e9b866]/30 bg-[#e9b866]/10 px-3.5 py-3 text-sm text-[#f3c77e]"
            >
              {notice}
            </p>
          )}

          <section className="mt-7">
            <SectionLabel>Add a friend</SectionLabel>
            <form onSubmit={handleSend} className="flex gap-2">
              <label htmlFor="friend-username" className="sr-only">
                Username
              </label>
              <input
                id="friend-username"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  setError(null);
                  setNotice(null);
                }}
                placeholder="Exact username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                disabled={busy}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-sm text-slate-100 transition placeholder:text-slate-500 focus:border-[#ffc574]/50 focus:bg-white/[0.06] focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={busy}
                className="shrink-0 rounded-lg bg-[#e9b866] px-4 py-2.5 text-sm font-semibold text-[#191207] transition hover:bg-[#f3c77e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc574]/60 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
              >
                {pending === "send" ? "Sending…" : "Send"}
              </button>
            </form>
          </section>

          {friends === null ? (
            <p className="mt-8 text-center text-sm text-slate-400">Loading…</p>
          ) : (
            <>
              {incoming.length > 0 && (
                <section className="mt-8">
                  <SectionLabel>Requests ({incoming.length})</SectionLabel>
                  <ul className="space-y-2">
                    {incoming.map((request) => {
                      const accepting = pending === `accept:${request.id}`;
                      return (
                        <li
                          key={request.id}
                          className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                        >
                          <span className="min-w-0 truncate text-sm text-slate-100">
                            {request.user.username}
                          </span>
                          <div className="flex shrink-0 gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(`accept:${request.id}`, () =>
                                  acceptFriendRequest(request.id),
                                )
                              }
                              className={PRIMARY_BUTTON}
                            >
                              {accepting ? "Accepting…" : "Accept"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void runAction(`decline:${request.id}`, () =>
                                  deleteFriendRequest(request.id),
                                )
                              }
                              className={SECONDARY_BUTTON}
                            >
                              Decline
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {outgoing.length > 0 && (
                <section className="mt-8">
                  <SectionLabel>Sent ({outgoing.length})</SectionLabel>
                  <ul className="space-y-2">
                    {outgoing.map((request) => (
                      <li
                        key={request.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                      >
                        <span className="min-w-0 truncate text-sm text-slate-100">
                          {request.user.username}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(`cancel:${request.id}`, () =>
                              deleteFriendRequest(request.id),
                            )
                          }
                          className={SECONDARY_BUTTON}
                        >
                          Cancel
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className="mt-8">
                <SectionLabel>
                  Friends{accepted.length > 0 ? ` (${accepted.length})` : ""}
                </SectionLabel>
                {accepted.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    No friends yet. Add someone by their exact username.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {accepted.map((friend) => (
                      <li
                        key={friend.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              friend.online ? "bg-emerald-500" : "bg-slate-500"
                            }`}
                          />
                          <span className="sr-only">
                            {friend.online ? "Online" : "Offline"}
                          </span>
                          <span className="truncate text-sm text-slate-100">
                            {friend.username}
                          </span>
                          {friend.lobby && (
                            <span className="shrink-0 text-xs text-slate-500">
                              in {friend.lobby.name}
                            </span>
                          )}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {friend.lobby &&
                            friend.lobby.id !== currentLobbyId && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onJoinLobby(friend.lobby!)}
                                className={PRIMARY_BUTTON}
                              >
                                Join
                              </button>
                            )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(`remove:${friend.id}`, () =>
                                removeFriend(friend.id),
                              )
                            }
                            className={SECONDARY_BUTTON}
                          >
                            Remove
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
