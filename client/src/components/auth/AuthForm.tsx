import { useState, type FormEvent } from "react";
import type { AuthMode, FieldErrors } from "../../lib/auth";
import { validateSignIn, validateSignUp } from "../../lib/auth";
import {
  ApiError,
  signIn,
  signUp,
  type SessionUser,
} from "../../lib/api";
import AuthField from "./AuthField";

interface AuthFormProps {
  mode: AuthMode;
  onSwitchMode: () => void;
  onAuthenticated: (user: SessionUser) => void;
}

function focusField(field: string) {
  const id = field === "confirmPassword" ? "confirm-password" : field;
  document.getElementById(id)?.focus();
}

export default function AuthForm({
  mode,
  onSwitchMode,
  onAuthenticated,
}: AuthFormProps) {
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isSignUp = mode === "signup";

  function clearError(field: string) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = isSignUp
      ? validateSignUp({ username, email, password, confirmPassword })
      : validateSignIn({ identifier, password });

    setErrors(nextErrors);
    setFormError(null);

    const firstInvalid = Object.keys(nextErrors)[0];
    if (firstInvalid) {
      focusField(firstInvalid);
      return;
    }

    setSubmitting(true);
    try {
      const user = isSignUp
        ? await signUp({ username: username.trim(), email, password })
        : await signIn({ identifier, password });
      onAuthenticated(user);
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.fields) {
          setErrors(error.fields as FieldErrors);
          const firstServerField = Object.keys(error.fields)[0];
          if (firstServerField) focusField(firstServerField);
        }
        setFormError(error.fields ? null : error.message);
      } else {
        setFormError("Something went wrong. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-5">
      {formError && (
        <p
          role="alert"
          className="rounded-lg border border-red-400/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
        >
          {formError}
        </p>
      )}

      {isSignUp && (
        <AuthField
          id="username"
          label="Username"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            clearError("username");
          }}
          error={errors.username}
          autoComplete="username"
          placeholder="your_username"
          autoFocus
          disabled={submitting}
        />
      )}

      {isSignUp ? (
        <AuthField
          id="email"
          label="Email"
          type="email"
          inputMode="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            clearError("email");
          }}
          error={errors.email}
          autoComplete="email"
          placeholder="you@example.com"
          disabled={submitting}
        />
      ) : (
        <AuthField
          id="identifier"
          label="Email or username"
          value={identifier}
          onChange={(e) => {
            setIdentifier(e.target.value);
            clearError("identifier");
          }}
          error={errors.identifier}
          autoComplete="username"
          placeholder="you@example.com"
          autoFocus
          disabled={submitting}
        />
      )}

      <AuthField
        id="password"
        label="Password"
        type="password"
        revealable
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
          clearError("password");
          clearError("confirmPassword");
        }}
        error={errors.password}
        autoComplete={isSignUp ? "new-password" : "current-password"}
        placeholder={isSignUp ? "At least 8 characters" : "Your password"}
        disabled={submitting}
      />

      {isSignUp && (
        <AuthField
          id="confirm-password"
          label="Confirm password"
          type="password"
          revealable
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            clearError("confirmPassword");
          }}
          error={errors.confirmPassword}
          autoComplete="new-password"
          placeholder="Repeat your password"
          disabled={submitting}
        />
      )}

      <button
        type="submit"
        disabled={submitting}
        className="mt-2 w-full rounded-lg bg-[#e9b866] px-4 py-3 text-sm font-semibold text-[#191207] transition hover:bg-[#f3c77e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc574]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting
          ? isSignUp
            ? "Creating account…"
            : "Signing in…"
          : isSignUp
            ? "Create account"
            : "Sign in"}
      </button>

      <p className="pt-1 text-center text-sm text-slate-400">
        {isSignUp ? "Already have an account? " : "Don't have an account? "}
        <button
          type="button"
          onClick={onSwitchMode}
          disabled={submitting}
          className="rounded font-medium text-[#ffc574] transition hover:text-[#ffd899] focus-visible:ring-2 focus-visible:ring-[#ffc574]/50 focus-visible:outline-none disabled:opacity-60"
        >
          {isSignUp ? "Sign in" : "Create one"}
        </button>
      </p>
    </form>
  );
}
