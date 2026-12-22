// «Искра» — the dragon. Load once with loadDragon(), then createDragon() is synchronous.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapAngle } from '../core/math';
import { loadCreatureFile, loadTexture, type CreatureFile, type V3 } from './load';
import { bodyMaterial, dragonUniforms, eyeMaterial, wingMaterial, type DragonTextures, type DragonUniforms } from './dragon-materials';
import { fall, hump, Limb, PoseMixer, ramp, Rig, ring, snapIn, Spring, turn, turnZYX, wobble, worldRotation, type HitSphere } from './rig';

/** Loops. The dragon stays in one until the next play(). `takeoff` turns into hover, `land` into stand. */
export type DragonBase = 'fly' | 'glide' | 'hover' | 'dive' | 'takeoff' | 'land' | 'stand' | 'walk' | 'stunned' | 'sleep';
/** Played once on top of the current loop. */
export type DragonAction = 'roar' | 'fire' | 'claw' | 'tail' | 'hurt' | 'happy';
export type DragonState = DragonBase | DragonAction;
export type DragonEvent = 'wing' | 'roar' | 'step' | 'slam' | 'inhale' | 'fireStart' | 'fireStop' | 'claw' | 'tail' | 'hurt' | 'snore' | 'chirp' | 'takeoff' | 'actionEnd';

export interface DragonPlayOptions {
  /** Seconds of flame for `fire` (default 1.6). */
  seconds?: number;
  /** Which paw or which way the tail goes: +1 left, -1 right. */
  side?: 1 | -1;
  /** Seconds to blend from the current pose (default depends on the state). */
  blend?: number;
}
export interface DragonOptions {
  look?: number;
  shadows?: boolean;
  /** Applied to every material before use, e.g. patchMaterial from fx/materials. */
  patch?: (m: THREE.Material) => void;
  onEvent?: (e: DragonEvent, at: THREE.Vector3) => void;
}

/** Seconds from play() to the moment that hurts, and the total length. The wind-up before `hit` is always visible in the pose. */
export const DRAGON_TIMING = {
  roar: { hit: 0.62, total: 2.5 }, fire: { hit: 0.85, total: 0.85 + 0.6 }, claw: { hit: 0.62, total: 1.35 },
  tail: { hit: 0.72, total: 1.7 }, hurt: { hit: 0, total: 0.7 }, happy: { hit: 0, total: 2.2 },
  land: { hit: 0.75, total: 1.5 }, takeoff: { hit: 0.42, total: 1.0 },
} as const;

// ---------------------------------------------------------------- loading
let file: CreatureFile | null = null, textures: DragonTextures | null = null, loading: Promise<void> | null = null;
export function loadDragon(): Promise<void> {
  loading ??= (async () => {
    const [f, wild, tame, normal, mask, wing] = await Promise.all([
      loadCreatureFile('dragon'), loadTexture('dragon_wild.webp', true), loadTexture('dragon_tame.webp', true),
      loadTexture('dragon_normal.webp', false), loadTexture('dragon_mask.webp', false), loadTexture('dragon_wing.webp', false)]);
    file = f; textures = { wild, tame, normal, mask, wing };
  })();
  return loading;
}

// ---------------------------------------------------------------- pose channels
// Angles are radians. pitch: nose up +. yaw: to the dragon's left +. roll: left side up +. Pairs are [left, right].
const enum P {
  bodyX, bodyY, bodyZ, bodyPitch, bodyYaw, bodyRoll,
  chestPitch, chestYaw, chestRoll, hipPitch, hipYaw, hipRoll,
  neckBase, neckTop, neckYaw, neckRoll, headPitch, headYaw, headRoll,
  jaw, tongue, tailPitch, tailCurl, tailYaw, tailCurlYaw, tailWag,
  flapL, flapR, sweepL, sweepR, twistL, twistR, foldL, foldR, fanL, fanR, flexL, flexR,
  // feet: x, y, z offsets from the rest place, pitch (toes down +), tuck 0 planted … 1 carried by the body
  flX, flY, flZ, flP, flT, frX, frY, frZ, frP, frT, hlX, hlY, hlZ, hlP, hlT, hrX, hrY, hrZ, hrP, hrT,
  lidT, lidB, lidTilt, brow, frill, frillUp, pupil, heat, fire, fireY,
  look, wingLag, count,
}
const FEET = [P.flX, P.frX, P.hlX, P.hrX];

export class Dragon {
  readonly root = new THREE.Group();
  /** Put the rider here: +Z forward, origin on the skin at the base of the neck. */
  readonly saddle: THREE.Object3D;
  /** Fire comes out of here along +Z. */
  readonly mouth: THREE.Object3D;
  readonly tailTip: THREE.Object3D;
  /** head, neck, chest, hips, tail, tailTip — world space, refreshed by update(). */
  readonly hitSpheres: readonly HitSphere[];
  onEvent: ((e: DragonEvent, at: THREE.Vector3) => void) | null;
  readonly uniforms: DragonUniforms;
  readonly rig: Rig;
  readonly meshes: THREE.SkinnedMesh[];
  /** 0..1, raises the wing beat on top of what climbing already asks for. */
  effort = 0;
  /** Extra anger in the eyes and cracks, 0..1. */
  anger = 0;

  base: DragonBase = 'stand';
  action: DragonAction | null = null;
  baseTime = 0;
  actionTime = 0;

  private readonly p = new Float32Array(P.count);
  private readonly mix = new PoseMixer(P.count);
  private readonly limbs: Limb[];
  private readonly B: Record<string, THREE.Bone>;
  private readonly neck: THREE.Bone[]; private readonly tail: THREE.Bone[];
  private readonly wings: { u: THREE.Bone; f: THREE.Bone; h: THREE.Bone; fingers: THREE.Bone[][]; s: number }[];
  private readonly footRest: THREE.Vector3[]; private readonly footLocal: THREE.Vector3[];
  private readonly feet: { paw: THREE.Bone; toes: THREE.Bone | null; anchor: THREE.Bone; anchorRest: THREE.Vector3 }[];
  private readonly lids: { t: THREE.Bone; b: THREE.Bone; brow: THREE.Bone; frill: THREE.Bone; s: number; axis: THREE.Vector3; fwd: THREE.Vector3 }[];
  private readonly spheres: { bone: THREE.Bone; off: THREE.Vector3; s: HitSphere; r: number }[] = [];
  private seconds = 1.6; private side: 1 | -1 = 1;
  private fired = 0;                       // bit flags of events already sent for this action
  private phase = 0; private gait = 0; private lastWing = 0; private lastStep = -1;
  private time = 0;
  private readonly dir = new THREE.Vector3(0, 0, 1);
  private speed = 0; private speedS = 0; private pitch = 0; private climb = 0; private yaw = 0; private yawRate = 0; private moved = false;
  private readonly bank = new Spring(26, 8.5); private readonly lean = new Spring(40, 9);
  private readonly lastPos = new THREE.Vector3();
  private readonly tailY: Spring[] = []; private readonly tailP: Spring[] = [];
  private readonly wingV = [new Spring(140, 11), new Spring(140, 11)];
  private readonly lookPoint = new THREE.Vector3(); private hasLook = false;
  private lookYaw = 0; private lookPitch = 0; private readonly lookYS = new Spring(60, 13); private readonly lookPS = new Spring(60, 13);
  private gazeX = 0; private gazeY = 0; private blinkIn = 2; private blinkT = 9; private flashV = 0; private dart = 0; private dartIn = 1; private dartY = 0;
  private lookT = 0; private lookTo = 0;
  private readonly rnd: () => number;
  private readonly tongueZ: number; private readonly browY: number; private readonly browX: number;

  constructor(f: CreatureFile, t: DragonTextures, o: DragonOptions) {
    this.root.name = 'dragon';
    this.onEvent = o.onEvent ?? null;
    const rig = this.rig = new Rig(f, this.root);
    const u = this.uniforms = dragonUniforms(t);
    const mats = [bodyMaterial(t, u), wingMaterial(u), eyeMaterial(u)];
    this.meshes = [rig.mesh(f.geometry.body, mats[0], this.root, 11, 3), rig.mesh(f.geometry.wing, mats[1], this.root, 11, 3), rig.mesh(f.geometry.eye, mats[2], this.root, 11, 3)];
    for (const m of this.meshes) { o.patch?.(m.material as THREE.Material); m.castShadow = o.shadows !== false && m !== this.meshes[2]; m.receiveShadow = o.shadows !== false && m === this.meshes[0]; }
    this.B = Object.fromEntries(rig.bones.map((b) => [b.name, b]));
    const B = this.B;
    this.tongueZ = B.tongue.position.z; this.browY = B.browL.position.y; this.browX = B.browL.position.x;
    this.neck = [B.neck1, B.neck2, B.neck3, B.neck4];
    this.tail = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => B[`tail${i}`]);
    this.wings = (['L', 'R'] as const).map((s) => ({ u: B[`wingU${s}`], f: B[`wingF${s}`], h: B[`hand${s}`], fingers: [0, 1, 2, 3].map((i) => ['a', 'b', 'c'].map((c) => B[`f${i}${c}${s}`])), s: s === 'L' ? 1 : -1 }));
    const R = (n: string): THREE.Vector3 => rig.rest[rig.id(n)];
    this.limbs = [];
    this.footRest = []; this.footLocal = []; this.feet = [];
    for (const [a, b, c, toe] of [['armUL', 'armFL', 'pawL', ''], ['armUR', 'armFR', 'pawR', ''], ['legUL', 'legFL', 'footL', 'toesL'], ['legUR', 'legFR', 'footR', 'toesR']]) {
      this.limbs.push(new Limb(B[a], B[b], R(c).clone().sub(R(b))));
      this.footRest.push(R(toe || c).clone());
      this.footLocal.push(toe ? R(c).clone().sub(R(toe)) : new THREE.Vector3());
      const anchor = toe ? B.hips : B.chest;
      this.feet.push({ paw: B[c], toes: toe ? B[toe] : null, anchor, anchorRest: R(anchor.name) });
    }
    const eye = (f.rig as unknown as { eye: { forward: V3; right: V3 } }).eye;
    this.lids = [1, -1].map((s) => { const c = s > 0 ? 'L' : 'R'; return { t: B[`lidT${c}`], b: B[`lidB${c}`], brow: B[`brow${c}`], frill: B[`frill${c}`], s, axis: new THREE.Vector3(eye.right[0], eye.right[1] * s, eye.right[2] * s).normalize(), fwd: new THREE.Vector3(eye.forward[0] * s, eye.forward[1], eye.forward[2]) }; });
    const so = f.rig.sockets;
    this.saddle = rig.socket('saddle', 'chest', so.saddle);
    this.mouth = rig.socket('mouth', 'head', so.mouth);
    this.tailTip = rig.socket('tailTip', 'tail8', so.tailTip);
    const sphere = (name: string, bone: string, x: number, y: number, z: number, r: number): void => {
      const b = rig.bone(bone);
      this.spheres.push({ bone: b, off: new THREE.Vector3(x, y, z), r, s: { name, position: new THREE.Vector3(), radius: r } });
    };
    sphere('head', 'head', 0, 0.1, 1.1, 1.25); sphere('neck', 'neck2', 0, 0.2, 0.2, 0.85); sphere('chest', 'chest', 0, 0.0, 0.7, 1.5);
    sphere('hips', 'hips', 0, 0, -0.8, 1.3); sphere('tail', 'tail4', 0, 0, 0, 0.75); sphere('tailTip', 'tail8', 0, 0.1, -0.5, 0.8);
    this.hitSpheres = this.spheres.map((s) => s.s);
    for (let i = 0; i < 8; i++) { this.tailY.push(new Spring(95 - i * 7, 9.5 - i * 0.55)); this.tailP.push(new Spring(110 - i * 7, 10.5 - i * 0.5)); }
    let seed = 7;
    this.rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    this.lookT = this.lookTo = o.look ?? 0;
    u.uLook.value = this.lookT;
    this.play('stand', { blend: 0.001 });
    this.update(1 / 60);
  }

  /** 0 wild … 1 tame. Sweeps from nose to tail; pass seconds to animate it here instead of from outside. */
  setLook(t: number, seconds = 0): void { this.lookTo = clamp(t); if (seconds <= 0) this.lookT = this.lookTo; else this.lookRate = 1 / seconds; }
  private lookRate = 1;

  play(state: DragonState, o: DragonPlayOptions = {}): void {
    switch (state) {
      case 'roar': case 'fire': case 'claw': case 'tail': case 'hurt': case 'happy':
        if (this.action === 'fire' && this.fired & 2 && !(this.fired & 4)) this.emit('fireStop', this.mouth);
        this.mix.start(o.blend ?? (state === 'hurt' ? 0.07 : 0.18));
        this.action = state; this.actionTime = 0; this.fired = 0;
        this.seconds = o.seconds ?? 1.6; this.side = o.side ?? 1;
        break;
      default:
        if (state === this.base) return;
        this.mix.start(o.blend ?? (state === 'takeoff' ? 0.12 : state === 'sleep' ? 1.4 : state === 'stunned' ? 0.35 : state === 'glide' || state === 'dive' ? 0.6 : 0.45));
        this.base = state; this.baseTime = 0; this.baseFired = 0;
    }
  }
  private baseFired = 0;
  /** Ends a fire or any other action early with a blend. */
  stopAction(): void { if (!this.action) return; if (this.action === 'fire' && this.fired & 2 && !(this.fired & 4)) this.emit('fireStop', this.mouth); this.mix.start(0.3); this.action = null; this.emit('actionEnd', this.root); }

  /** World point to watch, or null. Copied. */
  lookAt(point: THREE.Vector3 | null): void { this.hasLook = point !== null; if (point) this.lookPoint.copy(point); }

  /** Call every frame while she moves. pos = the ground point under her chest (in the air: 2.9 below her body), dir = travel direction, speed = units/s. */
  moveTo(pos: THREE.Vector3, dir: THREE.Vector3, speed: number): void {
    this.root.position.copy(pos); this.speed = speed; this.moved = true;
    if (dir.lengthSq() > 1e-6) this.dir.copy(dir).normalize();
  }

  flash(power = 1): void { this.flashV = power; }

  /** Also frees what a mode hung on the sockets. */
  dispose(): void { this.root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || (this.meshes as readonly THREE.Object3D[]).includes(m)) return; if (!m.geometry.userData.shared) m.geometry.dispose(); for (const q of Array.isArray(m.material) ? m.material : [m.material]) if (!q.userData.shared) q.dispose(); }); for (const m of this.meshes) (m.material as THREE.Material).dispose(); this.rig.skeleton.dispose(); this.root.removeFromParent(); }

  private emit(e: DragonEvent, at: THREE.Object3D): void { if (this.onEvent) { tmpE.setFromMatrixPosition(at.matrixWorld); this.onEvent(e, tmpE); } }
  private once(bit: number, e: DragonEvent, at: THREE.Object3D): boolean { if (this.fired & bit) return false; this.fired |= bit; this.emit(e, at); return true; }

  update(dt: number): void {
    dt = Math.min(dt, 0.05);
    if (dt <= 0) return;
    this.time += dt; this.baseTime += dt;
    this.motion(dt);
    const p = this.p; p.fill(0);
    this.poseBase(dt);
    if (this.action) { this.actionTime += dt; this.poseAction(); }
    this.solve(this.mix.apply(p, dt), dt);
  }

  // ---------------------------------------------------------------- root motion → yaw, pitch, bank
  private motion(dt: number): void {
    if (this.moved) {
      const wantYaw = Math.atan2(this.dir.x, this.dir.z), flat = Math.hypot(this.dir.x, this.dir.z);
      if (flat > 0.05) { const d = wrapAngle(wantYaw - this.yaw); const step = d * (1 - Math.exp(-14 * dt)); this.yaw = wrapAngle(this.yaw + step); this.yawRate = damp(this.yawRate, step / dt, 10, dt); }
      this.pitch = damp(this.pitch, Math.atan2(this.dir.y, Math.max(flat, 0.001)) * (this.speed > 0.2 ? 1 : 0), 7, dt);
      this.climb = damp(this.climb, this.dir.y * this.speed, 5, dt);
      this.root.rotation.y = this.yaw;
    } else {
      // someone else places the root: read the turn from it
      const y = this.root.rotation.y; this.yawRate = damp(this.yawRate, wrapAngle(y - this.yaw) / dt, 10, dt); this.yaw = y;
      this.speed = damp(this.speed, 0, 6, dt); this.pitch = damp(this.pitch, 0, 6, dt); this.climb = damp(this.climb, 0, 6, dt);
    }
    this.moved = false;
    this.yawRate = clamp(this.yawRate, -6, 6);
    this.speedS = damp(this.speedS, this.speed, 6, dt);
  }

  // ---------------------------------------------------------------- loops
  private poseBase(dt: number): void {
    const p = this.p, t = this.baseTime, T = this.time, tame = this.lookT;
    // a relaxed living creature: breathing, small weight shifts, neutral face
    const breath = Math.sin(T * 1.7);
    p[P.neckBase] = 0.02 * breath; p[P.headPitch] = -0.02 * breath;
    p[P.look] = 1; p[P.heat] = 1 + 0.12 * breath + this.anger * 0.6;
    p[P.lidT] = lerp(0.36, 0.12, tame); p[P.lidB] = lerp(0.12, 0.05, tame); p[P.lidTilt] = lerp(0.42, -0.10, tame) + this.anger * 0.2; p[P.brow] = lerp(-1.0, 0.75, tame) - this.anger * 0.4;
    p[P.pupil] = lerp(0.25, 0.7, tame); p[P.frill] = lerp(0.15, 0.0, tame) + 0.04 * wobble(T * 1.3, 3); p[P.frillUp] = 0.05 * wobble(T, 5);
    p[P.wingLag] = 1;
    switch (this.base) {
      case 'fly': case 'glide': {
        // climbing and slow flight need work, descending is free
        let work = this.base === 'glide' ? 0 : clamp(0.62 + this.climb * 0.09 + this.effort * 0.5 - Math.max(0, this.speedS - 14) * 0.03, 0, 1.25);
        if (this.base === 'fly' && work < 0.3) work = smooth(work / 0.3) * 0.3;
        this.air(dt, work, 1.05 + work * 0.35);
        p[P.bodyPitch] += this.pitch * 0.85 + 0.06;
        // she leads a turn with her head and drops a shoulder
        p[P.neckBase] += -0.78 - this.pitch * 0.15; p[P.neckTop] += 0.42 + this.pitch * 0.1; p[P.headPitch] += 0.24;
        p[P.tailPitch] += 0.10; p[P.tailCurl] += 0.02;
        this.tuck(1);
        break;
      }
      case 'hover': {
        this.air(dt, 1.05 + clamp(this.climb * 0.05, -0.2, 0.3) + this.effort * 0.3, 1.45);
        const s = Math.sin(this.phase);
        p[P.bodyPitch] += 0.52 + 0.05 * s + clamp(-this.speedS * 0.02, -0.3, 0); p[P.bodyRoll] += 0.04 * wobble(T * 0.9, 1);
        p[P.neckBase] += -0.42; p[P.neckTop] += -0.02; p[P.headPitch] += -0.12;
        p[P.tailPitch] += -0.45; p[P.tailCurl] += 0.13; p[P.tailWag] += 0.10;
        this.tuck(0.62); p[P.sweepL] -= 0.12; p[P.sweepR] -= 0.12;
        break;
      }
      case 'dive': {
        const shake = 0.012 * Math.sin(T * 41) + 0.01 * Math.sin(T * 29);
        const inT = ramp(t, 0, 0.5);
        p[P.bodyPitch] = this.pitch * 0.95 - 0.12; p[P.neckBase] = -0.66; p[P.neckTop] = 0.36; p[P.headPitch] = 0.42;
        p[P.foldL] = p[P.foldR] = 0.50 * inT; p[P.sweepL] = p[P.sweepR] = 0.42; p[P.flapL] = 0.20 + shake; p[P.flapR] = 0.20 - shake; p[P.fanL] = p[P.fanR] = 0.1;
        p[P.tailPitch] = 0.08; p[P.lidT] += 0.12; p[P.lidB] += 0.1; p[P.frill] = -0.55; p[P.frillUp] = -0.3;
        this.tuck(1);
        break;
      }
      case 'takeoff': {
        const k = DRAGON_TIMING.takeoff.hit;
        const crouch = hump(t, 0, k * 0.75, k * 0.85, k + 0.05), up = snapIn(t, k * 0.9, k + 0.35);
        p[P.bodyY] = -0.55 * crouch + 0.5 * hump(t, k * 0.85, k + 0.15, k + 0.25, 1); p[P.bodyPitch] = -0.10 * crouch + 0.62 * up;
        p[P.neckBase] = 0.25 * crouch - 0.30 * up; p[P.headPitch] = -0.1 * crouch + 0.05 * up; p[P.tailPitch] = 0.25 * crouch + 0.12 * up; p[P.tailCurl] = 0.05 + 0.09 * up;
        // both wings swing up during the crouch and slam down with the jump
        const beat = 1.15 * ramp(t, 0.03, k * 0.85) - 1.85 * fall(t, k * 0.8, k + 0.24) + 0.9 * ramp(t, k + 0.24, DRAGON_TIMING.takeoff.total);
        p[P.flapL] = p[P.flapR] = beat; p[P.foldL] = p[P.foldR] = 0.9 * (1 - ramp(t, 0, k * 0.7)) ; p[P.fanL] = p[P.fanR] = 0.15; p[P.flexL] = p[P.flexR] = -0.35 * hump(t, k * 0.8, k + 0.1, k + 0.24, 0.9);
        this.tuck(0.7 * ramp(t, k, k + 0.3));
        if (t > k && !(this.baseFired & 1)) { this.baseFired |= 1; this.emit('takeoff', this.root); this.emit('wing', this.root); }
        if (t > DRAGON_TIMING.takeoff.total) { this.phase = Math.PI * 0.2; this.play('hover', { blend: 0.35 }); }
        break;
      }
      case 'land': {
        const k = DRAGON_TIMING.land.hit;
        const air = 1 - ramp(t, k - 0.12, k);
        this.air(dt, 1.1 * air, 1.9);
        const hit = ring(t, k, 9, 5.5);
        for (let i = P.flapL; i <= P.flexR; i++) p[i] *= air;
        p[P.bodyPitch] = 0.62 * air - 0.10 * hit; p[P.bodyY] = 0.75 * air - 0.50 * hit; p[P.chestPitch] = -0.10 * hit;
        p[P.neckBase] = -0.35 * air - 0.30 * hit; p[P.neckTop] = 0.25 * hit; p[P.headPitch] = -0.10 * air + 0.12 * hit; p[P.tailPitch] = 0.34 * air + 0.3 * hit; p[P.tailCurl] = 0.10 * air;
        const fold = ramp(t, k + 0.05, DRAGON_TIMING.land.total);
        this.foldWings(fold, 0); p[P.flapL] += 0.45 * hump(t, k - 0.05, k + 0.1, k + 0.15, 1.3); p[P.flapR] += 0.45 * hump(t, k - 0.05, k + 0.1, k + 0.15, 1.3);
        // legs reach for the ground
        this.tuck(0.12 * air);
        p[P.flZ] += 0.5 * air; p[P.frZ] += 0.5 * air; p[P.hlZ] += 0.7 * air; p[P.hrZ] += 0.7 * air; p[P.flP] = p[P.frP] = p[P.hlP] = p[P.hrP] = -0.35 * air;
        p[P.jaw] = 0.18 * hump(t, k, k + 0.08, k + 0.2, k + 0.6);
        if (t > k && !(this.baseFired & 1)) { this.baseFired |= 1; this.emit('slam', this.root); }
        if (t > DRAGON_TIMING.land.total) this.play('stand', { blend: 0.35 });
        break;
      }
      case 'stand': {
        const shift = wobble(T * 0.55, 2);
        p[P.bodyX] = 0.07 * shift; p[P.bodyRoll] = -0.018 * shift; p[P.bodyY] = -0.06 + 0.035 * breath; p[P.chestPitch] = 0.015 * breath;
        p[P.neckYaw] = 0.06 * wobble(T * 0.4, 7); p[P.headRoll] = 0.05 * wobble(T * 0.33, 4);
        this.foldWings(1, breath);
        p[P.tailPitch] = -0.10; p[P.tailCurl] = 0.045; p[P.tailWag] = 0.16; p[P.tailYaw] = 0.10 * shift;
        break;
      }
      case 'walk': {
        const v = Math.max(this.speedS, 0.6), T1 = clamp(2.3 / Math.sqrt(v), 0.62, 1.7);
        this.gait = (this.gait + dt / T1) % 1;
        const duty = 0.62, A = Math.min(v * T1 * duty * 0.5, 1.25), g = this.gait;
        for (let i = 0; i < 4; i++) {
          const c = FEET[i], ph = (g + [0, 0.5, 0.72, 0.22][i]) % 1;
          if (ph < duty) { p[c + 2] = A * (1 - 2 * ph / duty); } else { const s = (ph - duty) / (1 - duty), e = s * s * (3 - 2 * s); p[c + 2] = -A + 2 * A * e; p[c + 1] = Math.sin(s * Math.PI) * (0.34 + A * 0.18); p[c + 3] = Math.sin(s * Math.PI * 1.6) * 0.65; }
        }
        const st = Math.floor(g * 4); if (st !== this.lastStep) { this.lastStep = st; this.emit('step', this.B[['footL', 'pawR', 'footR', 'pawL'][st]]); }
        const w = g * Math.PI * 2;
        p[P.bodyY] = -0.10 + 0.07 * Math.sin(w * 2 + 0.6); p[P.bodyX] = 0.10 * Math.sin(w + 2.2); p[P.bodyRoll] = 0.035 * Math.sin(w + 2.2);
        p[P.chestYaw] = 0.09 * Math.sin(w + 1.4); p[P.hipYaw] = 0.11 * Math.sin(w - 0.4); p[P.chestRoll] = 0.05 * Math.sin(w + 0.4); p[P.hipRoll] = 0.06 * Math.sin(w + 1.9);
        p[P.neckBase] += -0.14 + 0.05 * Math.sin(w * 2 + 1.2); p[P.neckTop] = 0.06; p[P.headPitch] += 0.05 - 0.05 * Math.sin(w * 2 + 0.6); p[P.neckYaw] = -0.06 * Math.sin(w + 1.4);
        this.foldWings(1, 0.6 * Math.sin(w * 2)); p[P.tailPitch] = -0.05; p[P.tailCurl] = 0.035; p[P.tailWag] = 0.10; p[P.tailYaw] = -0.16 * Math.sin(w - 0.2);
        break;
      }
      case 'stunned': {
        const c = T * 3.1;
        p[P.bodyY] = -0.55 + 0.04 * Math.sin(c); p[P.bodyRoll] = 0.06 * Math.sin(c * 0.5); p[P.chestPitch] = -0.10;
        p[P.neckBase] = -0.55 + 0.12 * Math.sin(c); p[P.neckTop] = -0.10; p[P.neckYaw] = 0.30 * Math.cos(c); p[P.headRoll] = 0.34 * Math.sin(c + 0.8); p[P.headPitch] = 0.52 + 0.08 * Math.cos(c);
        p[P.jaw] = 0.34; p[P.tongue] = 0.8; p[P.lidT] = 0.62; p[P.lidB] = 0.18; p[P.lidTilt] = -0.30; p[P.brow] = 0.5; p[P.pupil] = 0.0; p[P.heat] = 0.35; p[P.frill] = -0.35; p[P.frillUp] = -0.5; p[P.look] = 0;
        this.foldWings(0.72, 0); p[P.flapL] += -0.30; p[P.flapR] += -0.38; p[P.tailPitch] = -0.26; p[P.tailCurl] = 0.055; p[P.tailWag] = 0.05;
        p[P.flX] = 0.28; p[P.frX] = -0.28; p[P.hlX] = 0.2; p[P.hrX] = -0.2; p[P.flZ] = 0.35; p[P.frZ] = 0.15;
        break;
      }
      case 'sleep': {
        const b = Math.sin(T * 1.05), k = ramp(t, 0, 1.6);
        p[P.bodyY] = -1.42 + 0.07 * b; p[P.bodyRoll] = 0.05; p[P.chestPitch] = 0.02 * b;
        p[P.neckBase] = -1.12 + 0.02 * b; p[P.neckTop] = -0.02; p[P.neckYaw] = 0.62 * k; p[P.headPitch] = 0.98; p[P.headYaw] = 0.28; p[P.headRoll] = -0.10;
        p[P.lidT] = 0.93; p[P.lidB] = 0.5; p[P.lidTilt] = -0.12; p[P.brow] = 0.25; p[P.jaw] = 0.03 + 0.05 * Math.max(0, b); p[P.heat] = 0.45 + 0.25 * b; p[P.look] = 0; p[P.frill] = -0.3; p[P.frillUp] = -0.35 + 0.05 * b;
        this.foldWings(1, b * 1.4); p[P.flapL] -= 0.06; p[P.flapR] -= 0.06;
        p[P.tailPitch] = -0.12; p[P.tailCurl] = 0.045; p[P.tailYaw] = 0.35 * k; p[P.tailCurlYaw] = 0.22 * k;
        p[P.flZ] = 1.35; p[P.frZ] = 1.15; p[P.flX] = 0.10; p[P.frX] = -0.10; p[P.hlZ] = 0.85; p[P.hrZ] = 0.85; p[P.hlX] = 0.35; p[P.hrX] = -0.35;
        const c = Math.floor((T * 1.05 + 1.5) / (Math.PI * 2)); if (c !== this.lastWing) { this.lastWing = c; if (t > 1) this.emit('snore', this.mouth); }
        break;
      }
    }
  }

  /** Wing beat shared by every airborne state. work 0 = glide. */
  private air(dt: number, work: number, hz: number): void {
    const p = this.p;
    const before = this.phase;
    this.phase += dt * hz * Math.PI * 2 * (work < 0.02 ? 0.25 : 1);
    if (this.phase > Math.PI * 2) { this.phase -= Math.PI * 2; }
    // the downstroke starts at phase 0; it is quicker than the recovery
    if (this.phase < before && work > 0.12) this.emit('wing', this.root);
    const f = this.phase, w = f + 0.42 * Math.sin(f);
    const beat = Math.cos(w), vel = -Math.sin(w);                       // +1 top … -1 bottom; vel < 0 on the way down
    const down = clamp(-vel), up = clamp(vel), amp = 1.02 * Math.min(work, 1.15), g = 1 - Math.min(work, 1);
    const T = this.time;
    const roll = this.bank.x;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1, tremble = 0.018 * Math.sin(T * 17 + i * 2) * g + 0.05 * wobble(T * 1.1, i * 3) * g;
      p[P.flapL + i] = beat * amp * 0.95 + 0.10 * amp + (0.13 + tremble) * g + 0.05;
      p[P.sweepL + i] = (-0.18 * down + 0.16 * up) * work + 0.03 * g;
      p[P.twistL + i] = (0.30 * down - 0.22 * up) * work;
      p[P.foldL + i] = (0.42 * up * Math.max(0, 1 - Math.abs(beat) * 0.4) + 0.02) * work;
      p[P.fanL + i] = 0.10 * up * work;
      p[P.flexL + i] = (0.55 * down - 0.50 * up) * work * 0.8 + 0.12 * g;
      // the inner wing of a turn pulls in a little
      const inner = clamp(-roll * s * 1.0, 0, 1); p[P.foldL + i] += inner * 0.16 * g; p[P.flapL + i] += inner * 0.10;
    }
    p[P.bodyY] += -beat * 0.24 * work + 0.10 * wobble(T * 0.8, 9) * g; p[P.bodyPitch] += 0.05 * vel * work;
    p[P.neckBase] += 0.10 * beat * work; p[P.headPitch] += -0.07 * beat * work; p[P.tailPitch] += -0.10 * vel * work; p[P.tailCurl] += 0.015 * vel * work;
    p[P.bodyRoll] += roll; p[P.chestYaw] += clamp(this.yawRate * 0.07, -0.25, 0.25); p[P.neckYaw] += clamp(this.yawRate * 0.22, -0.6, 0.6); p[P.neckRoll] += -roll * 0.35; p[P.hipYaw] += clamp(-this.yawRate * 0.05, -0.2, 0.2);
  }

  /** Legs carried by the body: front paws folded under the chest, hind legs stretched back. */
  private tuck(k: number): void {
    const p = this.p, q = Math.min(1, k * 2);                  // the carried place of the foot fades in with the tuck
    for (let i = 0; i < 4; i++) {
      const c = FEET[i], s = (i % 2 ? -1 : 1) * q, sway = 0.05 * wobble(this.time * 1.4, i);
      p[c + 4] = k;
      if (i < 2) { p[c] = -0.22 * s; p[c + 1] = (1.30 + sway) * q; p[c + 2] = (0.35 + sway) * q; p[c + 3] = 1.35 * k; } else { p[c] = -0.30 * s; p[c + 1] = (1.72 + sway) * q; p[c + 2] = (-2.35 + sway) * q; p[c + 3] = 1.95 * k; }
    }
  }

  private foldWings(k: number, breath: number): void {
    const p = this.p;
    for (let i = 0; i < 2; i++) { p[P.foldL + i] += k; p[P.fanL + i] += 0; p[P.flapL + i] += (0.0 + 0.015 * breath) * k; }
  }

  // ---------------------------------------------------------------- one-shots
  private poseAction(): void {
    const p = this.p, t = this.actionTime, a = this.action!, s = this.side, T = this.time;
    const ground = this.base === 'stand' || this.base === 'walk' ? 1 : 0;
    let total: number = DRAGON_TIMING[a].total;
    switch (a) {
      case 'roar': {
        const k = DRAGON_TIMING.roar.hit, wind = hump(t, 0, k * 0.8, k * 0.88, k + 0.08), out = snapIn(t, k - 0.06, k + 0.16) * (1 - ramp(t, 1.95, 2.45)), sh = out * Math.sin(T * 46) * 0.018;
        p[P.bodyY] += (-0.42 * wind + 0.12 * out) * ground; p[P.bodyZ] += (-0.35 * wind + 0.25 * out) * ground; p[P.chestPitch] += -0.10 * wind + 0.16 * out;
        p[P.neckBase] += 0.42 * wind - 0.38 * out + sh; p[P.neckTop] += -0.55 * wind + 0.34 * out; p[P.headPitch] += -0.42 * wind + 0.20 * out + sh; p[P.headRoll] += out * Math.sin(T * 9) * 0.05;
        p[P.jaw] = Math.max(p[P.jaw], 0.10 * wind, out * (0.94 + 0.06 * Math.sin(T * 38))); p[P.tongue] = Math.max(p[P.tongue], out * 0.45);
        p[P.lidT] += 0.35 * wind - 0.10 * out; p[P.lidB] += 0.2 * wind + 0.1 * out; p[P.lidTilt] += 0.30 * (wind + out); p[P.brow] += -0.5 * (wind + out); p[P.pupil] -= 0.4 * out;
        p[P.frill] += -0.35 * wind + 0.75 * out; p[P.frillUp] += 0.2 * out; p[P.heat] += 0.4 * wind + 1.1 * out; p[P.fire] = Math.max(p[P.fire], out * 0.30); p[P.fireY] = 1.2;
        p[P.tailPitch] += 0.12 * wind + 0.15 * out; p[P.tailWag] *= 1 - out;
        if (ground) for (let i = 0; i < 2; i++) { p[P.foldL + i] += -0.12 * wind - 0.74 * out; p[P.flapL + i] += 0.10 * wind + 0.62 * out + sh; p[P.sweepL + i] -= 0.12 * out; }
        p[P.look] *= 1 - 0.5 * out;
        if (t > 0.03) this.once(1, 'inhale', this.mouth);
        if (t > k) this.once(2, 'roar', this.mouth);
        break;
      }
      case 'fire': {
        const k = DRAGON_TIMING.fire.hit, e = k + this.seconds; total = e + 0.6;
        const wind = hump(t, 0, k * 0.72, k * 0.9, k + 0.06), out = snapIn(t, k - 0.05, k + 0.13) * (1 - ramp(t, e, e + 0.35)), sh = out * Math.sin(T * 52) * 0.012;
        p[P.bodyY] += -0.25 * wind * ground; p[P.bodyZ] += (-0.40 * wind + 0.30 * out) * ground; p[P.chestPitch] += 0.14 * wind - 0.10 * out;
        p[P.neckBase] += 0.55 * wind - 0.52 * out + sh; p[P.neckTop] += -0.60 * wind + 0.22 * out; p[P.headPitch] += -0.28 * wind + 0.12 * out + sh;
        p[P.jaw] = Math.max(p[P.jaw], 0.16 * wind + 0.03 * wind * Math.sin(T * 30), out * (0.74 + 0.04 * Math.sin(T * 33))); p[P.tongue] = Math.max(p[P.tongue], out * 0.2);
        p[P.lidT] += 0.22 * wind + 0.12 * out; p[P.lidB] += 0.22 * (wind + out); p[P.lidTilt] += 0.30 * (wind + out); p[P.brow] += -0.45 * (wind + out);
        p[P.frill] += 0.25 * wind + 0.45 * out; p[P.heat] += 0.6 * wind + 0.8 * out;
        // the glow is the warning: it starts in the chest and climbs to the teeth
        p[P.fire] = Math.max(ramp(t, 0, 0.25) * (1 - ramp(t, e, e + 0.5)), 0); p[P.fireY] = ramp(t, 0.05, k * 0.95) * 1.35;
        p[P.tailPitch] += 0.10 * out; for (let i = 0; i < 2; i++) { p[P.foldL + i] += (-0.20 * wind - 0.30 * out) * ground; p[P.flapL + i] += (0.16 * wind + 0.22 * out) * ground; }
        if (t > 0.03) this.once(1, 'inhale', this.mouth);
        if (t > k) this.once(2, 'fireStart', this.mouth);
        if (t > e) this.once(4, 'fireStop', this.mouth);
        break;
      }
      case 'claw': {
        const k = DRAGON_TIMING.claw.hit, wind = hump(t, 0, k * 0.72, k * 0.84, k), hit = fall(t, k * 0.80, k), back = ramp(t, k + 0.18, total), st = hit * (1 - back), over = ring(t, k, 14, 7);
        const c = s > 0 ? P.flX : P.frX;
        const lift = clamp(wind + hit * (1 - ramp(t, k + 0.12, k + 0.45)));
        p[c + 4] *= 1 - lift;
        const g0 = p[c], g1 = p[c + 1], g2 = p[c + 2];
        p[c] = lerp(g0, s * (1.35 * wind - 2.0 * st), lift); p[c + 1] = lerp(g1, 3.1 * wind + 0.75 * st + 0.35 * Math.sin(Math.PI * hit), lift); p[c + 2] = lerp(g2, -0.1 * wind + 2.15 * st + 0.9 * Math.sin(Math.PI * hit), lift); p[c + 3] = lerp(p[c + 3], -1.05 * wind + 0.55 * st, lift);
        p[P.bodyRoll] += s * (0.22 * wind - 0.20 * st - 0.05 * over); p[P.chestYaw] += s * (0.30 * wind - 0.42 * st); p[P.bodyY] += (0.12 * wind - 0.22 * st) * ground; p[P.bodyX] += -s * 0.30 * wind * ground; p[P.bodyZ] += (-0.30 * wind + 0.55 * st) * ground; p[P.bodyPitch] += 0.12 * wind - 0.10 * st;
        p[P.neckYaw] += s * (-0.10 * wind + 0.12 * st); p[P.neckBase] += 0.22 * wind - 0.25 * st; p[P.headPitch] += -0.12 * wind + 0.08 * st; p[P.headRoll] += s * -0.15 * wind;
        p[P.jaw] = Math.max(p[P.jaw], 0.22 * wind + 0.45 * st); p[P.lidTilt] += 0.25 * (wind + st); p[P.brow] -= 0.4 * (wind + st); p[P.lidT] += 0.1 * wind; p[P.frill] += 0.35 * (wind + st); p[P.tailYaw] += s * (0.35 * wind - 0.30 * st); p[P.heat] += 0.5 * (wind + st);
        for (let i = 0; i < 2; i++) { p[P.foldL + i] += -0.30 * (wind + st) * ground; p[P.flapL + i] += 0.25 * (wind + st) * ground; }
        if (t > k - 0.02) this.once(2, 'claw', this.B[s > 0 ? 'pawL' : 'pawR']);
        break;
      }
      case 'tail': {
        const k = DRAGON_TIMING.tail.hit, wind = hump(t, 0, k * 0.72, k * 0.80, k + 0.02), sweep = ramp(t, k * 0.78, k + 0.30), back = ramp(t, k + 0.42, total), st = sweep * (1 - back);
        // she coils away, looks over her shoulder, then the whole back end whips round
        p[P.bodyYaw] += s * (-0.42 * wind + 1.05 * st); p[P.hipYaw] += s * (-0.35 * wind + 0.45 * st); p[P.chestYaw] += s * (0.20 * wind - 0.25 * st); p[P.bodyY] += -0.38 * (wind + st) * ground; p[P.bodyRoll] += s * (-0.08 * wind + 0.12 * st);
        p[P.tailYaw] += s * (-0.45 * wind + 0.55 * st); p[P.tailCurlYaw] += s * (-0.20 * wind + 0.17 * st); p[P.tailPitch] += 0.16 * wind + 0.02 * st; p[P.tailCurl] += 0.05 * wind - 0.02 * st; p[P.tailWag] *= 1 - Math.max(wind, st);
        p[P.neckYaw] += s * (0.55 * wind - 0.70 * st); p[P.neckBase] += -0.12 * (wind + st); p[P.headRoll] += s * 0.12 * wind; p[P.jaw] = Math.max(p[P.jaw], 0.15 * wind + 0.35 * st); p[P.lidTilt] += 0.2 * (wind + st); p[P.brow] -= 0.35 * (wind + st);
        for (let i = 0; i < 2; i++) { p[P.foldL + i] += -0.34 * (wind + st) * ground; p[P.flapL + i] += 0.40 * (wind + st) * ground; }
        for (let i = 0; i < 4; i++) { const c = FEET[i], on = (wind + st) * ground; p[c] += (i % 2 ? -1 : 1) * 0.22 * on; }
        if (t > k - 0.03) this.once(2, 'tail', this.tailTip);
        break;
      }
      case 'hurt': {
        const j = ring(t, 0, 11, 6.5), hold = hump(t, 0, 0.05, 0.25, total), sh = Math.sin(T * 60) * 0.03 * (1 - ramp(t, 0, 0.3));
        p[P.bodyZ] += -0.75 * j; p[P.bodyY] += -0.40 * j * ground; p[P.bodyPitch] += 0.22 * j; p[P.bodyRoll] += s * 0.14 * j + sh; p[P.neckBase] += 0.55 * j; p[P.neckTop] += -0.45 * j; p[P.neckYaw] += -s * 0.45 * j; p[P.headPitch] += 0.35 * j; p[P.headRoll] += s * 0.45 * j;
        p[P.jaw] = Math.max(p[P.jaw], 0.62 * hold); p[P.lidT] = lerp(p[P.lidT], 0.85, hold); p[P.lidB] = lerp(p[P.lidB], 0.45, hold); p[P.lidTilt] = lerp(p[P.lidTilt], -0.35, hold); p[P.brow] = lerp(p[P.brow], 0.6, hold); p[P.frill] += -0.6 * hold; p[P.frillUp] -= 0.4 * hold; p[P.heat] += 1.2 * hold;
        p[P.tailPitch] += 0.35 * j; for (let i = 0; i < 2; i++) { p[P.flapL + i] += 0.5 * j; p[P.foldL + i] += -0.25 * hold * ground; }
        this.once(1, 'hurt', this.B.chest);
        break;
      }
      case 'happy': {
        const on = hump(t, 0, 0.18, total - 0.35, total), w = t * Math.PI * 2 * 1.75, hop = Math.abs(Math.sin(w * 0.5)), land = 1 - hop;
        p[P.bodyY] += (0.34 * hop - 0.16 * land) * on * ground; p[P.bodyPitch] += 0.07 * Math.sin(w) * on; p[P.bodyRoll] += 0.09 * Math.sin(w * 0.5) * on;
        const step = Math.sin(w * 0.5) * on * ground; p[P.flY] += Math.max(0, step) * 0.62; p[P.frY] += Math.max(0, -step) * 0.62; p[P.flP] += Math.max(0, step) * 0.8; p[P.frP] += Math.max(0, -step) * 0.8;
        p[P.neckBase] += (0.10 + 0.10 * Math.cos(w)) * on; p[P.headPitch] += 0.10 * on; p[P.headRoll] += 0.32 * Math.sin(w * 0.5) * on; p[P.jaw] = Math.max(p[P.jaw], (0.24 + 0.08 * Math.sin(w)) * on); p[P.tongue] = Math.max(p[P.tongue], 0.55 * on);
        // smiling eyes: the lower lid comes up, brows high
        p[P.lidB] = lerp(p[P.lidB], 0.42, on); p[P.lidT] = lerp(p[P.lidT], 0.06, on); p[P.lidTilt] = lerp(p[P.lidTilt], -0.18, on); p[P.brow] = lerp(p[P.brow], 0.8, on); p[P.pupil] = lerp(p[P.pupil], 1, on); p[P.frill] += (0.35 + 0.15 * Math.sin(w * 2)) * on; p[P.frillUp] += 0.55 * on;
        p[P.tailPitch] += 0.28 * on; p[P.tailYaw] += 0.42 * Math.sin(w * 1.5) * on; p[P.tailCurl] += 0.03 * on;
        for (let i = 0; i < 2; i++) { p[P.foldL + i] += -0.42 * on * ground; p[P.flapL + i] += (0.42 + 0.30 * Math.cos(w)) * on * ground; }
        if (t > 0.1) this.once(1, 'chirp', this.mouth);
        if (t > 1.0) this.once(2, 'chirp', this.mouth);
        break;
      }
    }
    if (t >= total) { this.action = null; this.mix.start(0.25); this.emit('actionEnd', this.root); }
  }

  // ---------------------------------------------------------------- channels → bones
  private solve(p: Float32Array, dt: number): void {
    const B = this.B, u = this.uniforms, T = this.time;
    const flying = this.base === 'fly' || this.base === 'glide' || this.base === 'dive' || this.base === 'hover';
    const bank = flying ? clamp(-this.yawRate * Math.min(this.speedS, 22) * 0.062, -1.05, 1.05) : 0;
    this.bank.step(bank, dt);

    // --- trunk
    const rest = this.rig.rest;
    B.body.position.set(p[P.bodyX], rest[0].y + p[P.bodyY], rest[0].z + p[P.bodyZ]);
    turn(B.body, p[P.bodyPitch], p[P.bodyYaw], p[P.bodyRoll]);
    turn(B.chest, p[P.chestPitch], p[P.chestYaw], p[P.chestRoll]);
    turn(B.hips, -p[P.hipPitch], -p[P.hipYaw], p[P.hipRoll]);
    this.root.updateMatrixWorld(true);

    // --- where to look: the wish is an angle on top of the pose, the neck does most of it, the eyes go first
    let wy = 0, wp = 0, gx = 0, gy = 0;
    if (this.hasLook) {
      tmpV.setFromMatrixPosition(B.head.matrixWorld);
      tmpV.subVectors(this.lookPoint, tmpV);
      tmpM.extractRotation(B.chest.matrixWorld); tmpQ.setFromRotationMatrix(tmpM).invert(); tmpV.applyQuaternion(tmpQ);
      const flat = Math.hypot(tmpV.x, tmpV.z);
      wy = clamp(wrapAngle(Math.atan2(tmpV.x, tmpV.z) - (p[P.neckYaw] + p[P.headYaw])), -1.75, 1.75);
      wp = clamp(Math.atan2(tmpV.y, flat) - (p[P.neckBase] + p[P.neckTop] + p[P.headPitch]), -1.1, 1.1);
    }
    const k = clamp(p[P.look]);
    this.lookYaw = this.lookYS.step(wy * k, dt); this.lookPitch = this.lookPS.step(wp * k, dt);
    gx = clamp((wy * k - this.lookYaw) * 0.9, -0.42, 0.42); gy = clamp((wp * k - this.lookPitch) * 0.9, -0.25, 0.25);
    // small eye darts so they never freeze
    this.dartIn -= dt; if (this.dartIn < 0) { this.dartIn = 0.5 + this.rnd() * 1.8; this.dart = (this.rnd() - 0.5) * 0.16; this.dartY = (this.rnd() - 0.5) * 0.08; }
    this.gazeX = damp(this.gazeX, gx + this.dart * k, 22, dt); this.gazeY = damp(this.gazeY, gy + this.dartY * k, 22, dt);
    const ny = (p[P.neckYaw] + this.lookYaw * 0.66) / 4, np = this.lookPitch * 0.55 / 4;
    const hump1 = p[P.neckBase], top = p[P.neckTop];
    turn(this.neck[0], hump1 * 0.55 + np, ny, p[P.neckRoll] / 4);
    turn(this.neck[1], hump1 * 0.45 + top * 0.10 + np, ny, p[P.neckRoll] / 4);
    turn(this.neck[2], top * 0.40 + np, ny, p[P.neckRoll] / 4);
    turn(this.neck[3], top * 0.50 + np, ny, p[P.neckRoll] / 4);
    turn(B.head, p[P.headPitch] + this.lookPitch * 0.45, p[P.headYaw] + this.lookYaw * 0.34, p[P.headRoll] - this.lookYaw * 0.10);
    turn(B.jaw, -clamp(p[P.jaw], 0, 1.1) * 0.62, 0, 0);
    turn(B.tongue, p[P.tongue] * (0.30 + 0.05 * Math.sin(T * 11)), 0.04 * Math.sin(T * 7) * p[P.tongue], 0);
    B.tongue.position.z = this.tongueZ + p[P.tongue] * 0.16;

    // --- tail: every link chases the previous one, so turns and beats run down it like a whip
    const wag = p[P.tailWag];
    const swingY = clamp(-this.yawRate * 0.16, -0.75, 0.75), swingP = clamp(-this.climb * 0.012, -0.25, 0.25);
    let py = 0, pp = 0;
    for (let i = 0; i < 8; i++) {
      const lag = i * 0.62;
      const ty = py + (i === 0 ? p[P.tailYaw] + swingY * 0.4 : p[P.tailCurlYaw] + p[P.tailYaw] * 0.28 + swingY * 0.12) + wag * 0.42 * Math.sin(T * 1.5 - lag) * (0.3 + i * 0.14);
      const tp = pp + (i === 0 ? p[P.tailPitch] : p[P.tailCurl] + p[P.tailPitch] * 0.12) + swingP * 0.15 + 0.02 * Math.sin(T * 1.9 - lag);
      const y = this.tailY[i].step(ty, dt), z = this.tailP[i].step(tp, dt);
      // positive tail pitch lifts the tip; the tail points along -Z, hence the signs
      turn(this.tail[i], -clamp(z - pp, -0.55, 0.55), clamp(y - py, -0.6, 0.6), 0);
      py = y; pp = z;
    }

    // --- wings
    for (let i = 0; i < 2; i++) {
      const w = this.wings[i], s = w.s, fold = p[P.foldL + i], f = clamp(fold, -0.1, 1.05), tuckRoll = smooth((f - 0.45) / 0.55);
      const flap = p[P.flapL + i];
      turnZYX(w.u, p[P.twistL + i] + tuckRoll * -0.16, s * (p[P.sweepL + i] + f * 0.80), s * (flap - tuckRoll * 0.10));
      turnZYX(w.f, 0, s * -f * 1.92, s * -p[P.flexL + i] * 0.12);
      turnZYX(w.h, 0, s * f * 1.30, s * (-p[P.flexL + i] * 0.10 + tuckRoll * 0.75));
      const flexV = this.wingV[i].step(p[P.flexL + i], dt);
      for (let j = 0; j < 4; j++) {
        const close = f * CLOSE[j] + p[P.fanL + i] * (1 - j / 3) * 0.6;
        turnZYX(w.fingers[j][0], 0, s * close, 0);
        const bend = -flexV * (0.20 + 0.05 * j) * (1 - tuckRoll * 0.8);
        // bend about the axis across the finger, inside the wing plane
        const ax = FINGER_AXIS[j];
        for (let q = 1; q < 3; q++) { const h = bend * (q === 1 ? 0.8 : 1.15) * 0.5, sn = Math.sin(h); w.fingers[j][q].quaternion.set(ax[0] * sn, 0, s * ax[1] * sn, Math.cos(h)); }
      }
      const bv = flexV * 0.62 + (flying ? 0.16 : 0) - tuckRoll * 0.05;
      if (i === 0) u.uBillow.value.x = bv; else u.uBillow.value.y = bv;
    }

    // --- legs
    for (let i = 0; i < 4; i++) {
      const c = FEET[i], ft = this.feet[i], r = this.footRest[i], tuck = clamp(p[c + 4]);
      tmpV.set(r.x + p[c], r.y + p[c + 1], r.z + p[c + 2]);
      tmpA.copy(tmpV).applyMatrix4(this.root.matrixWorld);
      if (tuck > 0) { tmpV.sub(ft.anchorRest).applyMatrix4(ft.anchor.matrixWorld); tmpA.lerp(tmpV, tuck); }
      tmpP.set(i % 2 ? -0.25 : 0.25, 0, i < 2 ? -1 : 1);
      // foot orientation: flat on the ground, or carried
      tmpQ.copy(this.root.quaternion);
      if (tuck > 0) { tmpM.extractRotation(ft.anchor.matrixWorld); tmpQ2.setFromRotationMatrix(tmpM); tmpQ.slerp(tmpQ2, tuck); }
      tmpP.applyQuaternion(tmpQ);
      tmpQ2.setFromAxisAngle(XAXIS, p[c + 3]); tmpQ.multiply(tmpQ2);
      const ws = this.root.scale.x;
      if (ft.toes) {   // hind leg: the solver aims at the ankle, which hangs behind the ball of the foot
        tmpV.copy(this.footLocal[i]).multiplyScalar(ws).applyQuaternion(tmpQ); tmpA.add(tmpV);
      }
      this.limbs[i].solve(tmpA, tmpP);
      this.limbs[i].upper.updateMatrixWorld(true);
      worldRotation(ft.paw, tmpQ);
      if (ft.toes) { ft.toes.quaternion.setFromAxisAngle(XAXIS, -p[c + 3] * 0.45); }
    }

    // --- face
    this.blinkIn -= dt; if (this.blinkIn < 0) { this.blinkIn = 1.6 + this.rnd() * 3.6; this.blinkT = 0; }
    this.blinkT += dt; const blink = this.blinkT < 0.22 ? Math.sin((this.blinkT / 0.22) * Math.PI) : 0;
    const lt = clamp(Math.max(p[P.lidT], blink), -0.1, 1), lb = clamp(Math.max(p[P.lidB], blink * 0.5), 0, 1);
    for (const l of this.lids) {
      // lid angle around the eye's right axis: up = open. The tilt around the eye's forward axis makes it angry or sad.
      tmpQ.setFromAxisAngle(l.axis, -1.02 + lt * 1.50); tmpQ2.setFromAxisAngle(l.fwd, l.s * -p[P.lidTilt] * (0.55 + 0.45 * (1 - lt)) * -1); l.t.quaternion.multiplyQuaternions(tmpQ2, tmpQ);
      tmpQ.setFromAxisAngle(l.axis, 1.02 - lb * 0.92); tmpQ2.setFromAxisAngle(l.fwd, l.s * p[P.lidTilt] * 0.2); l.b.quaternion.multiplyQuaternions(tmpQ2, tmpQ);
      const br = p[P.brow];
      turn(l.brow, 0, 0, l.s * -br * 0.32); l.brow.position.y = this.browY + br * 0.055; l.brow.position.x = l.s * (this.browX + Math.min(br, 0) * 0.05);
      turnZYX(l.frill, 0, l.s * -p[P.frill] * 0.62, l.s * p[P.frillUp] * 0.6);
    }
    const g = u.uGaze.value; g.set(this.gazeX - 0.17, this.gazeY, -this.gazeX - 0.17, this.gazeY);

    // --- shader values
    if (this.lookT !== this.lookTo) this.lookT = this.lookT < this.lookTo ? Math.min(this.lookTo, this.lookT + dt * this.lookRate) : Math.max(this.lookTo, this.lookT - dt * this.lookRate);
    this.flashV = Math.max(0, this.flashV - dt * 5.5);
    u.uTime.value = T; u.uLook.value = this.lookT; u.uPupil.value = clamp(p[P.pupil]); u.uHeat.value = Math.max(0, p[P.heat]); u.uFire.value.set(Math.max(0, p[P.fire]), p[P.fireY]); u.uFlash.value = this.flashV * this.flashV * 1.6;

    this.root.updateMatrixWorld(true);
    const ws = this.root.matrixWorld.getMaxScaleOnAxis();
    for (const h of this.spheres) { h.s.position.copy(h.off).applyMatrix4(h.bone.matrixWorld); h.s.radius = h.r * ws; }
  }
}

/** How far each finger turns to close the fan. */
const CLOSE = [1.22, 0.74, 0.26, -0.12];
/** Unit axis across each finger in the wing plane (x, z), left wing. */
const FINGER_AXIS = [[0.2, 0.98], [0.66, 0.75], [0.93, 0.38], [1, -0.05]] as const;
const XAXIS = new THREE.Vector3(1, 0, 0);
const tmpV = new THREE.Vector3(), tmpA = new THREE.Vector3(), tmpP = new THREE.Vector3(), tmpE = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpM = new THREE.Matrix4();

export function createDragon(o: DragonOptions = {}): Dragon {
  if (!file || !textures) throw new Error('call loadDragon() first');
  return new Dragon(file, textures, o);
}
