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
export function decodeInput(buffer: Buffer): MovementState | null {
  if (buffer.length !== INPUT_PACKET_SIZE) return null;
  if (buffer.readUInt8(0) !== MessageType.Input) return null;
  const state = {
    x: buffer.readFloatLE(1),
    y: buffer.readFloatLE(5),
    z: buffer.readFloatLE(9),
    ry: buffer.readFloatLE(13),
  };
  if (!Object.values(state).every(Number.isFinite)) return null;
  return state;
}

export function encodeSnapshot(players: PlayerState[]): Buffer {
  if (players.length > 65535) {
    throw new Error("Too many players for snapshot");
  }
  const buffer = Buffer.allocUnsafe(
    SNAPSHOT_HEADER_SIZE + players.length * SNAPSHOT_PLAYER_SIZE,
  );
  buffer.writeUInt8(MessageType.Snapshot, 0);
  buffer.writeUInt16LE(players.length, 1);

  let offset = SNAPSHOT_HEADER_SIZE;

  for (const player of players) {
    const numericId = Number(player.id.slice(1));
    if (
      !Number.isInteger(numericId) ||
      numericId < 0 ||
      numericId > 0xffffffff
    ) {
      throw new Error(`Invalid player ID: ${player.id}`);
    }
    if (![player.x, player.y, player.z, player.ry].every(Number.isFinite)) {
      throw new Error(`Invalid movement state for ${player.id}`);
    }
    buffer.writeUInt32LE(numericId, offset);
    buffer.writeFloatLE(player.x, offset + 4);
    buffer.writeFloatLE(player.y, offset + 8);
    buffer.writeFloatLE(player.z, offset + 12);
    buffer.writeFloatLE(player.ry, offset + 16);
    offset += SNAPSHOT_PLAYER_SIZE;
  }
  return buffer;
}

export function encodeUpdate(id: string, state: MovementState): Buffer {
  const buffer = Buffer.allocUnsafe(UPDATE_PACKET_SIZE);
  const numericId = Number(id.slice(1)); // since id is of form p1,p2,...,pX
  buffer.writeUInt8(MessageType.Update, 0);
  buffer.writeUInt32LE(numericId, 1);

  buffer.writeFloatLE(state.x, 5);
  buffer.writeFloatLE(state.y, 9);
  buffer.writeFloatLE(state.z, 13);
  buffer.writeFloatLE(state.ry, 17);

  return buffer;
}
