import { useEffect, useRef } from "react";

export type FriendsChangeReason =
  | "request"
  | "accepted"
  | "removed"
  | "presence";

const FALLBACK_REASON: FriendsChangeReason = "request";

function readReason(data: string): FriendsChangeReason {
  try {
    const parsed = JSON.parse(data) as { reason?: unknown };
    if (
      parsed.reason === "accepted" ||
      parsed.reason === "removed" ||
      parsed.reason === "request" ||
      parsed.reason === "presence"
    ) {
      return parsed.reason;
    }
  } catch {
    // Treat a malformed payload as a generic change.
  }
  return FALLBACK_REASON;
}

/**
 * Subscribes to /api/friends/events while `enabled`. Each event is only a
 * hint, so the caller refetches the canonical friends list.
 *
 * EventSource reconnects on its own. The server ends each stream after a few
 * minutes, which forces the session to be re-checked; after sign-out that
 * reconnect gets a 204 and the browser stops retrying.
 */
export function useFriendEvents(
  enabled: boolean,
  onChange: (reason: FriendsChangeReason) => void,
  onPartyChange: () => void
): void {
  const handlerRef = useRef(onChange);
  const partyRef = useRef(onPartyChange);
  useEffect(() => {
    handlerRef.current = onChange;
    partyRef.current = onPartyChange;
  }, [onChange, onPartyChange]);

  useEffect(() => {
    if (!enabled) return;

    const source = new EventSource("/api/friends/events");
    const handleChange = (event: MessageEvent<string>) => {
      handlerRef.current(readReason(event.data));
    };
    const handleParty = () => partyRef.current();
    source.addEventListener("friends-changed", handleChange);
    source.addEventListener("party-changed", handleParty);
    //refetch on every reconnect, in case event was missed
    source.addEventListener("open", handleParty);

    return () => {
      source.removeEventListener("friends-changed", handleChange);
      source.close();
    };
  }, [enabled]);
}
