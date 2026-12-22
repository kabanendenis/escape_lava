// Skeleton and pose helpers shared by the creatures. Every bone rests axis-aligned, so a bone's
// quaternion is simply "how far it turned from the rest pose". Nothing here allocates after construction.
import * as THREE from 'three';
import type { BoneDef, CreatureFile } from './load';

export interface HitSphere { readonly name: string; readonly position: THREE.Vector3; radius: number }

export class Rig {
  readonly bones: THREE.Bone[] = [];
  readonly skeleton: THREE.Skeleton;
  readonly rest: THREE.Vector3[] = [];
  private readonly index = new Map<string, number>();

  constructor(file: CreatureFile, root: THREE.Object3D) {
    const inv: THREE.Matrix4[] = [];
    file.bones.forEach((d: BoneDef, i) => {
      const b = new THREE.Bone(); b.name = d.name;
      const p = new THREE.Vector3(...d.pos);
      this.rest.push(p); this.index.set(d.name, i); this.bones.push(b);
      b.position.copy(p);
      if (d.parent >= 0) { b.position.sub(this.rest[d.parent]); this.bones[d.parent].add(b); } else root.add(b);
      inv.push(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    });
    this.skeleton = new THREE.Skeleton(this.bones, inv);
  }

  id(name: string): number { const i = this.index.get(name); if (i === undefined) throw new Error(`no bone ${name}`); return i; }
  bone(name: string): THREE.Bone { return this.bones[this.id(name)]; }
  has(name: string): boolean { return this.index.has(name); }

  /** Adds an Object3D at an absolute rest position, carried by a bone. */
  socket(name: string, bone: string, at: ArrayLike<number>): THREE.Object3D {
    const o = new THREE.Object3D(); o.name = name;
    o.position.set(at[0], at[1], at[2]).sub(this.rest[this.id(bone)]);
    this.bone(bone).add(o);
    return o;
  }

  mesh(geometry: THREE.BufferGeometry, material: THREE.Material, root: THREE.Object3D, radius: number, centerY: number): THREE.SkinnedMesh {
    const m = new THREE.SkinnedMesh(geometry, material);
    // attached mode with an identity bind: vertices are in the creature's own space
    m.bind(this.skeleton, new THREE.Matrix4());
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, centerY, 0), radius);
    m.boundingBox = new THREE.Box3(new THREE.Vector3(-radius, centerY - radius, -radius), new THREE.Vector3(radius, centerY + radius, radius));
    root.add(m);
    return m;
  }
}

/** yaw (turn left +), pitch (nose up +), roll (left side up +), applied roll first. */
export function turn(b: THREE.Object3D, pitch: number, yaw: number, roll: number): void {
  const cx = Math.cos(-pitch / 2), sx = Math.sin(-pitch / 2), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cz = Math.cos(roll / 2), sz = Math.sin(roll / 2);
  // q = Ry * Rx * Rz
  b.quaternion.set(sx * cy * cz + cx * sy * sz, cx * sy * cz - sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz);
}

/** Roll about Z outermost, then yaw, then twist about X: for wings and arms that hang off the side. */
export function turnZYX(b: THREE.Object3D, twist: number, yaw: number, roll: number): void {
  const cx = Math.cos(twist / 2), sx = Math.sin(twist / 2), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cz = Math.cos(roll / 2), sz = Math.sin(roll / 2);
  // q = Rz * Ry * Rx
  b.quaternion.set(sx * cy * cz - cx * sy * sz, cx * sy * cz + sx * cy * sz, cx * cy * sz - sx * sy * cz, cx * cy * cz + sx * sy * sz);
}

/**
 * Inertial blending: when the target pose jumps, the difference is remembered and melts away,
 * so any state can cut to any other and only one state is ever evaluated.
 */
export class PoseMixer {
  readonly out: Float32Array;
  private readonly off: Float32Array;
  private pending = -1;
  private t = 1;
  private dur = 1;
  constructor(n: number) { this.out = new Float32Array(n); this.off = new Float32Array(n); }
  start(seconds: number): void { this.pending = Math.max(seconds, 0.001); }
  apply(pose: Float32Array, dt: number): Float32Array {
    const { out, off } = this, n = out.length;
    if (this.pending > 0) {
      for (let i = 0; i < n; i++) off[i] = out[i] - pose[i];
      this.dur = this.pending; this.pending = -1; this.t = 0;
    }
    if (this.t < this.dur) {
      this.t += dt;
      const x = Math.min(this.t / this.dur, 1);
      // eases out of the old pose, slips 4 % past the new one, settles
      const w = (1 - x) * (1 - x) * (1 + 2 * x) - 0.55 * x * x * x * (1 - x);
      for (let i = 0; i < n; i++) out[i] = pose[i] + off[i] * w;
    } else out.set(pose);
    return out;
  }
  snap(): void { this.pending = -1; this.t = this.dur; }
}

/** One damped spring value. */
export class Spring {
  x = 0; v = 0;
  constructor(public stiffness = 80, public damping = 12) {}
  step(target: number, dt: number): number {
    // semi-implicit, stable for the frame times we allow (dt is capped by the caller)
    this.v += ((target - this.x) * this.stiffness - this.v * this.damping) * dt;
    this.x += this.v * dt;
    return this.x;
  }
  set(x: number): void { this.x = x; this.v = 0; }
}

// ---- timing curves, all plain functions of numbers
const s01 = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** 0 before a, 1 after b. */
export const ramp = (t: number, a: number, b: number): number => s01((t - a) / (b - a));
/** Rises a→b, holds, falls c→d. */
export const hump = (t: number, a: number, b: number, c: number, d: number): number => ramp(t, a, b) * (1 - ramp(t, c, d));
/** Fast start, soft landing. */
export const snapIn = (t: number, a: number, b: number): number => { const x = Math.min(Math.max((t - a) / (b - a), 0), 1); return 1 - (1 - x) * (1 - x) * (1 - x); };
/** Slow start, hits hard at b. */
export const fall = (t: number, a: number, b: number): number => { const x = Math.min(Math.max((t - a) / (b - a), 0), 1); return x * x * x; };
/** A ringing kick that starts at a: 0 → peak → dies out. */
export const ring = (t: number, a: number, freq: number, decay: number): number => (t < a ? 0 : Math.exp(-(t - a) * decay) * Math.sin((t - a) * freq));
/** Smooth pseudo-random wobble in -1..1. */
export const wobble = (t: number, k: number): number => (Math.sin(t * 1.0 + k * 1.7) + Math.sin(t * 2.31 + k * 4.1) * 0.6 + Math.sin(t * 0.53 + k * 2.9) * 0.8) / 2.4;

// ---- two-bone IK
const vA = new THREE.Vector3(), vP = new THREE.Vector3(), vK = new THREE.Vector3(), vN = new THREE.Vector3(), vU = new THREE.Vector3(), vL = new THREE.Vector3();
const qPar = new THREE.Quaternion(), qInv = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), sc = new THREE.Vector3();

export class Limb {
  private readonly l1: number; private readonly l2: number;
  private readonly restInv = new THREE.Matrix4();
  private readonly d2 = new THREE.Vector3();
  private readonly n0 = new THREE.Vector3();
  /** Rest directions: upper → mid → end must not be a straight line; the rest bend decides which way the joint folds. */
  constructor(readonly upper: THREE.Bone, readonly mid: THREE.Bone, end: THREE.Vector3Like) {
    const a = mid.position.clone(), b = new THREE.Vector3().copy(end);
    this.l1 = a.length(); this.l2 = b.length();
    this.d2.copy(b).normalize();
    this.n0.crossVectors(a, b).normalize();
    const x = a.clone().normalize(), z = new THREE.Vector3().crossVectors(x, this.n0);
    this.restInv.makeBasis(x, this.n0, z).transpose();
  }

  /** target and pole direction in world space. The parent's matrixWorld must be current. stretch limits how straight the limb gets. */
  solve(target: THREE.Vector3, pole: THREE.Vector3, stretch = 0.985): void {
    const parent = this.upper.parent!;
    parent.matrixWorld.decompose(vA, qPar, sc);
    qInv.copy(qPar).invert();
    vA.copy(this.upper.position).applyMatrix4(parent.matrixWorld);
    const s = sc.x;
    vP.copy(target).sub(vA).applyQuaternion(qInv).divideScalar(s);
    vU.copy(pole).applyQuaternion(qInv);
    const max = (this.l1 + this.l2) * stretch, min = Math.abs(this.l1 - this.l2) * 1.05 + 0.02;
    let d = vP.length() || 1e-5;
    vP.multiplyScalar(1 / d);
    d = Math.min(Math.max(d, min), max);
    // knee: along the line to the target, pushed toward the pole
    const x = (this.l1 * this.l1 - this.l2 * this.l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(this.l1 * this.l1 - x * x, 0));
    vU.addScaledVector(vP, -vU.dot(vP));
    if (vU.lengthSq() < 1e-8) vU.set(0, 0, 1);
    vU.normalize();
    vK.copy(vP).multiplyScalar(x).addScaledVector(vU, h);
    vL.copy(vP).multiplyScalar(d).sub(vK).normalize();       // lower limb direction
    vK.normalize();
    vN.crossVectors(vK, vL);
    if (vN.lengthSq() < 1e-8) vN.crossVectors(vU, vP);
    vN.normalize();
    vU.crossVectors(vK, vN);
    m1.makeBasis(vK, vN, vU).multiply(this.restInv);
    this.upper.quaternion.setFromRotationMatrix(m1);
    qInv.copy(this.upper.quaternion).invert();
    vL.applyQuaternion(qInv);
    this.mid.quaternion.setFromUnitVectors(this.d2, vL);
  }
}

/** Gives a bone an exact world rotation. The parent's matrixWorld must be current. */
export function worldRotation(b: THREE.Object3D, q: THREE.Quaternion): void {
  m2.extractRotation(b.parent!.matrixWorld);
  qPar.setFromRotationMatrix(m2).invert();
  b.quaternion.copy(qPar).multiply(q);
}
