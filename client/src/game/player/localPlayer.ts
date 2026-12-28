import * as THREE from "three";
import { Capsule } from "three/addons/math/Capsule.js";
import type { Octree } from "three/addons/math/Octree.js";
import type { LobbyRuntime } from "../../lib/lobby-runtime";
import { GLTFLoader } from "three/examples/jsm/Addons.js";

const PLAYER_SCALE = 1;
const CAMERA_DISTANCE = 5;
const CAMERA_HEIGHT = 2.5;
const CAMERA_LOOK_HEIGHT = 1.2;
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
  let yaw = 0;
  let pitch = 0;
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
  scene.add(avatar);

  let mixer: THREE.AnimationMixer | null = null;
  let walk: THREE.AnimationAction | null = null;
  let walkWeight = 0;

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

    mixer = new THREE.AnimationMixer(model);
    const clip = THREE.AnimationClip.findByName(gltf.animations, "Happy") ?? gltf.animations[0];
    walk = mixer.clipAction(clip);
    walk.setEffectiveWeight(0).play();
  });


  const feet = new THREE.Vector3();
  const move = new THREE.Vector3();
  const step = new THREE.Vector3();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const viewEuler = new THREE.Euler(0, 0, 0, "YXZ");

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
    pitch = 0;
  }

  function simulate(dt: number, octree: Octree, paused: boolean) {
    for (let i = 0; i < 5; i++) {
      const h = dt / 5;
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
      const speed = keys.has("ShiftLeft") ? 20 : 10;
      const response = 1 - Math.exp(-12 * h);
      velocity.x += (move.x * speed - velocity.x) * response;
      velocity.z += (move.z * speed - velocity.z) * response;
      velocity.y -= 22 * h;
      step.copy(velocity).multiplyScalar(h);
      capsule.translate(step);
      const hit = octree.capsuleIntersect(capsule);
      onFloor = false;
      if (hit) {
        onFloor = hit.normal.y > 0.5;
        const along = velocity.dot(hit.normal);
        if (along < 0) velocity.addScaledVector(hit.normal, -along);
        capsule.translate(hit.normal.multiplyScalar(hit.depth));
      }
    }
  }

  function followCamera() {
    const eye = capsule.start.clone();
    eye.y += EYE_HEIGHT;
    const offset = new THREE.Vector3(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    );
    camera.position.copy(eye);
    camera.position.addScaledVector(offset, -CAMERA_DISTANCE);
    camera.position.y += CAMERA_HEIGHT;
    const lookTarget = eye.clone();
    lookTarget.y += CAMERA_LOOK_HEIGHT;
    camera.lookAt(lookTarget);
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;
    keys.add(e.code);
    if (walking && ["Space", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
      e.preventDefault();
    }
    if (e.code === "Space" && walking && onFloor && !e.repeat) velocity.y = 7;
    if (e.code === "KeyE" && walking && !e.repeat) onInteract(nearest);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
  const clearKeys = () => keys.clear();
  const onMouseMove = (e: MouseEvent) => {
    if (!walking || !isLocked()) return;
    yaw -= e.movementX * 0.002;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.002, -1.48, 1.48);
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
    },
    update(dt: number) {
      if (!world) return;
      const paused = !isLocked();
      simulate(dt, world.octree, paused);
      if (capsule.start.y < -12) place(fallSpawnIndex);
      // capsule.getCenter(mesh.position);
      // mesh.rotation.y = yaw;
      // mesh.position.y += 0.1;
      avatar.position.copy(capsule.start);
      avatar.position.y -= capsule.radius; // model origin is at its feet
      avatar.rotation.y = yaw;

      const speed = Math.hypot(velocity.x, velocity.z);
      const target = speed > 0.5 && onFloor ? 1 : 0;
      walkWeight = THREE.MathUtils.damp(walkWeight, target, 10, dt);
      walk?.setEffectiveWeight(walkWeight).setEffectiveTimeScale(speed * 0.07);
      mixer?.update(dt);
      followCamera();
      feet.copy(capsule.start);
      feet.y -= capsule.radius;
      nearest = world.lobby.getNearbyInteraction(feet);
      setTip(
        paused
          ? "Click the scene to look around · WASD move · Shift run · Space jump · E interact · Esc release"
          : nearest
            ? `[E] ${nearest.label} — ${nearest.action}`
            : "WASD move · Shift run · Space jump · E interact · Esc release",
      );
    },
    /** What gets sent to the server. */
    getInput() {
      const { x, y, z } = capsule.start;
      return { x, y, z, ry: yaw };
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
