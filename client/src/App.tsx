import { useCallback, useEffect, useState } from "react";
import Lobby from "./components/Lobby";
import Landing from "./components/Landing";
import AuthScreen from "./components/auth/AuthScreen";
import UsernamePrompt from "./components/auth/UsernamePrompt";
import Friends from "./components/Friends";
import {
  ApiError,
  getFriends,
  getMe,
  signOut,
  type FriendsPayload,
  type SessionUser,
} from "./lib/api";
import { useFriendEvents } from "./lib/friends-events";

type AnonymousView = "landing" | "auth";

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  email_exists:
    "An account with that email already exists. Sign in with your password instead.",
  google_unverified: "Google has not verified that email address.",
  google_unconfigured: "Google sign-in is not configured on this server.",
  google_state: "That sign-in attempt expired. Please try again.",
  google_failed: "Google sign-in failed. Please try again.",
};

/** Reads and removes ?authError from the URL. Runs once, before first render. */
function takeAuthError(): string | null {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("authError");
  if (!code) return null;

  params.delete("authError");
  const query = params.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}`,
  );

  return AUTH_ERROR_MESSAGES[code] ?? "Sign-in failed. Please try again.";
}

const initialAuthError = takeAuthError();

function App() {
  // undefined = still checking the session, null = signed out.
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [view, setView] = useState<AnonymousView>(
    initialAuthError ? "auth" : "landing",
  );
  const [notice, setNotice] = useState<string | null>(initialAuthError);
  const [signingOut, setSigningOut] = useState(false);
  const [friends, setFriends] = useState<FriendsPayload | null>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);

  // Under React StrictMode this effect runs twice in development; getMe is a
  // cheap, idempotent GET, so both calls are harmless.
  useEffect(() => {
    let active = true;
    getMe()
      .then((next) => {
        if (active) setUser(next);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch {
      // Even if the request fails, drop the local session and return to the
      // landing page; the user can sign in again.
    } finally {
      setSigningOut(false);
      setUser(null);
      setView("landing");
      setNotice(null);
      setFriends(null);
      setFriendsOpen(false);
    }
  }, []);

  /** Canonical friends state. SSE events and every mutation call this. */
  const refreshFriends = useCallback(async () => {
    try {
      setFriends(await getFriends());
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await handleSignOut();
        return;
      }
      // Transient failure: keep the last known lists. The next event or page
      // open will try again.
    }
  }, [handleSignOut]);

  // Load the badge as soon as a playable account is available. Sign-out
  // clears both pieces of friends state itself.
  useEffect(() => {
    if (!user || user.needsUsername) return;
    // Initial server fetch for an external system; the rule assumes local state.
    // oxlint-disable-next-line react/set-state-in-effect
    void refreshFriends();
  }, [user, refreshFriends]);

  // Realtime updates: the server pushes a hint, we refetch the list.
  useFriendEvents(Boolean(user && !user.needsUsername), () => {
    void refreshFriends();
  });

  const openFriends = useCallback(() => {
    // Pointer lock would swallow clicks in the overlay.
    if (document.pointerLockElement) {
      void document.exitPointerLock();
    }
    setFriendsOpen(true);
  }, []);

  const closeFriends = useCallback(() => setFriendsOpen(false), []);

  const goToAuth = useCallback(() => {
    setNotice(null);
    setView("auth");
  }, []);

  const goToLanding = useCallback(() => {
    setNotice(null);
    setView("landing");
  }, []);

  if (user === undefined) {
    return (
      <main className="grid h-screen w-screen place-items-center bg-slate-950 text-sm text-slate-400">
        Signing you in…
      </main>
    );
  }

  if (user?.needsUsername) {
    return (
      <main className="h-screen w-screen bg-slate-950">
        <UsernamePrompt
          user={user}
          onCompleted={setUser}
          onSignOut={handleSignOut}
        />
      </main>
    );
  }

  if (user) {
    return (
      <main className="relative h-screen w-screen bg-slate-950">
        <Lobby
          user={user}
          onSignOut={handleSignOut}
          signingOut={signingOut}
          pendingFriendRequests={friends?.incoming.length ?? 0}
          onOpenFriends={openFriends}
        />
        {friendsOpen && (
          <Friends
            friends={friends}
            onRefresh={refreshFriends}
            onClose={closeFriends}
          />
        )}
      </main>
    );
  }

  return (
    <main className="h-screen w-screen bg-slate-950">
      {view === "landing" ? (
        <Landing onSignIn={goToAuth} />
      ) : (
        <AuthScreen
          onBack={goToLanding}
          onAuthenticated={setUser}
          initialError={notice}
        />
      )}
    </main>
  );
}

export default App;
