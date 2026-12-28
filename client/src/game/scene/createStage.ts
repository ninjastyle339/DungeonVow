import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

function addLights(scene: THREE.Scene) {
  scene.add(new THREE.HemisphereLight(0xaebbc7, 0x3c3628, 1.2));

  const sun = new THREE.DirectionalLight(0xffe2ab, 3.0);
  sun.position.set(-45, 100, 58);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -78;
  sun.shadow.camera.right = 78;
  sun.shadow.camera.top = 78;
  sun.shadow.camera.bottom = -78;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 240;
  sun.shadow.normalBias = 0.045;
  sun.shadow.bias = -0.00015;
  scene.add(sun);
}

/** Studio environment for metal reflections. */
function createEnvironment(renderer: THREE.WebGLRenderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x414a51);
  const geometry = new THREE.PlaneGeometry(6, 6);
  const materials: THREE.Material[] = [];
  (
    [
      [[-6, 6, 3], 0xd4c19b, 1.5],
      [[5, 4, -6], 0x778faa, 1.2],
      [[0, 9, 0], 0xa8a79b, 2],
    ] as const
  ).forEach(([pos, colour, scale]) => {
    const material = new THREE.MeshBasicMaterial({ color: colour });
    materials.push(material);
    const panel = new THREE.Mesh(geometry, material);
    panel.position.fromArray(pos);
    panel.scale.setScalar(scale);
    panel.lookAt(0, 0, 0);
    envScene.add(panel);
  });
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = pmrem.fromScene(envScene, 0.08);
  pmrem.dispose();
  geometry.dispose();
  materials.forEach((m) => m.dispose());
  return environment.texture;
}

export function createStage(container: HTMLDivElement) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x151b20);
  scene.fog = new THREE.Fog(0x151b20, 300, 600);

  const camera = new THREE.PerspectiveCamera(
    55,
    container.clientWidth / container.clientHeight,
    0.1,
    600,
  );

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.enableDamping = true;
  orbit.maxDistance = 265;
  orbit.minDistance = 3;
  orbit.maxPolarAngle = Math.PI * 0.49;

  addLights(scene);
  const environment = createEnvironment(renderer);
  scene.environment = environment;

  const onResize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener("resize", onResize);
  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(container);

  return {
    scene,
    camera,
    renderer,
    orbit,
    /** Stops the loop and listeners. Call before disposing scene content. */
    stop() {
      resizeObserver.disconnect();
      window.removeEventListener("resize", onResize);
      renderer.setAnimationLoop(null);
      orbit.dispose();
    },
    dispose() {
      environment.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
