export interface AudioPosition {
  x: number;
  y: number;
  z: number;
}

export interface SpatialAudioState {
  listener: { position: AudioPosition; forward: AudioPosition };
  players: { id: string; position: AudioPosition }[];
}

export interface PlayerState {
  id: string;
  x: number;
  y: number;
  z: number;
  ry: number;
}

export interface ViewerApi {
  overview(): void;
  startWalk(): void;
  topDown(): void;
  setCrowdVisible(v: boolean): void;
  setRoutesVisible(v: boolean): void;
  setCollisionVisible(v: boolean): void;
  getSpatialAudioState(): SpatialAudioState;
}
