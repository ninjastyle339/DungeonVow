import * as THREE from "three";
import type { LobbyRuntime } from "../../lib/lobby-runtime";
import {
  CROWD_SKIN,
  createCharacterGeometry,
  createSkinMaterial,
} from "../config/characters";

interface Options {
  scene: THREE.Scene;
  runtime: LobbyRuntime;
  waypointsURL: string;
  isCancelled: () => boolean;
}

/** Instanced capsules over every spawn. */
function createCrowd(runtime: LobbyRuntime) {
  const mesh = new THREE.InstancedMesh(
    createCharacterGeometry(),
    createSkinMaterial(CROWD_SKIN),
    runtime.spawns.length,
  );
  const m4 = new THREE.Matrix4();
  const p = new THREE.Vector3();
  runtime.spawns.forEach((o, i) => {
    o.getWorldPosition(p);
    p.y += 0.9;
    m4.makeTranslation(p.x, p.y, p.z);
    mesh.setMatrixAt(i, m4);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.visible = false;
  return mesh;
}

/** Waypoint graph and interaction rings. */
function createRoutes({ runtime, waypointsURL, isCancelled }: Options) {
  const group = new THREE.Group();
  group.name = "DEV__ROUTES_AND_MARKERS";
  group.visible = false;

  fetch(waypointsURL)
    .then((r) =>
      r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)),
    )
    .then((graph: { edges: [string, string][] }) => {
      if (isCancelled()) return;
      const points: THREE.Vector3[] = [];
      for (const [a, b] of graph.edges) {
        const oa = runtime.byId.get(a);
        const ob = runtime.byId.get(b);
        if (!oa || !ob) continue;
        const pa = oa.getWorldPosition(new THREE.Vector3());
        const pb = ob.getWorldPosition(new THREE.Vector3());
        pa.y += 0.18;
        pb.y += 0.18;
        points.push(pa, pb);
      }
      group.add(
        new THREE.LineSegments(
          new THREE.BufferGeometry().setFromPoints(points),
          new THREE.LineBasicMaterial({ color: 0xe1bf64, depthTest: false }),
        ),
      );
    })
    .catch((err) => console.warn(err));

  const ringGeometry = new THREE.TorusGeometry(1, 0.04, 5, 32);
  const ringMaterial = new THREE.MeshBasicMaterial({
    color: 0x85c8bd,
    depthTest: false,
  });
  for (const object of runtime.interactions) {
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    object.getWorldPosition(ring.position);
    ring.position.y += 0.16;
    ring.rotation.x = -Math.PI / 2;
    ring.scale.setScalar(object.userData.radius ?? 1);
    group.add(ring);
  }
  return group;
}

export function createDebugOverlays(options: Options) {
  const { scene, runtime } = options;
  const crowd = createCrowd(runtime);
  scene.add(crowd);
  const routes = createRoutes(options);
  scene.add(routes);

  return {
    setCrowdVisible(v: boolean) {
      crowd.visible = v;
    },
    setRoutesVisible(v: boolean) {
      routes.visible = v;
    },
    setCollisionVisible(v: boolean) {
      const collider = runtime.colliderRoot;
      if (!collider) return;
      collider.visible = v;
      collider.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        (mesh.material as THREE.MeshStandardMaterial).wireframe = true;
        (mesh.material as THREE.Material).depthTest = false;
        mesh.renderOrder = 5;
      });
    },
    dispose() {
      crowd.geometry.dispose();
      (crowd.material as THREE.Material).dispose();
      crowd.removeFromParent();
      routes.traverse((o) => {
        const mesh = o as THREE.Mesh;
        mesh.geometry?.dispose?.();
        if (mesh.material) {
          const m = mesh.material as THREE.Material | THREE.Material[];
          (Array.isArray(m) ? m : [m]).forEach((mm) => mm.dispose());
        }
      });
      routes.removeFromParent();
    },
  };
}
