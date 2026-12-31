import * as THREE from "three";
import type { PlayerState } from "../types";
import { createSkin } from "./skins";
import { createGait } from "./gait";
import { DEFAULT_SKIN_URL } from "../config/characters";

/** Evens out the 20 Hz position updates when estimating speed. */
const SPEED_SMOOTHING = 10;

interface RemotePlayer {
  model: THREE.Object3D;
  target: THREE.Vector3;
  targetYaw: number;
  speed: number;
  gait?: ReturnType<typeof createGait>;
}

export function createRemotePlayers(scene: THREE.Scene) {
  const players = new Map<string, RemotePlayer>();

  return {
    upsert(state: PlayerState) {
      let player = players.get(state.id);
      if (!player) {
        const model = new THREE.Group();
        model.position.set(state.x, state.y, state.z); // feet, so no +0.9
        model.rotation.y = state.ry;
        scene.add(model);
        player = { model, target: new THREE.Vector3(), targetYaw: state.ry, speed: 0 };
        const created = player;
        createSkin(DEFAULT_SKIN_URL).then(({ model: skin, clips }) => {
          created.model.add(skin);
          // The fallback skin has no clips.
          if (clips.length) created.gait = createGait(skin, clips);
        });
        players.set(state.id, player);
      }
      player.target.set(state.x, state.y, state.z);
      player.targetYaw = state.ry;
    },
    remove(id: string) {
      const player = players.get(id);
      if (!player) return;
      scene.remove(player.model);
      players.delete(id);
    },
    /** Smooths each player toward the latest snapshot. */
    update(alpha: number, dt: number) {
      for (const player of players.values()) {
        const { model, target, targetYaw } = player;
        const { x, z } = model.position;
        model.position.lerp(target, alpha);
        if (dt > 0) {
          const speed = Math.hypot(model.position.x - x, model.position.z - z) / dt;
          player.speed = THREE.MathUtils.damp(player.speed, speed, SPEED_SMOOTHING, dt);
        }
        player.gait?.update(dt, player.speed, true);

        const diff = targetYaw - model.rotation.y;
        model.rotation.y += Math.atan2(Math.sin(diff), Math.cos(diff)) * alpha;
      }
    },
    audioPositions() {
      return Array.from(players, ([id, { model }]) => ({
        id,
        position: { x: model.position.x, y: model.position.y + 1.5, z: model.position.z },
      }));
    },
  };
}