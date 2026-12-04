import { useState, type InputHTMLAttributes } from "react";

interface AuthFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "className"> {
  id: string;
  label: string;
  error?: string;
  /** Adds the show/hide control and switches the input to text when revealed. */
  revealable?: boolean;
}

export default function AuthField({
  id,
  label,
  error,
  revealable = false,
  type = "text",
  ...inputProps
}: AuthFieldProps) {
  const [revealed, setRevealed] = useState(false);
  const describedBy = error ? `${id}-error` : undefined;
  const resolvedType = revealable && revealed ? "text" : type;

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-[13px] font-medium tracking-wide text-slate-300"
      >
        {label}
      </label>
      <div className="relative">
        <input
          {...inputProps}
          id={id}
          type={resolvedType}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`w-full rounded-lg border bg-white/[0.03] px-3.5 py-3 text-[15px] text-white outline-none transition placeholder:text-slate-500 disabled:opacity-60 ${
            revealable ? "pr-11" : ""
          } ${
            error
              ? "border-red-400/60 focus:border-red-400 focus:ring-2 focus:ring-red-400/20"
              : "border-white/10 focus:border-[#ffc574]/70 focus:ring-2 focus:ring-[#ffc574]/20"
          }`}
        />
        {revealable && (
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? "Hide password" : "Show password"}
            aria-pressed={revealed}
            className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition hover:text-slate-200 focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none"
          >
            {revealed ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 3l18 18" />
                <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                <path d="M9.9 5.2A10.6 10.6 0 0 1 12 5c5 0 9 4.5 9 7a11.7 11.7 0 0 1-3 4.2" />
                <path d="M6.2 6.3C4.2 7.7 3 9.6 3 12c0 2.5 4 7 9 7a10.5 10.5 0 0 0 4.1-.8" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 12c0-2.5 4-7 9-7s9 4.5 9 7-4 7-9 7-9-4.5-9-7z" />
                <circle cx="12" cy="12" r="2.6" />
              </svg>
            )}
          </button>
        )}
      </div>
      {error && (
        <p
          id={`${id}-error`}
          role="alert"
          className="mt-2 text-xs text-red-300"
        >
          {error}
        </p>
      )}
    </div>
  );
}
