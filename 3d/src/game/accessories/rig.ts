// Everything on a hero that moves by itself: capes and scarves that hang and stream, wings, tails, orbiting stones. Driven by how the
// chest really moves through the world, so it works for players, bots, board riders and cutscenes alike. Plain springs, no allocation.
import * as THREE from 'three';
import { clamp } from '../../core/math';
import type { Joint } from './sculpt';

export type Motion =
  /** A chain hanging from its first joint. `lift` = how far speed raises it, `flutter` = how much it waves, `rest` = angle at rest. */
  | { k: 'hang'; joints: string[]; lift: number; flutter: number; rest?: number; min?: number; spread?: number; phase?: number }
  | { k: 'wing'; inner: string; outer: string; side: 1 | -1; power?: number }
  | { k: 'tail'; joints: string[] }
  | { k: 'orbit'; joint: string; speed: number; bob?: number; phase?: number }
  | { k: 'swing'; joint: string; amount: number; phase?: number };

interface Link { bone: THREE.Bone; rest: THREE.Quaternion; y: number; x: number; vx: number; z: number; vz: number }
interface Piece { m: Motion; links: Link[] }
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _d = new THREE.Vector3();

export class Rig {
  readonly bones: THREE.Bone[] = []; readonly inverses: THREE.Matrix4[] = [];
  private readonly pieces: Piece[] = [];
  private readonly last = new THREE.Vector3(); private known = false;
  /** Smoothed speed of the chest: forward, up, to the hero's left. */
  forward = 0; up = 0; side = 0; private flap = 0; private open = 0.35; private t: number;

  constructor(private readonly model: THREE.Object3D, private readonly chest: THREE.Object3D, skeleton: THREE.Skeleton, joints: readonly Joint[], motions: readonly Motion[], seed: number) {
    this.t = seed * 7.3;
    const byName = new Map<string, { bone: THREE.Object3D; inverse: THREE.Matrix4 }>(), rest = new Map<string, Link>();
    skeleton.bones.forEach((b, i) => byName.set(b.name, { bone: b, inverse: skeleton.boneInverses[i] }));
    for (const j of joints) {
      const parent = byName.get(j.parent); if (!parent) throw new Error(`wardrobe: joint "${j.name}" has no parent "${j.parent}"`);
      const bone = new THREE.Bone(), at = new THREE.Matrix4().makeTranslation(...j.at), local = new THREE.Matrix4().multiplyMatrices(parent.inverse, at), inverse = at.clone().invert();
      bone.name = j.name; local.decompose(bone.position, bone.quaternion, bone.scale); parent.bone.add(bone);
      byName.set(j.name, { bone, inverse }); this.bones.push(bone); this.inverses.push(inverse);
      rest.set(j.name, { bone, rest: bone.quaternion.clone(), y: bone.position.y, x: 0, vx: 0, z: 0, vz: 0 });
    }
    for (const m of motions) { const names = m.k === 'wing' ? [m.inner, m.outer] : 'joints' in m ? m.joints : [m.joint]; this.pieces.push({ m, links: names.map((n) => { const l = rest.get(n); if (!l) throw new Error(`wardrobe: no joint "${n}"`); return l; }) }); }
  }
  /** After a teleport: do not whip the cape through the hero. */
  settle(): void { this.known = false; }

  update(dt: number): void {
    if (!this.pieces.length || dt <= 0) return;
    this.t += dt; const t = this.t, e = this.model.matrixWorld.elements;
    _p.setFromMatrixPosition(this.chest.matrixWorld);
    if (this.known) {
      _d.subVectors(_p, this.last).divideScalar(dt); const l = _d.length(); if (l > 60) _d.set(0, 0, 0); else if (l > 26) _d.multiplyScalar(26 / l);
      const k = 1 - Math.exp(-dt * 9), s = 1 / Math.max(1e-4, Math.hypot(e[8], e[10]));
      this.forward += ((_d.x * e[8] + _d.z * e[10]) * s - this.forward) * k; this.side += ((_d.x * e[0] + _d.z * e[2]) * s - this.side) * k; this.up += (_d.y - this.up) * k;
    }
    this.known = true; this.last.copy(_p);
    const f = Math.max(0, this.forward), pace = Math.min(1, f / 9), fall = clamp(-this.up / 14), rise = clamp(this.up / 9);
    for (let i = 0; i < this.pieces.length; i++) {
      const { m, links } = this.pieces[i];
      if (m.k === 'hang') {
        const lift = clamp((f * 0.105 + fall * 1.5 - rise * 0.5) * m.lift + (m.rest ?? 0), m.min ?? 0.02, 1.9), ph = m.phase ?? 0, n = links.length, wave = m.flutter * (0.12 + pace * 0.85 + fall * 0.5);
        for (let j = 0; j < n; j++) {
          const l = links[j], w = j === 0 ? 0.55 : 0.45 / (n - 1), to = lift * w + Math.sin(t * (4 + pace * 7) - j * 1.25 + ph) * wave * 0.16 * (j ? 1 : 0.35), tz = clamp(-this.side * 0.035, -0.35, 0.35) * (j ? 0.5 : 1) + (j ? 0 : (m.spread ?? 0)) + Math.sin(t * (2.6 + pace * 5) - j * 1.1 + ph * 2) * wave * 0.09;
          const stiff = 130 - j * 14, damp = 13 - j; l.vx += ((to - l.x) * stiff - l.vx * damp) * dt; l.x += l.vx * dt; l.vz += ((tz - l.z) * stiff - l.vz * damp) * dt; l.z += l.vz * dt;
          _q.setFromEuler(_e.set(clamp(l.x, j ? -0.5 : (m.min ?? 0.02), 1.5), 0, l.z)); l.bone.quaternion.copy(l.rest).multiply(_q);
        }
      } else if (m.k === 'wing') {
        if (m.side > 0) { this.open += ((this.up > 1.2 || this.up < -1.8 ? 1 : 0.32 - pace * 0.16) - this.open) * Math.min(1, dt * 7); this.flap += dt * (2.2 + rise * 13 + fall * 2.5 + pace * 3.5); }
        const beat = Math.sin(this.flap), late = Math.sin(this.flap - 0.9), power = (0.07 + rise * 0.5 + pace * 0.06 + fall * 0.10) * (m.power ?? 1), a = links[0], b = links[1], o = this.open;
        _q.setFromEuler(_e.set(-0.1 * o, m.side * (1 - o) * 0.78, m.side * (beat * power - (1 - o) * 0.10 + o * 0.12))); a.bone.quaternion.copy(a.rest).multiply(_q);
        _q.setFromEuler(_e.set(0, m.side * (1 - o) * 0.42, m.side * (late * power * 0.8 - (1 - o) * 0.30))); b.bone.quaternion.copy(b.rest).multiply(_q);
      } else if (m.k === 'tail') {
        for (let j = 0; j < links.length; j++) { const l = links[j]; _q.setFromEuler(_e.set(clamp(pace * 0.16 - this.up * 0.018, -0.3, 0.4), 0, Math.sin(t * (2.1 + pace * 4) - j * 0.8) * (0.12 + j * 0.07))); l.bone.quaternion.copy(l.rest).multiply(_q); }
      } else if (m.k === 'orbit') {
        const l = links[0]; _q.setFromEuler(_e.set(0, t * m.speed + (m.phase ?? 0), 0)); l.bone.quaternion.copy(l.rest).multiply(_q); l.bone.position.y = l.y + Math.sin(t * 1.6 + (m.phase ?? 0)) * (m.bob ?? 0);
      } else {
        const l = links[0], to = clamp(-f * 0.03 + this.up * 0.02, -0.5, 0.4) * m.amount; l.vx += ((to - l.x) * 90 - l.vx * 6) * dt; l.x += l.vx * dt; l.vz += ((clamp(this.side * 0.05, -0.4, 0.4) * m.amount + Math.sin(t * 2.3 + (m.phase ?? 0)) * 0.05 * m.amount - l.z) * 90 - l.vz * 6) * dt; l.z += l.vz * dt;
        _q.setFromEuler(_e.set(l.x, 0, l.z)); l.bone.quaternion.copy(l.rest).multiply(_q);
      }
    }
  }
}
