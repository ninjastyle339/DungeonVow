export const MessageType = {
  Input: 1,
  Update: 2,
} as const;

export const INPUT_PACKET_SIZE = 17;
export const UPDATE_PACKET_SIZE = 21;

export interface MovementState {
  x: number;
  y: number;
  z: number;
  ry: number;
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
