import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const markerPosition = new THREE.Vector3();

export interface LobbySpawn {
  id: string;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  object: THREE.Object3D;
}

export interface NearbyInteraction {
  id: string;
  action: string;
  label: string;
  distance: number;
  object: THREE.Object3D;
}

export interface ColliderTriangle {
  id: string | undefined;
  vertices: Float32Array;
  indices: Uint32Array;
  metadata: Record<string, unknown>;
}

export interface LobbyRuntime {
  root: THREE.Object3D;
  colliderRoot: THREE.Object3D | null;
  byId: Map<string, THREE.Object3D>;
  spawns: THREE.Object3D[];
  interactions: THREE.Object3D[];
  npcAnchors: THREE.Object3D[];
  fx: THREE.Object3D[];
  runtimeMeshes: THREE.Mesh[];
  getSpawn(index?: number): LobbySpawn;
  getNearbyInteraction(feet: THREE.Vector3): NearbyInteraction | null;
  getColliderTriangles(): ColliderTriangle[];
  dispose(): void;
}

export interface LoadLobbyOptions {
  baseURL?: string;
  renderFile?: string;
  colliderFile?: string;
  withColliders?: boolean;
  onProgress?: (event: ProgressEvent) => void;
}

export async function loadLobby(
  scene: THREE.Scene,
  {
    baseURL = "/assets/",
    renderFile = "hearth_hall.glb",
    colliderFile = "hearth_hall.colliders.glb",
    withColliders = true,
    onProgress,
  }: LoadLobbyOptions = {},
): Promise<LobbyRuntime> {
  if (!scene?.isScene) throw new TypeError("loadLobby requires a THREE.Scene.");

  const base = new URL(
    baseURL,
    globalThis.location?.href ?? "http://localhost/",
  );
  const loader = new GLTFLoader();

  let renderGLTF: Awaited<ReturnType<GLTFLoader["loadAsync"]>> | undefined;
  let collisionGLTF: Awaited<ReturnType<GLTFLoader["loadAsync"]>> | undefined;
  try {
    renderGLTF = await loader.loadAsync(
      new URL(renderFile, base).href,
      onProgress,
    );
    if (withColliders) {
      collisionGLTF = await loader.loadAsync(new URL(colliderFile, base).href);
    }
  } catch (cause) {
    if (renderGLTF) disposeObjectTree(renderGLTF.scene);
    throw new Error(
      `Could not load the lobby from ${base.href}. Serve the folder over HTTP.`,
      { cause },
    );
  }

  const root = renderGLTF.scene;
  root.name = "ASHEN_VOW_RUNTIME";

  const byId = new Map<string, THREE.Object3D>();
  const spawns: THREE.Object3D[] = [];
  const interactions: THREE.Object3D[] = [];
  const npcAnchors: THREE.Object3D[] = [];
  const fx: THREE.Object3D[] = [];
  const runtimeMeshes: THREE.Mesh[] = [];

  root.traverse((object) => {
    const d = object.userData;

    if (d.uid) byId.set(d.uid, object);
    if (d.kind === "spawn") spawns.push(object);
    if (d.kind === "interaction") interactions.push(object);
    if (d.kind === "npc") npcAnchors.push(object);
    if (d.kind === "fx") fx.push(object);
    if ((object as THREE.Mesh).isMesh) {
      const mesh = object as THREE.Mesh;
      runtimeMeshes.push(mesh);
      // mesh.castShadow = d.cast_shadow !== false;
      mesh.castShadow = false;
      mesh.receiveShadow = d.receive_shadow !== false;
      mesh.frustumCulled = true;
    }
  });
  spawns.sort((a, b) => a.userData.index - b.userData.index);

  scene.add(root);

  const colliderRoot = collisionGLTF?.scene ?? null;
  if (colliderRoot) {
    colliderRoot.name = "ASHEN_VOW_COLLISION";
    scene.add(colliderRoot);
    colliderRoot.updateWorldMatrix(true, true);
    colliderRoot.visible = false;
  }
  root.updateWorldMatrix(true, true);

  return {
    root,
    colliderRoot,
    byId,
    spawns,
    interactions,
    npcAnchors,
    fx,
    runtimeMeshes,
    getSpawn(index = 0) {
      if (!spawns.length)
        throw new Error("This asset contains no spawn markers.");
      if (!Number.isInteger(index))
        throw new TypeError("Spawn index must be an integer.");
      const object =
        spawns[((index % spawns.length) + spawns.length) % spawns.length];
      return {
        id: object.userData.uid as string,
        position: object.getWorldPosition(new THREE.Vector3()),
        quaternion: object.getWorldQuaternion(new THREE.Quaternion()),
        object,
      };
    },
    getNearbyInteraction(feetPosition) {
      let best: NearbyInteraction | null = null;
      let bestDistance = Infinity;
      for (const object of interactions) {
        const d = object.userData;
        object.getWorldPosition(markerPosition);
        if (
          Math.abs(feetPosition.y - markerPosition.y) >
          (d.height_tolerance ?? 1.4)
        )
          continue;
        const distance = Math.hypot(
          feetPosition.x - markerPosition.x,
          feetPosition.z - markerPosition.z,
        );
        if (distance <= (d.radius ?? 2) && distance < bestDistance) {
          bestDistance = distance;
          best = {
            id: d.uid,
            action: d.action,
            label: d.label,
            distance,
            object,
          };
        }
      }
      return best;
    },
    getColliderTriangles() {
      const result: ColliderTriangle[] = [];
      const p = new THREE.Vector3();
      colliderRoot?.updateWorldMatrix(true, true);
      colliderRoot?.traverse((object) => {
        if (!(object as THREE.Mesh).isMesh) return;
        const mesh = object as THREE.Mesh;
        const positions = mesh.geometry.getAttribute("position");
        const vertices = new Float32Array(positions.count * 3);
        for (let i = 0; i < positions.count; i++) {
          p.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
          p.toArray(vertices, i * 3);
        }
        const index = mesh.geometry.getIndex();
        const indices = index
          ? Uint32Array.from(index.array)
          : Uint32Array.from({ length: positions.count }, (_, i) => i);
        result.push({
          id: mesh.userData.uid,
          vertices,
          indices,
          metadata: { ...mesh.userData },
        });
      });
      return result;
    },
    dispose() {
      root.removeFromParent();
      colliderRoot?.removeFromParent();
      disposeObjectTree(root);
      if (colliderRoot) disposeObjectTree(colliderRoot);
    },
  };
}

export interface BrazierLightPool {
  update(deltaSeconds: number, viewerPosition: THREE.Vector3): void;
  dispose(): void;
}

export function createBrazierLightPool(
  scene: THREE.Scene,
  lobby: LobbyRuntime,
  maxLights = 6,
): BrazierLightPool {
  const anchors = lobby.fx.filter((o) => o.userData.effect === "warm_brazier");
  const lights = Array.from({ length: maxLights }, () => {
    const light = new THREE.PointLight(0xffc574, 0, 12, 2);
    light.castShadow = false;
    scene.add(light);
    return light;
  });
  const ranked = anchors.map((object) => ({
    object,
    position: new THREE.Vector3(),
    distance: 0,
  }));
  let accumulated = 1;

  return {
    update(deltaSeconds, viewerPosition) {
      accumulated += deltaSeconds;
      if (accumulated < 0.25) return;
      accumulated = 0;
      for (const item of ranked) {
        item.object.getWorldPosition(item.position);
        item.distance = item.position.distanceToSquared(viewerPosition);
      }
      ranked.sort((a, b) => a.distance - b.distance);
      for (let i = 0; i < lights.length; i++) {
        const item = ranked[i];
        const light = lights[i];
        if (!item || item.distance > 40 * 40) {
          light.intensity = 0;
          continue;
        }
        light.position.copy(item.position);
        light.color.set(item.object.userData.colour ?? "#ffc574");
        light.intensity = item.object.userData.intensity ?? 32;
        light.distance = item.object.userData.range ?? 9;
      }
    },
    dispose() {
      lights.forEach((light) => {
        light.removeFromParent();
        light.dispose();
      });
    },
  };
}

function disposeObjectTree(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    if (mesh.material) {
      for (const material of Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material]) {
        materials.add(material);
        for (const value of Object.values(material)) {
          const maybeTex = value as THREE.Texture | undefined;
          if (maybeTex?.isTexture) textures.add(maybeTex);
        }
      }
    }
  });
  geometries.forEach((g) => g.dispose());
  materials.forEach((m) => m.dispose());
  const images = new Set<HTMLImageElement | ImageBitmap>();
  textures.forEach((t) => {
    if (t.image) images.add(t.image as HTMLImageElement | ImageBitmap);
    t.dispose();
  });
  images.forEach((image) => (image as any).close?.());
}
