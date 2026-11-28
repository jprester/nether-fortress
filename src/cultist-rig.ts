import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

/**
 * The cultist's body: a rigged Mixamo figure in a generated robe (scripts/blender/cultist_model.py), with the hood,
 * the bone mask, a knife and a bell added here and fixed to its bones. Clips play through an AnimationMixer;
 * poses with no clip yet (kneeling in prayer, cowering, recoiling, falling) are made by turning bones on top.
 *
 * Directions are given in the figure's own space: it faces -z, its right hand is +x, and a positive turn about
 * +x swings a hanging limb forward (or tips the body back).
 */
export type Clip = 'idle' | 'walk' | 'run' | 'strike' | 'ring' | 'pray' | 'cower' | 'stunned' | 'death' | 'search';
export interface Look {
  clip: Clip;
  /** Ground speed in m/s, to pace the walk and run. */
  speed: number;
  knife: boolean;
  /** Seconds since death. */
  dying: number;
  time: number;
}

/** How fast each clip moves over the ground when played at normal speed (the game strips the travel). */
const PACE: Partial<Record<Clip, number>> = { walk: 1.35, run: 3.4 };
/** Played faster or slower to fit the game's timings (the bell rings for about a second). */
const RATE: Partial<Record<Clip, number>> = { ring: 1.7, strike: 1.3 };
const ONCE: Clip[] = ['strike', 'ring', 'death', 'stunned'];

/** The figure is drawn this much taller and broader than the Mannequin (eye height in cultist.ts follows). */
export const HEIGHT = 1.07, BULK = 1.12;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion(), parentQ = new THREE.Quaternion(), axis = new THREE.Vector3(), turn = new THREE.Quaternion();

export class CultistRig {
  readonly root = new THREE.Group();
  private readonly model: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly bones = new Map<string, THREE.Bone>();
  private current?: THREE.AnimationAction;
  private clip?: Clip;
  private readonly knife: THREE.Object3D;
  private readonly bell: THREE.Object3D;
  private readonly handBell: THREE.Object3D;
  /** Eased weights of the made poses. */
  private kneel = 0; private guard = 0; private bow = 0;

  constructor(template: GLTF) {
    dressCloth();
    this.model = cloneSkinned(template.scene);
    this.model.rotation.y = Math.PI;                   // the export faces +z
    this.model.scale.set(BULK, HEIGHT, BULK);          // taller and broader than the Mannequin
    this.root.add(this.model);
    this.root.updateMatrixWorld(true);
    const skins: THREE.SkinnedMesh[] = [];
    this.model.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o as THREE.Bone);
      if (o instanceof THREE.SkinnedMesh) skins.push(o);
    });
    for (const mesh of skins) {
      const name = (mesh.material as THREE.Material).name;
      mesh.material = name === 'Skin' ? materials.glove : name === 'Wrap' ? materials.wrap : name === 'Lining' ? materials.lining : materials.robe;
      mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
    }
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of template.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));

    // Fixed to bones in the rest pose, so their offsets read in the figure's own space.
    const head = this.bone('Head');
    this.attach(head, buildFace(), head.getWorldPosition(new THREE.Vector3()));
    this.knife = buildKnife();
    const right = this.bone('RightHand');
    this.attach(right, this.knife, right.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(.07, 0, 0)));
    const left = this.bone('LeftHand');
    this.handBell = buildBell();
    this.attach(left, this.handBell, left.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-.08, -.07, 0)));
    const hips = this.bone('Hips'), at = hips.getWorldPosition(new THREE.Vector3());
    this.bell = buildBell();
    this.attach(hips, this.bell, at.clone().add(new THREE.Vector3(-.3, -.32, -.06)));   // below the cloak's hem
  }

  private bone(name: string) {
    const bone = this.bones.get(name);
    if (!bone) throw new Error(`cultist.glb has no bone ${name}`);
    return bone;
  }
  /** Fixes an object to a bone so that, in the rest pose, it sits at `at` (world = figure space) unrotated. */
  private attach(bone: THREE.Bone, object: THREE.Object3D, at: THREE.Vector3) {
    const holder = new THREE.Group();
    bone.add(holder);
    holder.position.copy(bone.worldToLocal(at.clone()));
    holder.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(this.root.getWorldQuaternion(q));
    const scale = bone.getWorldScale(new THREE.Vector3());
    holder.scale.set(1 / scale.x, 1 / scale.y, 1 / scale.z);
    holder.add(object);
  }
  /** Turns a bone by `angle` about an axis given in the figure's own space. */
  private turn(name: string, about: THREE.Vector3, angle: number) {
    if (!angle) return;
    const bone = this.bones.get(name);
    if (!bone?.parent) return;
    bone.parent.getWorldQuaternion(parentQ);
    axis.copy(about).applyQuaternion(this.root.getWorldQuaternion(q)).applyQuaternion(parentQ.invert());
    bone.quaternion.premultiply(turn.setFromAxisAngle(axis, angle));
    bone.updateMatrixWorld(true);
  }

  update(dt: number, look: Look) {
    // Poses with no clip of their own fall back to standing still with bones turned on top.
    // Cowering borrows the prayer if it has no clip of its own (bowed lower, and guarding).
    const wanted: Clip = this.actions.has(look.clip) ? look.clip
      : look.clip === 'cower' && this.actions.has('pray') ? 'pray' : 'idle';
    const kneeling = wanted === 'idle' && (look.clip === 'pray' || look.clip === 'cower');
    const guarded = !this.actions.has(look.clip) && (look.clip === 'stunned' || look.clip === 'cower');
    const ease = (from: number, to: number, rate: number) => from + (to - from) * Math.min(1, dt * rate);
    this.kneel = ease(this.kneel, kneeling ? 1 : 0, 4);
    this.guard = ease(this.guard, guarded ? 1 : 0, 7);
    this.bow = ease(this.bow, look.clip === 'pray' ? 1 : look.clip === 'cower' ? 1.6 : 0, 3);

    if (wanted !== this.clip || (look.clip === 'death' && this.clip !== 'death')) {
      const next = this.actions.get(wanted);
      if (next) {
        next.reset();
        next.setLoop(ONCE.includes(wanted) ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
        next.clampWhenFinished = true;
        next.play();
        if (this.current && this.current !== next) next.crossFadeFrom(this.current, wanted === 'strike' ? .12 : .3, false);
        this.current = next;
      }
      this.clip = look.clip === 'death' && !this.actions.has('death') ? 'death' : wanted as Clip;
    }
    if (this.current) {
      const pace = PACE[wanted as Clip];
      this.current.timeScale = look.clip === 'death' && !this.actions.has('death') ? 0
        : pace ? THREE.MathUtils.clamp(look.speed / pace, .5, 1.6) : RATE[wanted as Clip] ?? 1;
    }
    this.mixer.update(dt);
    this.model.position.set(0, 0, 0); this.model.rotation.set(0, Math.PI, 0);
    this.root.updateMatrixWorld(true);

    // Kneeling: knees on the stone, shins back, the body a little bowed, hands together in front.
    const k = this.kneel;
    if (k > .001) {
      this.model.position.y = -.47 * k;
      this.root.updateMatrixWorld(true);
      for (const side of ['Left', 'Right']) {
        this.turn(`${side}UpLeg`, X, .12 * k);
        this.turn(`${side}Leg`, X, -1.5 * k);
        this.turn(`${side}Foot`, X, -.5 * k);
        this.turn(`${side}Arm`, X, .5 * k);
        this.turn(`${side}ForeArm`, X, 1.3 * k);
        this.turn(`${side}ForeArm`, Y, (side === 'Left' ? -.5 : .5) * k);
      }
    }
    this.turn('Spine1', X, -.18 * this.bow);
    this.turn('Neck', X, -.25 * this.bow);
    this.turn('Head', X, -.25 * this.bow);
    // Recoiling: forearms up across the mask.
    const g = this.guard;
    if (g > .001) {
      for (const side of ['Left', 'Right']) {
        const s = side === 'Left' ? -1 : 1;
        this.turn(`${side}Arm`, X, 1.9 * g);
        this.turn(`${side}Arm`, Y, -s * .5 * g);
        this.turn(`${side}ForeArm`, X, 1.2 * g);
      }
      this.turn('Head', X, .25 * g + Math.sin(look.time * 9) * .05 * g);
    }
    // Falling (until there is a death clip): it folds and tips back onto the stone.
    if (look.clip === 'death' && !this.actions.has('death')) {
      const t = Math.min(look.dying / .9, 1), e = t * t * (3 - 2 * t);
      this.model.rotation.x = 1.45 * e;
      this.model.position.set(0, .1 * e, .15 * e);
      this.root.updateMatrixWorld(true);
      for (const side of ['Left', 'Right']) {
        this.turn(`${side}Arm`, Z, (side === 'Left' ? -1 : 1) * .9 * e);
        this.turn(`${side}Leg`, X, -.35 * e);
      }
      this.turn('Head', Y, .5 * e);
    }
    this.knife.visible = look.knife;
    const ringing = look.clip === 'ring';
    this.handBell.visible = ringing; this.bell.visible = !ringing;
    if (ringing) this.handBell.rotation.z = Math.sin(look.time * 38) * .5;
  }
}

const materials = {
  // Coarse black wool; the texture is put on once a body is first dressed (see dressCloth).
  robe: new THREE.MeshStandardMaterial({ color: '#2b201f', roughness: 1 }),
  wrap: new THREE.MeshStandardMaterial({ color: '#141010', roughness: .9 }),
  // Old black leather gloves: nothing of the skin shows.
  glove: new THREE.MeshStandardMaterial({ color: '#1d1713', roughness: .42, metalness: .1 }),
  lining: new THREE.MeshBasicMaterial({ color: '#010101' }),
  // Tarnished bronze: dark in the hood until a flame finds it, then it gleams. Recesses are darker (vertex colour).
  mask: new THREE.MeshStandardMaterial({ color: '#a08258', roughness: .4, metalness: .7, emissive: '#0d0905', vertexColors: true, side: THREE.DoubleSide }),
  iron: new THREE.MeshStandardMaterial({ color: '#77777c', roughness: .3, metalness: .9 }),
  bronze: new THREE.MeshStandardMaterial({ color: '#5c4220', roughness: .4, metalness: .85, side: THREE.DoubleSide }),
  cord: new THREE.MeshStandardMaterial({ color: '#2a1d14', roughness: .9 }),
};
let clothDressed = false;
function dressCloth() {
  if (clothDressed) return;
  clothDressed = true;
  const loader = new THREE.TextureLoader(), base = import.meta.env?.BASE_URL ?? '/';
  const tile = (texture: THREE.Texture) => { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(5, 5); texture.anisotropy = 4; return texture; };
  const map = tile(loader.load(`${base}textures/wool.jpg`)); map.colorSpace = THREE.SRGBColorSpace;
  const normal = tile(loader.load(`${base}textures/wool-normal.jpg`));
  for (const m of [materials.robe]) { m.map = map; m.normalMap = normal; m.normalScale.set(.8, .8); m.needsUpdate = true; }
}

/**
 * The face in the hood: darkness, and a sculpted bronze mask set in it. A long face narrowing to the chin, a
 * straight nose, a closed mouth, and almond eye holes cut right through, so the dark behind shows. Origin at the
 * head bone, facing -z.
 */
function buildFace() {
  const face = new THREE.Group();
  const dark = new THREE.Mesh(new THREE.SphereGeometry(.09, 14, 10), materials.lining);
  dark.scale.set(1, 1.3, 1); dark.position.set(0, .08, .03);
  face.add(dark, buildMask());
  return face;
}
function buildMask() {
  const columns = 60, rows = 80, gauss = (x: number, w: number) => Math.exp(-((x / w) ** 2));
  const positions: number[] = [], colors: number[] = [], index: number[] = [];
  const eye = (x: number, v: number) => {
    // An almond: pointed at both ends, tilted up at the outer corner.
    const dx = (Math.abs(x) - .031) / .022, dv = (v - .24 - (Math.abs(x) - .031) * 1.6) / .12;
    return Math.abs(dx) ** 1.6 + Math.abs(dv) ** 1.25;
  };
  for (let r = 0; r <= rows; r++) {
    const v = 1 - 2 * r / rows;                                  // 1 at the brow, -1 at the chin
    // Half-width: a long oval face that narrows to a soft point at the chin.
    const half = .066 * Math.sqrt(Math.max(0, 1 - ((v - .1) / 1.1) ** 2)) * (v < 0 ? 1 - .45 * (-v) ** 1.6 : 1) + .002;
    for (let c = 0; c <= columns; c++) {
      const u = 2 * c / columns - 1, x = u * half;
      let z = -.118 + .05 * u * u + .018 * v * v;                // rounded across and down
      z -= .02 * gauss(x, .011) * Math.max(0, Math.min(1, (.42 - v) / .5)) * (v > -.32 ? 1 : gauss(v + .32, .06)); // nose
      z -= .006 * gauss(v - .42, .07) * (1 - u * u * .5);         // brow
      const socket = .009 * gauss(Math.abs(x) - .03, .02) * gauss(v - .24, .1);
      const cheek = .005 * gauss(Math.abs(x) - .042, .018) * gauss(v + .12, .16);
      const lips = .003 * gauss(x, .02) * (gauss(v + .5, .03) - gauss(v + .56, .025));
      z += socket + cheek - lips;
      positions.push(x, .07 + v * .105, z);
      // Grime in the hollows, wear on the high places.
      const shade = THREE.MathUtils.clamp(.75 - (socket + cheek) * 45 + gauss(x, .011) * .25 * (v < .42 && v > -.35 ? 1 : 0), .3, 1);
      colors.push(shade, shade * .95, shade * .88);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const a = r * (columns + 1) + c, b = a + 1, d = a + columns + 1, e = d + 1;
      const [x, y] = [positions[a * 3] + positions[e * 3], positions[a * 3 + 1] + positions[e * 3 + 1]].map((n) => n / 2);
      if (eye(x, (y - .07) / .105) < 1) continue;                // cut the eyes out
      index.push(a, b, d, b, e, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, materials.mask);
}
/** A long curved knife, blade forward out of the fist. */
function buildKnife() {
  const knife = new THREE.Group();
  // A long leaf-shaped blade: flattened cone, point forward.
  const blade = new THREE.Mesh(new THREE.ConeGeometry(.022, .26, 4).rotateX(-Math.PI / 2).scale(.35, 1, 1).translate(0, 0, -.18), materials.iron);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(.012, .07, .012).translate(0, 0, -.05), materials.bronze);
  knife.add(guard);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, .1, 8).rotateX(Math.PI / 2), materials.cord);
  knife.add(blade, grip);
  return knife;
}
function buildBell() {
  const bell = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.ConeGeometry(.05, .09, 12, 1, true).translate(0, -.045, 0), materials.bronze);
  bell.add(cup);
  return bell;
}
