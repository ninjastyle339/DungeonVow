import { useEffect, useState, type FormEvent } from "react";
import {
  ApiError,
  acceptInvite,
  declineInvite,
  invitePlayer,
  kickMember,
  leaveParty,
  type PartyPayload,
} from "../lib/api";

interface PartyPanelProps {
  data: PartyPayload | null;
  userId: string;
  onRefresh: () => Promise<void>;
  onClose: () => void;
}

const PRIMARY =
  "rounded-md bg-[#e9b866] px-3 py-1.5 text-xs font-semibold text-[#191207] hover:bg-[#f3c77e] disabled:opacity-60";
const SECONDARY =
  "rounded-md border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.08] disabled:opacity-60";
const ROW =
  "flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-100";
const LABEL =
  "mb-2 mt-8 text-[11px] font-medium tracking-wider text-slate-500 uppercase";

export default function PartyPanel({
  data,
  userId,
  onRefresh,
  onClose,
}: PartyPanelProps) {
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  async function runAction(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      // refetch even after a failure, so stale invites disappear
      await onRefresh();
      setBusy(false);
    }
  }

  function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = username.trim();
    if (!name) return;
    void runAction(async () => {
      await invitePlayer(name);
      setUsername("");
    });
  }

  const party = data?.party ?? null;
  const invites = data?.invites ?? [];
  const isLeader = party?.leaderId === userId;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Party"
      className="fixed inset-0 z-50 overflow-y-auto bg-slate-950"
    >
      <div className="mx-auto w-full max-w-[440px] px-5 py-10">
        <button type="button" onClick={onClose} className={SECONDARY}>
          Back
        </button>
        <h1 className="mt-6 text-center text-2xl font-semibold text-white">Party</h1>

        {error && (
          <p role="alert" className="mt-6 text-sm text-red-300">{error}</p>
        )}

        {(!party || isLeader) && (
          <form onSubmit={handleInvite} className="mt-7 flex gap-2">
            <input
              aria-label="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Exact username"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm text-slate-100"
            />
            <button type="submit" disabled={busy} className={PRIMARY}>
              Invite
            </button>
          </form>
        )}

        {invites.length > 0 && (
          <section>
            <h2 className={LABEL}>Invites ({invites.length})</h2>
            <ul className="space-y-2">
              {invites.map((invite) => (
                <li key={invite.id} className={ROW}>
                  <span>
                    {invite.members.find((m) => m.id === invite.leaderId)?.username}'s party
                  </span>
                  <span className="flex gap-1.5">
                    <button type="button" disabled={busy} className={PRIMARY}
                      onClick={() => void runAction(() => acceptInvite(invite.id))}>
                      Accept
                    </button>
                    <button type="button" disabled={busy} className={SECONDARY}
                      onClick={() => void runAction(() => declineInvite(invite.id))}>
                      Decline
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <h2 className={LABEL}>Members</h2>
          {!party ? (
            <p className="text-sm text-slate-400">You're not in a party.</p>
          ) : (
            <>
              <ul className="space-y-2">
                {party.members.map((member) => (
                  <li key={member.id} className={ROW}>
                    <span>
                      {member.username}
                      {member.id === party.leaderId && " (leader)"}
                    </span>
                    {isLeader && member.id !== userId && (
                      <button type="button" disabled={busy} className={SECONDARY}
                        onClick={() => void runAction(() => kickMember(member.id))}>
                        Kick
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <button type="button" disabled={busy} className={`${SECONDARY} mt-3`}
                onClick={() => void runAction(leaveParty)}>
                Leave party
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
