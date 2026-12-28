import * as THREE from "three";

export interface Skin {
  color: number;
  roughness: number;
}

export const DEFAULT_SKIN: Skin = { color: 0x4b91d1, roughness: 0.8 };
export const CROWD_SKIN: Skin = { color: 0x86795b, roughness: 0.85 };

// Looks only. The collision capsule lives in player/localPlayer.ts.
export const createCharacterGeometry = () =>
  new THREE.CapsuleGeometry(0.35, 1.1, 3, 6);

export const createSkinMaterial = (skin: Skin) =>
  new THREE.MeshStandardMaterial({ color: skin.color, roughness: skin.roughness });
export const DEFAULT_SKIN_URL = "/SkeletonLowAni.glb";