import { useState, type FormEvent } from "react";
import { validateUsername } from "../../lib/auth";
import { ApiError, claimUsername, type SessionUser } from "../../lib/api";
import AuthField from "./AuthField";

interface UsernamePromptProps {
  user: SessionUser;
  onCompleted: (user: SessionUser) => void;
  onSignOut: () => void | Promise<void>;
}

/**
 * Google sign-in establishes an identity but not a username. This step runs
 * once, before the player can enter the game.
 */
export default function UsernamePrompt({
  user,
  onCompleted,
  onSignOut,
}: UsernamePromptProps) {
  const [username, setUsername] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const problem = validateUsername(username);
    setFieldError(problem);
    setFormError(null);
    if (problem) {
      document.getElementById("username")?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const next = await claimUsername(username.trim());
      onCompleted(next);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) {
          await onSignOut();
          return;
        }
        if (error.fields?.username) {
          setFieldError(error.fields.username);
          document.getElementById("username")?.focus();
        } else {
          setFormError(error.message);
        }
      } else {
        setFormError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center px-5 py-10">
        <div className="view-fade w-full max-w-[420px] rounded-2xl border border-white/10 bg-[#0f151c]/85 p-7 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.9)] backdrop-blur-md sm:p-8">
          <h1 className="text-center text-[26px] font-semibold tracking-tight text-white">
            Choose a username
          </h1>
          <p className="mt-2 text-center text-sm text-slate-400">
            Signed in as {user.email}
          </p>

          <form
            noValidate
            onSubmit={handleSubmit}
            className="mx-auto mt-7 w-full max-w-[320px] space-y-5"
          >
            {formError && (
              <p
                role="alert"
                className="rounded-lg border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
              >
                {formError}
              </p>
            )}

            <AuthField
              id="username"
              label="Username"
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setFieldError(null);
              }}
              error={fieldError ?? undefined}
              autoComplete="username"
              placeholder="your_username"
              autoFocus
              disabled={submitting}
            />

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-[#e9b866] px-4 py-3 text-sm font-semibold text-[#191207] transition hover:bg-[#f3c77e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc574]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Saving…" : "Continue"}
            </button>

            <p className="pt-1 text-center text-sm text-slate-400">
              <button
                type="button"
                onClick={() => void onSignOut()}
                disabled={submitting}
                className="rounded font-medium text-[#ffc574] transition hover:text-[#ffd899] focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none disabled:opacity-60"
              >
                Sign out
              </button>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
}
