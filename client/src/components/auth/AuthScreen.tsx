import { useState } from "react";
import type { AuthMode } from "../../lib/auth";
import type { SessionUser } from "../../lib/api";
import AuthForm from "./AuthForm";
import GoogleButton from "./GoogleButton";

interface AuthScreenProps {
  onBack: () => void;
  onAuthenticated: (user: SessionUser) => void;
  initialError?: string | null;
}

export default function AuthScreen({
  onBack,
  onAuthenticated,
  initialError = null,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>("signin");
  const [banner, setBanner] = useState<string | null>(initialError);

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="flex min-h-full items-center justify-center px-5 py-10">
        <div className="view-fade w-full max-w-[420px] rounded-2xl border border-white/10 bg-[#0f151c]/85 p-7 shadow-[0_24px_80px_-24px_rgba(0,0,0,0.9)] backdrop-blur-md sm:p-8">
          <button
            type="button"
            onClick={onBack}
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

          <h1 className="text-center text-[26px] font-semibold tracking-tight text-white">
            {mode === "signin" ? "Sign in" : "Create account"}
          </h1>

          {banner && (
            <p
              role="alert"
              className="mt-5 rounded-lg border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
            >
              {banner}
            </p>
          )}

          <div className="mx-auto mt-7 w-full max-w-[320px]">
            <GoogleButton />

            <div className="my-6 flex items-center gap-3 text-[11px] font-medium tracking-wider text-slate-500 uppercase">
              <span className="h-px flex-1 bg-white/10" />
              or
              <span className="h-px flex-1 bg-white/10" />
            </div>

            <AuthForm
              key={mode}
              mode={mode}
              onAuthenticated={onAuthenticated}
              onSwitchMode={() => {
                setBanner(null);
                setMode((current) =>
                  current === "signin" ? "signup" : "signin",
                );
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
