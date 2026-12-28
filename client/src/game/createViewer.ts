import type { RefObject } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { Octree } from "three/addons/math/Octree.js";
import {
  loadLobby,
  createBrazierLightPool,
  type LobbyRuntime,
  type BrazierLightPool,
} from "../lib/lobby-runtime";
import type { MapConfig } from "./config/maps";
import {
  DEFAULT_SKIN,
  createCharacterGeometry,
  createSkinMaterial,
} from "./config/characters";
import { createStage } from "./scene/createStage";
import { createLocalPlayer, type Interaction } from "./player/localPlayer";
import { createRemotePlayers } from "./player/remotePlayers";
import { createMultiplayer, type MultiplayerEvents } from "./network/multiplayer";
import { createDebugOverlays } from "./debug/overlays";
import type { ViewerApi } from "./types";

const NETWORK_INTERVAL = 1 / 20;

type TextRef = RefObject<HTMLDivElement | null>;

/** Writes to a HUD element only when the text changes. */
function textWriter(ref: TextRef) {
  let last = "";
  return (text: string) => {
    if (text === last || !ref.current) return;
    ref.current.textContent = text;
    last = text;
  };
}

interface Options
  extends Omit<MultiplayerEvents, "onPlayerState" | "onPlayerLeft"> {
  container: HTMLDivElement;
  tipRef: TextRef;
  noticeRef: TextRef;
  statusRef: TextRef;
  assetsBaseURL: string;
  lobbyId: string;
  map: MapConfig;
  onPlayerLeft: (id: string) => void;
  onProgress: (percent: number) => void;
  onReady: (api: ViewerApi) => void;
  onError: (message: string) => void;
}

/** Builds the game and returns its cleanup function. */
export function createViewer(options: Options) {
  const { container, noticeRef, assetsBaseURL, map } = options;
  let cancelled = false;
  const isCancelled = () => cancelled;

  let lobby: LobbyRuntime | null = null;
  let lights: BrazierLightPool | null = null;
  let debug: ReturnType<typeof createDebugOverlays> | null = null;

  const stage = createStage(container);
  const { scene, camera, renderer, orbit } = stage;
  const setTip = textWriter(options.tipRef);
  const setStatus = textWriter(options.statusRef);

  const geometry = createCharacterGeometry();
  const template = new THREE.Group();
  const remotes = createRemotePlayers(
    scene,
  );

  function showInteraction(nearest: Interaction) {
    if (!nearest || !noticeRef.current) return;
    const { id, action, label } = nearest;
    noticeRef.current.style.display = "block";
    noticeRef.current.textContent =
      `${label}\n\nuid: ${id}\naction: ${action}\n\nDemo hook only. ` +
      `Connect this action to your own UI/server.\nPress E again after choosing another station.`;
    window.dispatchEvent(
      new CustomEvent("lobby:interact", { detail: { id, action, label } }),
    );
  }

  const player = createLocalPlayer({
    scene,
    camera,
    domElement: renderer.domElement,
    geometry,
    material: createSkinMaterial(DEFAULT_SKIN),
    fallSpawnIndex: map.fallSpawnIndex,
    setTip,
    onInteract: showInteraction,
  });

  const multiplayer = createMultiplayer({
    lobbyId: options.lobbyId,
    getInput: player.getInput,
    isCancelled,
    onPlayerId: options.onPlayerId,
    onPlayerName: options.onPlayerName,
    onPlayerState: remotes.upsert,
    onPlayerLeft: (id) => {
      options.onPlayerLeft(id);
      remotes.remove(id);
    },
    onVoice: options.onVoice,
    onAuthRequired: options.onAuthRequired,
    onReplaced: options.onReplaced,
  });

  function overview() {
    player.exit();
    document.exitPointerLock?.();
    orbit.enabled = true;
    camera.position.set(120, 126, 154);
    orbit.target.set(0, 6, 0);
    orbit.update();
    setTip("Drag to orbit · Scroll to zoom · Right-drag to pan");
  }

  function topDown() {
    overview();
    camera.position.set(0, 225, 0.01);
    orbit.target.set(0, 0, 0);
    orbit.update();
  }

  function startWalk() {
    orbit.enabled = false;
    player.enter();
    multiplayer.connect();
    renderer.domElement.requestPointerLock?.();
  }

  function startLoop(runtime: LobbyRuntime) {
    let previous = performance.now();
    let accumulator = 0;
    let frame = 0;
    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min((now - previous) / 1000, 0.05);
      previous = now;
      if (player.walking) {
        player.update(dt);
        accumulator += dt;
        if (accumulator >= NETWORK_INTERVAL) {
          accumulator %= NETWORK_INTERVAL;
          multiplayer.send();
        }
      } else orbit.update();

      remotes.update(1 - Math.exp(-12 * dt), dt);
      lights?.update(dt, camera.position);
      renderer.render(scene, camera);
      if (++frame % 20 === 0) {
        setStatus(
          `${runtime.spawns.length} spawn anchors · ${runtime.interactions.length} interactions\n` +
          `${renderer.info.render.calls} current-view render calls\n` +
          `${renderer.info.render.triangles.toLocaleString()} triangles this frame`,
        );
      }
    });
  }

  async function load() {
    try {
      const runtime = await loadLobby(scene, {
        baseURL: assetsBaseURL,
        onProgress: (e) => {
          if (e.total) {
            options.onProgress(Math.round((e.loaded / e.total) * 100));
          }
        },
      });
      if (cancelled) {
        runtime.dispose();
        return;
      }
      lobby = runtime;
      runtime.root.scale.setScalar(map.scale);
      runtime.colliderRoot?.scale.setScalar(map.scale);
      runtime.root.updateWorldMatrix(true, true);
      runtime.colliderRoot?.updateWorldMatrix(true, true);
      player.setWorld(
        runtime,
        new Octree().fromGraphNode(runtime.colliderRoot!),
      );
      lights = createBrazierLightPool(scene, runtime, map.brazierLights);
      debug = createDebugOverlays({
        scene,
        runtime,
        waypointsURL: new URL(
          map.waypointsFile,
          new URL(assetsBaseURL, location.href),
        ).href,
        isCancelled,
      });
      overview();
      startWalk();
      startLoop(runtime);

      options.onReady({
        overview,
        startWalk,
        topDown,
        setCrowdVisible: (v) => debug?.setCrowdVisible(v),
        setRoutesVisible: (v) => debug?.setRoutesVisible(v),
        setCollisionVisible: (v) => debug?.setCollisionVisible(v),
        getSpatialAudioState: () => ({
          listener: player.getListener(),
          players: remotes.audioPositions(),
        }),
      });
    } catch (err) {
      if (!cancelled) options.onError((err as Error).message);
    }
  }

  load();

  return function dispose() {
    cancelled = true;
    stage.stop();
    player.dispose();
    lights?.dispose();
    lobby?.dispose();
    debug?.dispose();
    stage.dispose();
    multiplayer.close();
  };
}
