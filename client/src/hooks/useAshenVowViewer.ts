import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Octree } from "three/addons/math/Octree.js";
import { Capsule } from "three/addons/math/Capsule.js";
import { ApiError, getPlayTicket } from "../lib/api";
import {
  loadLobby,
  createBrazierLightPool,
  type LobbyRuntime,
  type BrazierLightPool,
} from "../lib/lobby-runtime";
import { encodeInput, decodeSnapshot } from "../network/binary-protocol";
import { connectWebTransport } from "../network/webtransport";
import { connectVoiceTransport } from "../audio/voice-transport";
import { handleIncomingControlStreams } from "../control/control-stream";
export interface ViewerApi {
  overview(): void;
  startWalk(): void;
  topDown(): void;
  setCrowdVisible(v: boolean): void;
  setRoutesVisible(v: boolean): void;
  setCollisionVisible(v: boolean): void;

  getSpatialAudioState(): SpatialAudioState;
}
export interface AudioPosition {
  x: number;
  y: number;
  z: number;
}
export interface SpatialAudioState {
  listener: {
    position: AudioPosition;
    forward: AudioPosition;
  };
  players: {
    id: string;
    position: AudioPosition;
  }[];
}

interface Options {
  containerRef: RefObject<HTMLDivElement | null>;
  tipRef: RefObject<HTMLDivElement | null>;
  noticeRef: RefObject<HTMLDivElement | null>;
  statusRef: RefObject<HTMLDivElement | null>;
  assetsBaseURL?: string;
  lobbyId: string;
  onAuthRequired?: () => void | Promise<void>;
  /** The same account joined from another tab or device. */
  onReplaced?: () => void;
}
interface PlayerState {
  id: string;
  x: number;
  y: number;
  z: number;
  ry: number;
}
type VoiceTransport = Awaited<ReturnType<typeof connectVoiceTransport>>;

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

export function useAshenVowViewer({
  containerRef,
  tipRef,
  noticeRef,
  statusRef,
  assetsBaseURL = "/assets/",
  lobbyId,
  onAuthRequired,
  onReplaced,
}: Options) {
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [api, setApi] = useState<ViewerApi | null>(null);
  const onAuthRequiredRef = useRef(onAuthRequired);
  const onReplacedRef = useRef(onReplaced);

  useEffect(() => {
    onAuthRequiredRef.current = onAuthRequired;
    onReplacedRef.current = onReplaced;
  }, [onAuthRequired, onReplaced]);
  const [voiceTransport, setVoiceTransport] = useState<VoiceTransport | null>(
    null,
  );
  const [playerId, setPlayerId] = useState<string | null>(null);
  // Remote player id -> username, from the control stream.
  const [playerNames, setPlayerNames] = useState<Record<string, string>>({});

  interface RemotePlayer {
    mesh: THREE.Mesh;
    target: THREE.Vector3;
    targetYaw: number;
  }
  const remotePlayers = new Map<string, RemotePlayer>();
  const remoteGeometry = new THREE.CapsuleGeometry(0.35, 1.1, 3, 6);
  const remoteMaterial = new THREE.MeshStandardMaterial({
    color: 0x4b91d1,
    roughness: 0.8,
  });
  let networkAccumulator = 0;
  const NETWORK_INTERVAL = 1 / 20;
  const CAMERA_DISTANCE = 5;
  const CAMERA_HEIGHT = 2.5;
  const CAMERA_LOOK_HEIGHT = 1.2;

  useEffect(() => {
    function addRemotePlayer(state: PlayerState) {
      let player = remotePlayers.get(state.id);
      if (!player) {
        const mesh = new THREE.Mesh(remoteGeometry, remoteMaterial);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.position.set(state.x, state.y + 0.9, state.z);
        mesh.rotation.y = state.ry;
        scene.add(mesh);
        player = {
          mesh,
          target: new THREE.Vector3(),
          targetYaw: state.ry,
        };
        remotePlayers.set(state.id, player);
      }
      player.target.set(state.x, state.y + 0.9, state.z);
      player.targetYaw = state.ry;
    }
    function removeRemotePlayer(id: string) {
      setPlayerNames((current) => {
        const next = { ...current };
        delete next[id];
        return next;
      });
      const player = remotePlayers.get(id);
      if (!player) return;
      scene.remove(player.mesh);
      remotePlayers.delete(id);
    }
    let transport: WebTransport | null = null;
    let datagramWriter: WritableStreamDefaultWriter<Uint8Array> | null = null;
    let voice: VoiceTransport | null = null;
    let connecting = false;
    async function connectMultiplayer() {
      if (transport || connecting) return;
      connecting = true;

      let ticket: string;
      try {
        ticket = await getPlayTicket(lobbyId);
      } catch (err) {
        connecting = false;
        if (
          err instanceof ApiError &&
          (err.status === 401 || err.status === 403)
        ) {
          // The session expired or was revoked; send the player back to auth.
          await onAuthRequiredRef.current?.();
          return;
        }
        console.error("Could not get a play ticket:", err);
        return;
      }

      try {
        transport = await connectWebTransport(ticket);
        connecting = false;
        const id = await handleIncomingControlStreams(
          transport,
          setPlayerId,
          removeRemotePlayer,
          (id, username) =>
            setPlayerNames((current) => ({ ...current, [id]: username })),
        );
        console.log("Connected to multiplayer server");
        transport.closed
          .then((info) => {
            console.log("CLOSED OK", info.closeCode, info.reason);
            // 4000: the server dropped this connection because the same
            // account joined from somewhere else.
            if (info.closeCode === 4000 && !cancelled) {
              onReplacedRef.current?.();
            }
          })
          .catch((err) => console.log("CLOSED ERR ", err));
        const current = transport;
        current.closed
          .catch(() => {})
          .finally(() => {
            datagramWriter = null;
          });
        voice = await connectVoiceTransport(transport);
        if (cancelled) {
          await voice?.close();
          transport.close();
          return;
        }
        setVoiceTransport(voice);
        console.log("Voice signaling stream established");

        const writer = transport.datagrams.writable.getWriter();
        const reader = transport.datagrams.readable.getReader();
        datagramWriter = writer;
        sendLocalState();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            const packet = value.slice();
            const players = decodeSnapshot(packet.buffer as ArrayBuffer);
            if (!players) continue;

            for (const player of players) {
              if (id === player.id) continue;
              console.log("update players");
              addRemotePlayer(player);
            }
          }
        } catch (err) {
          console.error("Datagram receive error:", err);
        } finally {
          reader.releaseLock();
        }
        console.log("Disconnected from multiplayer server");
      } catch (err) {
        console.error("WebTransport connection failed:", err);
        connecting = false;
        transport = null;
      }
      // if (socket && socket.readyState !== WebSocket.CLOSED) return;
      // socket = new WebSocket("ws://localhost:3000");
      // socket.binaryType = "arraybuffer";
      // let id: string = "";
      // socket.onopen = () => {
      //   console.log("connected to multiplayer server");
      //   sendLocalState();
      // };
      // socket.onmessage = (event) => {
      //   if (event.data instanceof ArrayBuffer) {
      //     const players = decodeSnapshot(event.data);
      //     if (!players) return;
      //     for (const player of players) {
      //       if (id === player.id) continue;
      //       addRemotePlayer(player);
      //     }
      //     return;
      //   }

      //   const msg = JSON.parse(event.data);
      //   switch (msg.type) {
      //     case "welcome":
      //       id = msg.id;
      //       console.log("Assigned player ID:", msg.id);
      //       for (const player of msg.players as PlayerState[])
      //         addRemotePlayer(player);
      //       break;
      //     case "join":
      //     case "update":
      //       addRemotePlayer(msg.player);
      //       break;
      //     case "leave":
      //       removeRemotePlayer(msg.id);
      //       break;
      //   }
      // };
      // socket.onclose = () => {
      //   console.log("Disconnected from multiplayer server");
      // };
      // socket.onerror = (error) => {
      //   console.error("Websocket error: ", error);
      // };
    }
    function sendLocalState() {
      //if (!socket || socket.readyState !== WebSocket.OPEN) return;
      // socket.send(
      //   JSON.stringify({
      //     type: "input",
      //     x: capsule.start.x,
      //     y: capsule.start.y,
      //     z: capsule.start.z,
      //     ry: yaw,
      //   }),
      // );
      // socket.send(
      //   encodeInput({
      //     x: capsule.start.x,
      //     y: capsule.start.y,
      //     z: capsule.start.z,
      //     ry: yaw,
      //   }),
      // );
      if (!datagramWriter) return;
      const payload = encodeInput({
        x: capsule.start.x,
        y: capsule.start.y,
        z: capsule.start.z,
        ry: yaw,
      });
      datagramWriter.write(new Uint8Array(payload)).catch(console.error);
    }

    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let animationLoop: THREE.WebGLRenderer | null = null;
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
    animationLoop = renderer;

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.maxDistance = 265;
    orbit.minDistance = 3;
    orbit.maxPolarAngle = Math.PI * 0.49;

    const hemi = new THREE.HemisphereLight(0xaebbc7, 0x3c3628, 1.2);
    scene.add(hemi);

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

    // Studio env for metal reflections
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x414a51);
    const panelGeometry = new THREE.PlaneGeometry(6, 6);
    const panelMaterials: THREE.Material[] = [];
    (
      [
        [[-6, 6, 3], 0xd4c19b, 1.5],
        [[5, 4, -6], 0x778faa, 1.2],
        [[0, 9, 0], 0xa8a79b, 2],
      ] as const
    ).forEach(([pos, colour, scale]) => {
      const material = new THREE.MeshBasicMaterial({ color: colour });
      panelMaterials.push(material);
      const panel = new THREE.Mesh(panelGeometry, material);
      panel.position.fromArray(pos);
      panel.scale.setScalar(scale);
      panel.lookAt(0, 0, 0);
      envScene.add(panel);
    });
    const pmrem = new THREE.PMREMGenerator(renderer);
    const environment = pmrem.fromScene(envScene, 0.08);
    scene.environment = environment.texture;
    pmrem.dispose();
    panelGeometry.dispose();
    panelMaterials.forEach((m) => m.dispose());

    // ── Runtime state ────────────────────────────────────────────
    let lobby: LobbyRuntime | null = null;
    let lights: BrazierLightPool | null = null;
    let octree: Octree | null = null;
    let proxies: THREE.InstancedMesh | null = null;
    let debug: THREE.Group | null = null;

    let walker = false;
    let onFloor = false;
    let yaw = 0;
    let pitch = 0;
    const keys = new Set<string>();
    const velocity = new THREE.Vector3();
    const PLAYER_SCALE = 1;
    const capsule = new Capsule(
      new THREE.Vector3(0, 0.35 * PLAYER_SCALE, 0),
      new THREE.Vector3(0, 1.45 * PLAYER_SCALE, 0),
      0.35 * PLAYER_SCALE,
    );
    const localPlayerMesh = new THREE.Mesh(
      remoteGeometry,
      new THREE.MeshStandardMaterial({
        color: 0x4b91d1,
        roughness: 0.8,
      }),
    );
    localPlayerMesh.castShadow = true;
    localPlayerMesh.receiveShadow = true;
    scene.add(localPlayerMesh);
    const feet = new THREE.Vector3();
    const move = new THREE.Vector3();
    const step = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const viewEuler = new THREE.Euler(0, 0, 0, "YXZ");
    let nearest: ReturnType<LobbyRuntime["getNearbyInteraction"]> = null;
    let frame = 0;
    let previous = performance.now();
    let lastTip = "";
    let lastStatus = "";

    const setTip = (text: string) => {
      if (text === lastTip || !tipRef.current) return;
      tipRef.current.textContent = text;
      lastTip = text;
    };
    const setStatus = (text: string) => {
      if (text === lastStatus || !statusRef.current) return;
      statusRef.current.textContent = text;
      lastStatus = text;
    };

    // ── Layout helpers ──────────────────────────────────────────
    function overview() {
      walker = false;
      document.exitPointerLock?.();
      orbit.enabled = true;
      camera.position.set(120, 126, 154);
      orbit.target.set(0, 6, 0);
      orbit.update();
      setTip("Drag to orbit · Scroll to zoom · Right-drag to pan");
    }

    function placePlayer(index = 0) {
      if (!lobby) return;
      const spawn = lobby.getSpawn(index);
      capsule.start.copy(spawn.position).add(new THREE.Vector3(0, 0.43, 0));
      capsule.end.copy(spawn.position).add(new THREE.Vector3(0, 1.53, 0));
      velocity.set(0, 0, 0);
      onFloor = false;
      viewEuler.setFromQuaternion(spawn.quaternion, "YXZ");
      yaw = viewEuler.y;
      pitch = 0;
    }

    function startWalk() {
      walker = true;
      orbit.enabled = false;
      const spawnIndex = Math.floor(
        Math.random() * (lobby?.spawns.length ?? 1),
      );
      placePlayer(spawnIndex);
      connectMultiplayer();
      renderer.domElement.requestPointerLock?.();
    }

    function topDown() {
      overview();
      camera.position.set(0, 225, 0.01);
      orbit.target.set(0, 0, 0);
      orbit.update();
    }

    // ── Physics / camera loop ───────────────────────────────────
    function updateWalker(dt: number) {
      if (!octree || !lobby) return;
      const paused = document.pointerLockElement !== renderer.domElement;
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
      if (capsule.start.y < -12) placePlayer(30);
      capsule.getCenter(localPlayerMesh.position);
      localPlayerMesh.rotation.y = yaw;
      localPlayerMesh.position.y += 0.1;
      // camera.position.copy(capsule.start);
      // camera.position.y += 1.27 * PLAYER_SCALE;
      // viewEuler.set(pitch, yaw, 0);
      // camera.quaternion.setFromEuler(viewEuler);
      const playerPosition = capsule.start.clone();
      playerPosition.y += 1.27 * PLAYER_SCALE;
      const offset = new THREE.Vector3(
        -Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        -Math.cos(yaw) * Math.cos(pitch),
      );
      camera.position.copy(playerPosition);
      camera.position.addScaledVector(offset, -CAMERA_DISTANCE);
      camera.position.y += CAMERA_HEIGHT;
      const lookTarget = playerPosition.clone();
      lookTarget.y += CAMERA_LOOK_HEIGHT;
      camera.lookAt(lookTarget);
      feet.copy(capsule.start);
      feet.y -= capsule.radius;
      nearest = lobby.getNearbyInteraction(feet);
      setTip(
        paused
          ? "Click the scene to look around · WASD move · Shift run · Space jump · E interact · Esc release"
          : nearest
            ? `[E] ${nearest.label} — ${nearest.action}`
            : "WASD move · Shift run · Space jump · E interact · Esc release",
      );
    }

    function showInteraction() {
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

    // ── Input handlers ──────────────────────────────────────────
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      keys.add(e.code);
      if (
        walker &&
        ["Space", "KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)
      ) {
        e.preventDefault();
      }
      if (e.code === "Space" && walker && onFloor && !e.repeat) velocity.y = 7;
      if (e.code === "KeyE" && walker && !e.repeat) showInteraction();
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    const onBlur = () => keys.clear();
    const onPointerLockChange = () => keys.clear();
    const onMouseMove = (e: MouseEvent) => {
      if (!walker || document.pointerLockElement !== renderer.domElement)
        return;
      yaw -= e.movementX * 0.002;
      pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.002, -1.48, 1.48);
    };
    const onCanvasClick = () => {
      if (walker && document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock?.();
      }
    };
    const onResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    document.addEventListener("pointerlockchange", onPointerLockChange);
    document.addEventListener("mousemove", onMouseMove);
    renderer.domElement.addEventListener("click", onCanvasClick);
    window.addEventListener("resize", onResize);

    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    // ── Load assets + build scene ───────────────────────────────
    (async () => {
      try {
        const runtime = await loadLobby(scene, {
          baseURL: assetsBaseURL,
          onProgress: (e) => {
            if (e.total) setProgress(Math.round((e.loaded / e.total) * 100));
          },
        });
        if (cancelled) {
          runtime.dispose();
          return;
        }
        lobby = runtime;

        // lobby.root.traverse((obj) => {
        //   console.log(obj.name, obj.type);
        // });
        lobby.root.scale.setScalar(10);
        lobby.colliderRoot?.scale.setScalar(10);
        lobby.root.updateWorldMatrix(true, true);
        lobby.colliderRoot?.updateWorldMatrix(true, true);
        octree = new Octree().fromGraphNode(runtime.colliderRoot!);
        lights = createBrazierLightPool(scene, runtime, 6);

        // Proxies (instanced capsules over spawns)
        const geo = new THREE.CapsuleGeometry(0.35, 1.1, 3, 6);
        const mat = new THREE.MeshStandardMaterial({
          color: 0x86795b,
          roughness: 0.85,
        });
        const mesh = new THREE.InstancedMesh(geo, mat, runtime.spawns.length);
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
        scene.add(mesh);
        proxies = mesh;

        // Debug group: waypoint graph + interaction rings
        const group = new THREE.Group();
        group.name = "DEV__ROUTES_AND_MARKERS";
        group.visible = false;
        fetch(
          new URL(
            "ashen_vow.waypoints.json",
            new URL(assetsBaseURL, location.href),
          ).href,
        )
          .then((r) =>
            r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)),
          )
          .then((graph: { edges: [string, string][] }) => {
            if (cancelled) return;
            const pts: THREE.Vector3[] = [];
            for (const [a, b] of graph.edges) {
              const oa = runtime.byId.get(a);
              const ob = runtime.byId.get(b);
              if (!oa || !ob) continue;
              const pa = oa.getWorldPosition(new THREE.Vector3());
              const pb = ob.getWorldPosition(new THREE.Vector3());
              pa.y += 0.18;
              pb.y += 0.18;
              pts.push(pa, pb);
            }
            const g = new THREE.BufferGeometry().setFromPoints(pts);
            group.add(
              new THREE.LineSegments(
                g,
                new THREE.LineBasicMaterial({
                  color: 0xe1bf64,
                  depthTest: false,
                }),
              ),
            );
          })
          .catch((err) => console.warn(err));
        const ringGeo = new THREE.TorusGeometry(1, 0.04, 5, 32);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0x85c8bd,
          depthTest: false,
        });
        for (const object of runtime.interactions) {
          const ring = new THREE.Mesh(ringGeo, ringMat);
          object.getWorldPosition(ring.position);
          ring.position.y += 0.16;
          ring.rotation.x = -Math.PI / 2;
          ring.scale.setScalar(object.userData.radius ?? 1);
          group.add(ring);
        }
        scene.add(group);
        debug = group;

        overview();
        startWalk();
        // ── Frame loop ─────────────────────────────────────────
        previous = performance.now();
        renderer.setAnimationLoop(() => {
          const now = performance.now();
          const dt = Math.min((now - previous) / 1000, 0.05);
          previous = now;
          if (walker) {
            updateWalker(dt);
            networkAccumulator += dt;
            if (networkAccumulator >= NETWORK_INTERVAL) {
              networkAccumulator %= NETWORK_INTERVAL;
              sendLocalState();
            }
          } else orbit.update();

          const alpha = 1 - Math.exp(-12 * dt);
          for (const player of remotePlayers.values()) {
            player.mesh.position.lerp(player.target, alpha);
            const angleDifference = Math.atan2(
              Math.sin(player.targetYaw - player.mesh.rotation.y),
              Math.cos(player.targetYaw - player.mesh.rotation.y),
            );
            player.mesh.rotation.y += angleDifference * alpha;
          }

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

        // ── Expose imperative API to the component ─────────────
        const newApi: ViewerApi = {
          overview,
          startWalk,
          topDown,
          setCrowdVisible: (v) => {
            if (proxies) proxies.visible = v;
          },
          setRoutesVisible: (v) => {
            if (debug) debug.visible = v;
          },
          setCollisionVisible: (v) => {
            const c = runtime.colliderRoot;
            if (!c) return;
            c.visible = v;
            c.traverse((o) => {
              const mesh = o as THREE.Mesh;
              if (!mesh.isMesh) return;
              (mesh.material as THREE.MeshStandardMaterial).wireframe = true;
              (mesh.material as THREE.Material).depthTest = false;
              mesh.renderOrder = 5;
            });
          },
          getSpatialAudioState: () => {
            const listenerPosition = {
              x: capsule.start.x,
              y: capsule.start.y + 1.27 * PLAYER_SCALE,
              z: capsule.start.z,
            };
            const forward = {
              x: -Math.sin(yaw) * Math.cos(pitch),
              y: Math.sin(pitch),
              z: -Math.cos(yaw) * Math.cos(pitch),
            };
            const players = Array.from(remotePlayers, ([id, player]) => ({
              id,
              position: {
                x: player.mesh.position.x,
                y: player.mesh.position.y + 0.6,
                z: player.mesh.position.z,
              },
            }));
            return {
              listener: {
                position: listenerPosition,
                forward,
              },
              players,
            };
          },
        };
        setApi(newApi);
        // Fire overview button state once; component reads `api !== null`
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    })();

    // ── Cleanup ────────────────────────────────────────────────
    return () => {
      cancelled = true;
      resizeObserver.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      document.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("click", onCanvasClick);

      animationLoop?.setAnimationLoop(null);
      orbit.dispose();
      lights?.dispose();
      lobby?.dispose();
      if (proxies) {
        proxies.geometry.dispose();
        (proxies.material as THREE.Material).dispose();
        proxies.removeFromParent();
      }
      if (debug) {
        debug.traverse((o) => {
          const mesh = o as THREE.Mesh;
          mesh.geometry?.dispose?.();
          if (mesh.material) {
            const m = mesh.material as THREE.Material | THREE.Material[];
            (Array.isArray(m) ? m : [m]).forEach((mm) => mm.dispose());
          }
        });
        debug.removeFromParent();
      }
      environment.texture.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      setApi(null);
      voice?.close();
      transport?.close();
      setVoiceTransport(null);
      setPlayerId(null);
      setPlayerNames({});
    };
  }, [assetsBaseURL, lobbyId]);

  return { progress, error, api, voiceTransport, playerId, playerNames };
}
