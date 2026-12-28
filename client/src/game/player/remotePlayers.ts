import * as THREE from "three";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { PlayerState } from "../types";
import { createSkin } from "./skins";
import { DEFAULT_SKIN_URL } from "../config/characters";

interface RemotePlayer {
  model: THREE.Object3D;
  target: THREE.Vector3;
  targetYaw: number;
  mixer?: THREE.AnimationMixer;
  walk?: THREE.AnimationAction[];
  moving?: boolean;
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
        player = { model, target: new THREE.Vector3(), targetYaw: state.ry };
        const created = player;
        createSkin(DEFAULT_SKIN_URL).then(({ model: skin, clips }) => {
          created.model.add(skin);
          console.log(clips.map(c => c.name));
          created.mixer = new THREE.AnimationMixer(skin);
          const WALK = "Happy";
          created.walk = clips.filter((c) => c.name.split(".")[0] === WALK).map((c) => created.mixer!.clipAction(c));
          created.moving = false;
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
        const moving = Math.hypot(target.x - model.position.x, target.z - model.position.z) > 0.05;
        if (player.walk && moving !== player.moving) {
          for (const action of player.walk) {
            if (moving) action.reset().fadeIn(0.2).play();
            else action.fadeOut(0.2);
          }
          player.moving = moving;
        }
        player.mixer?.update(dt);

        model.position.lerp(target, alpha);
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