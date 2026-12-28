import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { DEFAULT_SKIN, createCharacterGeometry, createSkinMaterial } from "../config/characters";

const loader = new GLTFLoader();
interface Skin { model: THREE.Object3D, clips: THREE.AnimationClip[] }
const cache = new Map<string, Promise<Skin>>();

function fallback() {
    const mesh = new THREE.Mesh(createCharacterGeometry(), createSkinMaterial(DEFAULT_SKIN));
    mesh.position.y = 0.9;
    return mesh;
}

export async function createSkin(url: string): Promise<Skin> {
    let source = cache.get(url);
    if (!source) {
        source = loader.loadAsync(url).then(
            (gltf) => {
                gltf.scene.rotation.y = Math.PI;
                gltf.scene.scale.setScalar(0.45);
                return { model: gltf.scene, clips: gltf.animations };
            },
            (error) => {
                console.warn(`Skin failed to load: ${url}`, error);
                return { model: fallback(), clips: [] };
            },
        );
        cache.set(url, source);
    }
    const { model, clips } = await source;
    return { model: clone(model), clips };
}