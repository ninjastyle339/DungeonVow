import * as THREE from "three";
import { Capsule } from "three/addons/math/Capsule.js";
import type { Octree } from "three/addons/math/Octree.js";
import type { LobbyRuntime } from "../../lib/lobby-runtime";
import { GLTFLoader } from "three/examples/jsm/Addons.js";
import { createGait } from "./gait";

const PLAYER_SCALE = 1;
const WALK_SPEED = 7;
const SPRINT_SPEED = 13;
const TURN_RATE = 12;
const DODGE_DURATION = 0.35;
const DODGE_COOLDOWN = 0.15;
const DODGE_TURN_RATE = 25;
// With Shift still held, the sprint pose starts coming in this far through a
// step (0 to 1). Animation only: the step stays committed to the end.
const DODGE_SPRINT_BLEND_AT = 0.65;
const DODGE_LEAN_RATE = 20;
// Speed eases from `from` to `to`, dropping sooner with a higher `falloff`.
// Lean is in radians, positive is forward. The step must not average more than
// SPRINT_SPEED, or chaining dodges would beat sprinting. It averages
// to + (from - to) / (falloff + 1), which is exactly 13.
const DODGE_STEP = { from: 19, to: 11, falloff: 3, lean: 0.45 };
const DODGE_BACK_HOP = { from: 14, to: 4, falloff: 1, lean: -0.25 };
const CAMERA_DISTANCE = 6;
const CAMERA_PIVOT_HEIGHT = 1.15 * PLAYER_SCALE; // above capsule.start, so ~1.5 above the feet
const CAMERA_START_PITCH = -0.2;
const CAMERA_MIN_PITCH = -1.2; // looking down
const CAMERA_MAX_PITCH = 0.6; // looking up
const CAMERA_TRAIL_RATE = 16;
const CAMERA_TRAIL_RATE_Y = 10;
const CAMERA_WALL_GAP = 0.3;
const CAMERA_RECOVER_RATE = 6;
const CAMERA_HIDE_AVATAR_DISTANCE = 0.8;
const EYE_HEIGHT = 1.27 * PLAYER_SCALE;

export type Interaction = ReturnType<LobbyRuntime["getNearbyInteraction"]>;

/** Keeps the game from swallowing keys meant for a text field. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

interface Options {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  domElement: HTMLCanvasElement;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  fallSpawnIndex: number;
  setTip: (text: string) => void;
  onInteract: (nearest: Interaction) => void;
}

export function createLocalPlayer({
  scene,
  camera,
  domElement,
  fallSpawnIndex,
  setTip,
  onInteract,
}: Options) {
  let world: { lobby: LobbyRuntime; octree: Octree } | null = null;
  let walking = false;
  let onFloor = false;
  // Camera angles. The character turns separately, toward where it moves.
  let yaw = 0;
  let pitch = 0;
  let facing = 0;
  let dodge = DODGE_STEP;
  let dodgeLeft = -DODGE_COOLDOWN; // seconds; the cooldown runs below zero
  const dodgeDirection = new THREE.Vector3();
  let nearest: Interaction = null;
  const keys = new Set<string>();
  const velocity = new THREE.Vector3();
  const capsule = new Capsule(
    new THREE.Vector3(0, 0.35 * PLAYER_SCALE, 0),
    new THREE.Vector3(0, 1.45 * PLAYER_SCALE, 0),
    0.35 * PLAYER_SCALE,
  );

  // const mesh = new THREE.Mesh(geometry, material);
  // mesh.castShadow = true;
  // mesh.receiveShadow = true;
  // scene.add(mesh);
  const avatar = new THREE.Group();
  avatar.rotation.order = "YXZ"; // lean along the facing direction
  scene.add(avatar);

  let gait: ReturnType<typeof createGait> | null = null;

  new GLTFLoader().load("/SkeletonLowAni.glb", (gltf) => {
    const model = gltf.scene;
    model.scale.setScalar(0.45 * PLAYER_SCALE); // 4 units tall → 1.8, your capsule height
    model.rotation.y = Math.PI; // model faces +Z, your forward is -Z
    model.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    avatar.add(model);
    gait = createGait(model, gltf.animations);
  });


  const feet = new THREE.Vector3();
  const move = new THREE.Vector3();
  const step = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const viewEuler = new THREE.Euler(0, 0, 0, "YXZ");
  const chest = new THREE.Vector3();
  const pivot = new THREE.Vector3(); // trails behind the chest
  const boom = new THREE.Vector3();
  const cameraRay = new THREE.Ray();
  let boomScale = 1; // below 1 while a wall holds the camera in

  const isLocked = () => document.pointerLockElement === domElement;

  function place(index = 0) {
    if (!world) return;
    const spawn = world.lobby.getSpawn(index);
    capsule.start.copy(spawn.position).add(new THREE.Vector3(0, 0.43, 0));
    capsule.end.copy(spawn.position).add(new THREE.Vector3(0, 1.53, 0));
    velocity.set(0, 0, 0);
    onFloor = false;
    viewEuler.setFromQuaternion(spawn.quaternion, "YXZ");
    yaw = viewEuler.y;
    pitch = CAMERA_START_PITCH;
    facing = yaw;
    dodgeLeft = -DODGE_COOLDOWN;
    pivot.copy(capsule.start);
    pivot.y += CAMERA_PIVOT_HEIGHT;
    boomScale = 1;
  }

  /** Sets `move` to the held direction, relative to the camera. */
  function readMove(paused: boolean) {
    forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    move.set(0, 0, 0);
    if (!paused) {
      if (keys.has("KeyW")) move.add(forward);
      if (keys.has("KeyS")) move.sub(forward);
      if (keys.has("KeyD")) move.add(right);
      if (keys.has("KeyA")) move.sub(right);
    }
    move.normalize();
  }

  /** Steps toward the held direction, or hops back if there is none. */
  function startDodge() {
    if (!walking || !isLocked() || !onFloor || dodgeLeft > -DODGE_COOLDOWN) return;
    readMove(false);
    if (move.lengthSq() > 0) {
      dodge = DODGE_STEP;
      dodgeDirection.copy(move);
    } else {
      dodge = DODGE_BACK_HOP;
      dodgeDirection.set(Math.sin(facing), 0, Math.cos(facing));
    }
    dodgeLeft = DODGE_DURATION;
  }

  function simulate(dt: number, octree: Octree, paused: boolean) {
    for (let i = 0; i < 5; i++) {
      const h = dt / 5;
      readMove(paused);
      if (dodgeLeft > 0) {
        const burst = (dodgeLeft / DODGE_DURATION) ** dodge.falloff;
        const speed = THREE.MathUtils.lerp(dodge.to, dodge.from, burst);
        velocity.x = dodgeDirection.x * speed;
        velocity.z = dodgeDirection.z * speed;
      } else {
        const speed = keys.has("ShiftLeft") ? SPRINT_SPEED : WALK_SPEED;
        const response = 1 - Math.exp(-12 * h);
        velocity.x += (move.x * speed - velocity.x) * response;
        velocity.z += (move.z * speed - velocity.z) * response;
      }
      dodgeLeft = Math.max(dodgeLeft - h, -DODGE_COOLDOWN);
      velocity.y -= 22 * h;
      step.copy(velocity).multiplyScalar(h);
      capsule.translate(step);
      const hit = octree.capsuleIntersect(capsule);
      onFloor = false;
      if (hit) {
        onFloor = hit.normal.y > 0.5;
        const along = velocity.dot(hit.normal);
        if (along < 0) velocity.addScaledVector(hit.normal, -along);
        // Slide a dodge along walls. Driving into them every step can tunnel.
        const intoWall = dodgeDirection.dot(hit.normal);
        if (dodgeLeft > 0 && !onFloor && intoWall < 0) {
          dodgeDirection.addScaledVector(hit.normal, -intoWall).setY(0);
        }
        capsule.translate(hit.normal.multiplyScalar(hit.depth));
      }
    }
  }

  function turnTowardMovement(dt: number) {
    const dodging = dodgeLeft > 0;
    if (dodging && dodge === DODGE_BACK_HOP) return;
    const direction = dodging ? dodgeDirection : move;
    if (direction.lengthSq() < 0.01) return;
    const rate = dodging ? DODGE_TURN_RATE : TURN_RATE;
    const diff = Math.atan2(-direction.x, -direction.z) - facing;
    facing += Math.atan2(Math.sin(diff), Math.cos(diff)) * (1 - Math.exp(-rate * dt));
  }

  function followCamera(dt: number, octree: Octree) {
    chest.copy(capsule.start);
    chest.y += CAMERA_PIVOT_HEIGHT;
    pivot.x = THREE.MathUtils.damp(pivot.x, chest.x, CAMERA_TRAIL_RATE, dt);
    pivot.z = THREE.MathUtils.damp(pivot.z, chest.z, CAMERA_TRAIL_RATE, dt);
    pivot.y = THREE.MathUtils.damp(pivot.y, chest.y, CAMERA_TRAIL_RATE_Y, dt);

    camera.quaternion.setFromEuler(viewEuler.set(pitch, yaw, 0));

    // Cast from the chest, not the pivot: the trailing pivot can be in a wall.
    boom
      .set(0, 0, CAMERA_DISTANCE)
      .applyQuaternion(camera.quaternion)
      .add(pivot)
      .sub(chest);
    const length = boom.length();
    cameraRay.origin.copy(chest);
    cameraRay.direction.copy(boom).normalize();
    const hit = octree.rayIntersect(cameraRay);
    const limit = hit ? Math.max(hit.distance - CAMERA_WALL_GAP, 0) / length : 1;
    boomScale = Math.min(
      THREE.MathUtils.damp(boomScale, 1, CAMERA_RECOVER_RATE, dt),
      limit,
    );
    camera.position.copy(chest).addScaledVector(boom, boomScale);
    avatar.visible = length * boomScale > CAMERA_HIDE_AVATAR_DISTANCE;
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    keys.add(e.code);
    if (walking && ["Space", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "Space" && walking && onFloor && dodgeLeft <= 0 && !e.repeat) velocity.y = 7;
    if (e.code === "ShiftLeft" && !e.repeat) startDodge();
    if (e.code === "KeyE" && walking && !e.repeat) onInteract(nearest);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const clearKeys = () => keys.clear();
  const onMouseMove = (e: MouseEvent) => {
    if (!walking || !isLocked()) return;
    yaw -= e.movementX * 0.002;
    pitch = THREE.MathUtils.clamp(
      pitch - e.movementY * 0.002,
      CAMERA_MIN_PITCH,
      CAMERA_MAX_PITCH,
    );
  };
  const onClick = () => {
    if (walking && !isLocked()) domElement.requestPointerLock?.();
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", clearKeys);
  document.addEventListener("pointerlockchange", clearKeys);
  document.addEventListener("mousemove", onMouseMove);
  domElement.addEventListener("click", onClick);

  return {
    get walking() {
      return walking;
    },
    setWorld(lobby: LobbyRuntime, octree: Octree) {
      world = { lobby, octree };
    },
    enter() {
      walking = true;
      place(Math.floor(Math.random() * (world?.lobby.spawns.length ?? 1)));
    },
    exit() {
      walking = false;
      avatar.visible = true;
    },
    update(dt: number) {
      if (!world) return;
      const paused = !isLocked();
      simulate(dt, world.octree, paused);
      turnTowardMovement(dt);
      if (capsule.start.y < -12) place(fallSpawnIndex);
      // capsule.getCenter(mesh.position);
      // mesh.rotation.y = yaw;
      // mesh.position.y += 0.1;
      avatar.position.copy(capsule.start);
      avatar.position.y -= capsule.radius; // model origin is at its feet
      avatar.rotation.y = facing;
      const dodging = dodgeLeft > 0;
      const intoSprint =
        dodging &&
        dodge === DODGE_STEP &&
        dodgeLeft <= DODGE_DURATION * (1 - DODGE_SPRINT_BLEND_AT) &&
        keys.has("ShiftLeft") &&
        move.lengthSq() > 0;
      avatar.rotation.x = THREE.MathUtils.damp(
        avatar.rotation.x,
        dodging && !intoSprint ? -dodge.lean : 0, // the sprint pose has its own lean
        DODGE_LEAN_RATE,
        dt,
      );

      const speed = Math.hypot(velocity.x, velocity.z);
      gait?.update(dt, speed, onFloor, intoSprint ? "into-sprint" : dodging ? "dodge" : null);
      followCamera(dt, world.octree);
      feet.copy(capsule.start);
      feet.y -= capsule.radius;
      nearest = world.lobby.getNearbyInteraction(feet);
      setTip(
        paused
          ? "Click the scene to look around · WASD move · Shift dodge (hold to run) · Space jump · E interact · Esc release"
          : nearest
            ? `[E] ${nearest.label} — ${nearest.action}`
            : "WASD move · Shift dodge (hold to run) · Space jump · E interact · Esc release",
      );
    },
    /** What gets sent to the server. */
    getInput() {
      const { x, y, z } = capsule.start;
      return { x, y: y - capsule.radius, z, ry: facing }; // feet
    },
    getListener() {
      return {
        position: {
          x: capsule.start.x,
          y: capsule.start.y + EYE_HEIGHT,
          z: capsule.start.z,
        },
        forward: {
          x: -Math.sin(yaw) * Math.cos(pitch),
          y: Math.sin(pitch),
          z: -Math.cos(yaw) * Math.cos(pitch),
        },
      };
    },
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
      document.removeEventListener("pointerlockchange", clearKeys);
      document.removeEventListener("mousemove", onMouseMove);
      domElement.removeEventListener("click", onClick);
      scene.remove(avatar);
    },
  };
}
