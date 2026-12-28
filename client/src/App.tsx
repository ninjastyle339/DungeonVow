import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import Landing from "./components/Landing";
import AuthScreen from "./components/auth/AuthScreen";
import UsernamePrompt from "./components/auth/UsernamePrompt";
import Friends from "./components/Friends";
import LobbyPicker from "./components/LobbyPicker";
import {
  ApiError,
  deleteAccount,
  getFriends,
  getMe,
  signOut,
  type FriendsPayload,
  type SessionUser,
} from "./lib/api";
import { useFriendEvents } from "./lib/friends-events";
import { useParty } from "./lib/user-party";
import PartyPanel from "./components/PartyPanel";
// The game (three.js, mediasoup) loads only after sign-in.
const Lobby = lazy(() => import("./components/Lobby"));

type AnonymousView = "landing" | "auth";

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  email_exists:
    "An account with that email already exists. Sign in with your password instead.",
  google_unverified: "Google has not verified that email address.",
  google_unconfigured: "Google sign-in is not configured on this server.",
  google_state: "That sign-in attempt expired. Please try again.",
  google_failed: "Google sign-in failed. Please try again.",
};

/** removes ?authError from the URL. */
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
  
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [view, setView] = useState<AnonymousView>(
    initialAuthError ? "auth" : "landing",
  );
  const [notice, setNotice] = useState<string | null>(initialAuthError);
  const [signingOut, setSigningOut] = useState(false);
  const [friends, setFriends] = useState<FriendsPayload | null>(null);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [partyOpen, setPartyOpen] = useState(false);
  const [lobby, setLobby] = useState<{ id: string; name: string } | null>(
    null,
  );
  // Shown on the lobby picker after being sent back from the game.
  const [lobbyNotice, setLobbyNotice] = useState<string | null>(null);

  const joinLobby = useCallback((next: { id: string; name: string }) => {
    setLobbyNotice(null);
    setLobby(next);
  }, []);
  const openParty = useCallback(() => {
    if(document.pointerLockElement) document.exitPointerLock();
    setPartyOpen(true);
  }, []);
  const closeParty = useCallback(() => setPartyOpen(false), []);
  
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
      
    } finally {
      setSigningOut(false);
      setUser(null);
      setView("landing");
      setNotice(null);
      setFriends(null);
      setFriendsOpen(false);
      setPartyOpen(false);
      setLobby(null);
      setLobbyNotice(null);
    }
  }, []);

  const handleDeleteAccount = useCallback(async () => {
    if (!window.confirm("Delete your account? This can't be undone.")) return;
    try {
      await deleteAccount();
      await handleSignOut();
    } catch (error) {
      setLobbyNotice(
        error instanceof Error ? error.message : "Could not delete your account.",
      );
    }
  }, [handleSignOut]);

  /** friends state. SSE events and every mutation call this. */
  const refreshFriends = useCallback(async () => {
    try {
      setFriends(await getFriends());
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await handleSignOut();
        return;
      }
      
    }
  }, [handleSignOut]);

  // Load the badge as soon as a playable account is available. Sign-out
  // clears both pieces of friends state itself.
  useEffect(() => {
    if (!user || user.needsUsername) return;
    
    void refreshFriends();
  }, [user, refreshFriends]);

  //  the server pushes a hint, we refetch the list.
  const playable = Boolean(user && !user.needsUsername);
  const {data: partyData, refresh: refreshParty} = useParty(playable);
  useFriendEvents(playable, () => {
    void refreshFriends();
  }, () => void refreshParty());

  const openFriends = useCallback(() => {
    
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
        {lobby ? (
          <Suspense fallback={null}>
            <Lobby
              //  new lobby id remounts the game, clean disconnect, new ticket.
              key={lobby.id}
              user={user}
              onSignOut={handleSignOut}
              signingOut={signingOut}
              pendingFriendRequests={friends?.incoming.length ?? 0}
              onOpenFriends={openFriends}
              lobbyId={lobby.id}
              lobbyName={lobby.name}
              onChangeLobby={() => setLobby(null)}
              onReplaced={() => {
                setLobby(null);
                setLobbyNotice(
                  "You were disconnected because your account joined the game from another tab or device.",
                );
              }}
              onOpenParty={openParty}
              pendingPartyInvites={partyData?.invites.length ?? 0}
            />
          </Suspense>
        ) : (
          <LobbyPicker
            user={user}
            onJoin={joinLobby}
            notice={lobbyNotice}
            onDeleteAccount={handleDeleteAccount}
            onSignOut={handleSignOut}
            signingOut={signingOut}
            pendingFriendRequests={friends?.incoming.length ?? 0}
            onOpenFriends={openFriends}
          />
        )}
        {friendsOpen && (
          <Friends
            friends={friends}
            onRefresh={refreshFriends}
            onClose={closeFriends}
            currentLobbyId={lobby?.id ?? null}
            onJoinLobby={(next) => {
              closeFriends();
              joinLobby(next);
            }}
          />
        )}
        {partyOpen && (
          <PartyPanel
            data={partyData}
            userId={user.id}
            onRefresh={refreshParty}
            onClose={closeParty}
          />
        )

        }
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
