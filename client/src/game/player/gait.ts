import * as THREE from "three";

const WALK_CLIP = "Normal";
const WALK_CADENCE = 1.6; // full strides per second
const SPRINT_CADENCE = 2.4;
const FULL_WALK_SPEED = 7; // cadence slows down below this
// The walk blends into the sprint between these speeds.
const SPRINT_BLEND_START = 8;
const SPRINT_BLEND_END = 12;
const FADE_RATE = 10;
const DODGE_FADE_RATE = 25;

// Sprint pose, in radians. Arms are relative to the torso, positive is back.
const SPRINT_LEG_SCALE = 1.8;
const SPRINT_LEAN = 0.6;
const SPRINT_HEAD = -0.45;
const SPRINT_ARMS = 0.9;
const SPRINT_ARM_BOB = 0.12;
const LEG_LENGTH = 1.5; // in model units

/** Limbs hang from bones that rest upside down, half a turn around X. */
const LIMB_REST = Math.PI;

function swingAt(values: ArrayLike<number>, key: number) {
  const angle = 2 * Math.atan2(values[key * 4], values[key * 4 + 3]) - LIMB_REST;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function rotationX(angle: number) {
  return [Math.sin(angle / 2), 0, 0, Math.cos(angle / 2)];
}

/** The model has no run clip, so build one that keeps the walk's leg timing. */
function createSprintClip(walk: THREE.AnimationClip) {
  const find = (bone: string, property: string) =>
    walk.tracks.find((t) => t.name.startsWith(bone) && t.name.endsWith(`.${property}`))!;
  const leg = find("LegL", "quaternion");
  const swings = Array.from(leg.times, (_, i) => swingAt(leg.values, i) * SPRINT_LEG_SCALE);
  const rotation = (bone: string, angles: number[]) =>
    new THREE.QuaternionKeyframeTrack(
      find(bone, "quaternion").name,
      leg.times,
      angles.flatMap(rotationX),
    );

  return new THREE.AnimationClip("Sprint", walk.duration, [
    rotation("LegL", swings.map((a) => LIMB_REST + a)),
    rotation("LegR", swings.map((a) => LIMB_REST - a)),
    rotation("Torso", swings.map(() => SPRINT_LEAN)),
    rotation("Head", swings.map(() => SPRINT_HEAD)),
    rotation("ArmL", swings.map((a) => LIMB_REST + SPRINT_ARMS - a * SPRINT_ARM_BOB)),
    rotation("ArmR", swings.map((a) => LIMB_REST + SPRINT_ARMS + a * SPRINT_ARM_BOB)),
    // Drop the hips as the stiff legs spread, so the feet stay on the ground.
    new THREE.VectorKeyframeTrack(
      find("Root", "position").name,
      leg.times,
      swings.flatMap((a) => [0, -LEG_LENGTH * (1 - Math.cos(a)), 0]),
    ),
  ]);
}

/** Walk and sprint animation, driven by how fast the character moves. */
export function createGait(model: THREE.Object3D, clips: THREE.AnimationClip[]) {
  const mixer = new THREE.AnimationMixer(model);
  const walkClip = THREE.AnimationClip.findByName(clips, WALK_CLIP)!;
  const walk = mixer.clipAction(walkClip).play();
  const sprint = mixer.clipAction(createSprintClip(walkClip)).play();
  // The clip's first key is slightly after zero; loop between its real keys.
  const start = walkClip.tracks[0].times[0];
  let phase = 0;
  let weight = 0;
  let mix = 0; // 0 walk, 1 sprint

  function apply() {
    // Both clips share one phase, so the legs stay in step while blending.
    walk.time = sprint.time = start + (phase % 1) * (walkClip.duration - start);
    walk.setEffectiveWeight(weight * (1 - mix));
    sprint.setEffectiveWeight(weight * mix);
    mixer.update(0);
  }

  return {
    /**
     * A dodge holds the rest pose, so it reads apart from the sprint. Going
     * "into-sprint" opens the legs into the sprint's first stride.
     */
    update(
      dt: number,
      speed: number,
      grounded: boolean,
      dodge: "dodge" | "into-sprint" | null = null,
    ) {
      if (dodge) {
        const sprinting = dodge === "into-sprint";
        weight = THREE.MathUtils.damp(weight, sprinting ? 1 : 0, DODGE_FADE_RATE, dt);
        if (sprinting) {
          mix = 1;
          phase = 0; // legs at their widest
        }
        apply();
        return;
      }

      // Held while airborne or dodging, whose speed says nothing about the gait.
      if (grounded) {
        const target = THREE.MathUtils.smoothstep(speed, SPRINT_BLEND_START, SPRINT_BLEND_END);
        mix = THREE.MathUtils.damp(mix, target, FADE_RATE, dt);
      }
      const cadence =
        THREE.MathUtils.lerp(WALK_CADENCE, SPRINT_CADENCE, mix) *
        Math.min(speed / FULL_WALK_SPEED, 1);
      phase = (phase + cadence * dt) % 1;
      weight = THREE.MathUtils.damp(weight, speed > 0.5 && grounded ? 1 : 0, FADE_RATE, dt);
      apply();
    },
  };
}
