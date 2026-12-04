interface LandingProps {
  onSignIn: () => void;
}

export default function Landing({ onSignIn }: LandingProps) {
  return (
    <div className="view-fade flex h-full w-full items-center justify-center">
      <div className="flex w-full max-w-xs flex-col gap-3 px-6">
        <button
          type="button"
          onClick={onSignIn}
          className="rounded-lg bg-[#e9b866] px-4 py-3 text-sm font-semibold text-[#191207] transition hover:bg-[#f3c77e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc574]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 active:translate-y-px"
        >
          Sign in / Sign up
        </button>
      </div>
    </div>
  );
}
