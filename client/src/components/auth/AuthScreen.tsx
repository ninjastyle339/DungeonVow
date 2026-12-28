
import { useState } from 'react';
import type { AuthMode } from '../../lib/auth';
import type { SessionUser } from '../../lib/api';
import AuthForm from './AuthForm';
import GoogleButton from './GoogleButton';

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
  const [mode, setMode] = useState<AuthMode>('signin');
  const [banner, setBanner] = useState<string | null>(initialError);

  function switchMode(nextMode: AuthMode) {
    setBanner(null);
    setMode(nextMode);
  }

  return (
    <div className="relative isolate h-full w-full overflow-y-auto bg-[#100b0b]">

      {/* Background artwork */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <img
          src="/images/AuthScreen.png"
          alt=""
          className="ashen-background h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-[#100b0b]/25" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#100b0b]/65 via-transparent to-[#100b0b]/20" />
      </div>

      {/* Authentication content */}
      <div className="relative z-10 flex min-h-full items-center justify-center px-5 py-10">

        {/* Main panel */}
        <div className="ashen-panel view-fade relative w-full max-w-[460px] p-6 sm:p-9">

          {/* Decorative corners */}
          <span className="ashen-corner ashen-corner-tl" />
          <span className="ashen-corner ashen-corner-tr" />
          <span className="ashen-corner ashen-corner-bl" />
          <span className="ashen-corner ashen-corner-br" />

          {/* Back button */}
          <button
            type="button"
            onClick={onBack}
            className="mb-5 flex items-center gap-2 font-retro text-sm text-[#b99a7b] transition hover:text-[#f0c28e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c18a52]"
          >
            <span aria-hidden="true">←</span>
            Back
          </button>

          {/* Game title */}
          <div className="mb-7 text-center">
            <p className="mb-2 font-pixel text-[9px] tracking-[0.2em] text-[#a9784c]">
              THE FALLEN KINGDOM
            </p>

            <h1 className="ashen-title text-3xl sm:text-4xl">
              ASHEN VOW
            </h1>

            <div className="mx-auto mt-4 flex max-w-[260px] items-center gap-3">
              <span className="h-[2px] flex-1 bg-[#8e5935]" />
              <span className="text-lg text-[#d9a15e]">✥</span>
              <span className="h-[2px] flex-1 bg-[#8e5935]" />
            </div>
          </div>
          <p className="mt-5 mb-6 text-center font-retro text-xl text-[#b99a7b]">
  {mode === 'signin'
    ? 'Return to the fallen kingdom.'
    : 'Begin your journey through the ashes.'}
</p>

          {/* Initial authentication error */}
          {banner && (
            <p
              role="alert"
              className="mb-5 border border-red-800 bg-[#351411]/80 px-3 py-3 font-retro text-sm text-red-300"
            >
              {banner}
            </p>
          )}

          <div className="mx-auto w-full max-w-[340px]">

            {/* Google authentication */}
            <div className="ashen-google">
              <GoogleButton />
            </div>

            {/* Divider */}
            <div className="my-6 flex items-center gap-3 font-retro text-sm text-[#a98a6c]">
              <span className="h-px flex-1 bg-[#68452f]" />
              or
              <span className="h-px flex-1 bg-[#68452f]" />
            </div>

            {/* Actual authentication form */}
            <AuthForm
              key={mode}
              mode={mode}
              onAuthenticated={onAuthenticated}
              onSwitchMode={() => {
    setBanner(null);
    setMode((current) =>
      current === 'signin' ? 'signup' : 'signin',
    );
  }}
            />
          </div>

        </div>
      </div>
    </div>
  );
}
