export const MessageType = {
  Input: 1,
  Update: 2,
  Snapshot: 3,
} as const;

export const INPUT_PACKET_SIZE = 17;
export const UPDATE_PACKET_SIZE = 21;

const SNAPSHOT_HEADER_SIZE = 3;
const SNAPSHOT_PLAYER_SIZE = 20;

export interface MovementState {
  x: number;
  y: number;
  z: number;
  ry: number;
}
export interface PlayerState extends MovementState {
  id: string;
}

export function encodeInput(state: MovementState): ArrayBuffer {
  const buffer = new ArrayBuffer(INPUT_PACKET_SIZE);
  const view = new DataView(buffer);
  view.setUint8(0, MessageType.Input);
  view.setFloat32(1, state.x, true);
  view.setFloat32(5, state.y, true);
  view.setFloat32(9, state.z, true);
  view.setFloat32(13, state.ry, true);
  return buffer;
}

export function decodeSnapshot(buffer: ArrayBuffer): PlayerState[] | null {
  if (buffer.byteLength < SNAPSHOT_HEADER_SIZE) return null;
  const view = new DataView(buffer);
  if (view.getUint8(0) !== MessageType.Snapshot) return null;
  const playerCount = view.getUint16(1, true);
  const expectedSize =
    SNAPSHOT_HEADER_SIZE + playerCount * SNAPSHOT_PLAYER_SIZE;

  if (buffer.byteLength !== expectedSize) return null;
  const players: PlayerState[] = [];
  let offset = SNAPSHOT_HEADER_SIZE;
  for (let i = 0; i < playerCount; i++) {
    const player: PlayerState = {
      id: `p${view.getUint32(offset, true)}`,
      x: view.getFloat32(offset + 4, true),
      y: view.getFloat32(offset + 8, true),
      z: view.getFloat32(offset + 12, true),
      ry: view.getFloat32(offset + 16, true),
    };
    if (
      !Number.isFinite(player.x) ||
      !Number.isFinite(player.y) ||
      !Number.isFinite(player.z) ||
      !Number.isFinite(player.ry)
    ) {
      return null;
    }
    players.push(player);
    offset += SNAPSHOT_PLAYER_SIZE;
  }
  return players;
}

export function decodeUpdate(buffer: ArrayBuffer) {
  if (buffer.byteLength !== UPDATE_PACKET_SIZE) return null;
  const view = new DataView(buffer);
  if (view.getUint8(0) !== MessageType.Update) return null;

  const state = {
    id: `p${view.getUint32(1, true)}`,
    x: view.getFloat32(5, true),
    y: view.getFloat32(9, true),
    z: view.getFloat32(13, true),
    ry: view.getFloat32(17, true),
  };
  if (
    !Number.isFinite(state.x) ||
    !Number.isFinite(state.y) ||
    !Number.isFinite(state.z) ||
    !Number.isFinite(state.ry)
  )
    return null;
  return state;
}
