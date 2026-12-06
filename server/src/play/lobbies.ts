// Fixed lobbies. Every lobby uses the same map.
export const LOBBIES = [
  { id: "lobby-1", name: "Lobby 1" },
  { id: "lobby-2", name: "Lobby 2" },
  { id: "lobby-3", name: "Lobby 3" },
];

export function isLobbyId(id: unknown): id is string {
  return LOBBIES.some((lobby) => lobby.id === id);
}
