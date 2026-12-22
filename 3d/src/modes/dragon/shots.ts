// Things in the air: her fireballs (they fall on a mark), and ice that flies at her (from a ballista or a hand).
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import type { Emitter } from '../../fx/fx';
import { boulderGeometry } from '../../creatures/magnus';
import type { Mark, Marks } from './marks';

export type ShotKind = 'fire' | 'rock' | 'ice' | 'spark';
interface Shot { kind: ShotKind; on: boolean; t: number; T: number; from: THREE.Vector3; to: THREE.Vector3; pos: THREE.Vector3; prev: THREE.Vector3; arc: number; r: number; mark: Mark | null; aim: (() => THREE.Vector3) | null; by: number; mesh: THREE.Mesh; em: Emitter }
const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Shots {
  private readonly pool: Shot[] = [];
  /** A ball came down. */
  onLand: ((pos: THREE.Vector3, r: number, kind: ShotKind) => void) | null = null;
  /** Ice reached the target it was aimed at. */
  onHit: ((pos: THREE.Vector3, by: number, kind: ShotKind) => void) | null = null;
  constructor(private readonly ctx: Ctx, private readonly marks: Marks, ice: { geo: THREE.BufferGeometry; mat: THREE.Material }, private readonly fireN = 10, private readonly iceN = 6) {
    const ball = boulderGeometry(1), hot = new THREE.MeshStandardMaterial({ color: '#3a1a10', emissive: '#ff6414', emissiveIntensity: 3.2, roughness: 1, flatShading: true }), rock = new THREE.MeshStandardMaterial({ color: '#4a3a36', emissive: '#ff4a10', emissiveIntensity: 0.35, roughness: 1, flatShading: true });
    for (let i = 0; i < fireN + iceN; i++) {
      const cold = i >= fireN, mesh = new THREE.Mesh(cold ? ice.geo : ball, cold ? ice.mat : hot); mesh.visible = false; mesh.castShadow = true; mesh.userData.rock = rock; mesh.userData.hot = hot; ctx.scene.add(mesh);
      const em = ctx.fx.emitter(cold ? 'ice_trail' : 'fire', { scale: cold ? 1.1 : 1 }); em.active = false;
      this.pool.push({ kind: cold ? 'ice' : 'fire', on: false, t: 0, T: 1, from: new THREE.Vector3(), to: new THREE.Vector3(), pos: new THREE.Vector3(), prev: new THREE.Vector3(), arc: 0, r: 1, mark: null, aim: null, by: 0, mesh, em });
    }
  }
  private take(cold: boolean): Shot { const a = cold ? this.fireN : 0, b = cold ? this.pool.length : this.fireN; for (let i = a; i < b; i++) if (!this.pool[i].on) return this.pool[i]; const s = this.pool[a]; this.end(s); return s; }
  private end(s: Shot): void { s.on = false; s.mesh.visible = false; s.em.active = false; this.marks.drop(s.mark); s.mark = null; }
  /** Falls on `to` after T seconds; the mark is there from the first moment. */
  lob(from: THREE.Vector3, to: THREE.Vector3, T: number, r = 2.6, size = 0.75, arc = 6, kind: ShotKind = 'fire'): void {
    const s = this.take(false); s.kind = kind; s.on = true; s.t = 0; s.T = T; s.from.copy(from); s.to.copy(to); s.pos.copy(from); s.prev.copy(from); s.arc = arc; s.r = r; s.aim = null; s.mesh.visible = true; s.mesh.scale.setScalar(size); s.mesh.material = kind === 'rock' ? s.mesh.userData.rock : s.mesh.userData.hot;
    s.em.active = true; s.em.scale = size * 1.7; s.em.rate = 0.9; s.mark = this.marks.take('disc', to.x, to.y, to.z, r);
  }
  /** Ice that finds its way. */
  throwAt(from: THREE.Vector3, aim: () => THREE.Vector3, by: number, speed = 62, size = 1): void {
    const s = this.take(true); s.kind = 'ice'; s.on = true; s.t = 0; s.from.copy(from); s.pos.copy(from); s.prev.copy(from); s.aim = aim; s.by = by; s.r = 1; s.T = Math.max(0.22, from.distanceTo(aim()) / speed); s.arc = 1.6; s.mesh.visible = true; s.mesh.scale.set(0.5 * size, 0.5 * size, 1.5 * size); s.em.active = true; s.em.scale = 1.2 * size;
  }
  clear(): void { for (const s of this.pool) if (s.on) this.end(s); }
  step(dt: number): void {
    for (const s of this.pool) {
      if (!s.on) continue;
      s.t += dt; s.prev.copy(s.pos); const k = Math.min(1, s.t / s.T); if (s.aim) s.to.copy(s.aim());
      s.pos.lerpVectors(s.from, s.to, k); s.pos.y += Math.sin(k * Math.PI) * s.arc; if (s.mark) s.mark.k = k;
      if (k >= 1) { const cold = s.kind === 'ice'; _v.copy(s.to); this.end(s); if (cold) this.onHit?.(_v, s.by, s.kind); else this.onLand?.(_v, s.r, s.kind); }
    }
  }
  draw(dt: number, alpha: number): void {
    for (const s of this.pool) { if (!s.on) continue; s.mesh.position.lerpVectors(s.prev, s.pos, alpha); s.em.position.copy(s.mesh.position); if (s.kind === 'ice') { _w.subVectors(s.pos, s.prev); if (_w.lengthSq() > 1e-6) s.mesh.lookAt(_w.add(s.mesh.position)); } else { s.mesh.rotation.x += dt * 5; s.mesh.rotation.y += dt * 3; } }
    void this.ctx;
  }
}
