export interface MapConfig {
  waypointsFile: string;
  scale: number;
  fallSpawnIndex: number;
  brazierLights: number;
}

export const MAPS = {
  ashenVow: {
    waypointsFile: "ashen_vow.waypoints.json",
    scale: 10,
    fallSpawnIndex: 30,
    brazierLights: 6,
  },
} satisfies Record<string, MapConfig>;

export type MapId = keyof typeof MAPS;
