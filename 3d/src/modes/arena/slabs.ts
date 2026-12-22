// Pieces of floor that can crack, glow, fall and come back. One draw call per shape, a collider per piece.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { RAPIER, type Mover, type Tag } from '../../core/physics';

export interface Slab {
  mover: Mover; home: THREE.Vector3; turn: number; state: 'solid' | 'doomed' | 'gone'; t: number; delay: number; tag: Tag;
  /** Middle of the walking surface, world. */ mid: THREE.Vector3; heat: number; dip: number;
}
const Y = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _one = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();

export class Slabs {
  readonly list: Slab[] = []; readonly mesh: THREE.InstancedMesh; private dirty = true;
  constructor(private readonly ctx: Ctx, geometry: THREE.BufferGeometry, material: THREE.Material, places: { x: number; y: number; z: number; turn?: number }[], shape: () => RAPIER.ColliderDesc, mid: { x: number; y: number; z: number }, tag: Tag) {
    this.mesh = new THREE.InstancedMesh(geometry, material, places.length); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; ctx.scene.add(this.mesh);
    places.forEach((p, i) => {
      const turn = p.turn ?? 0, quat = new THREE.Quaternion().setFromAxisAngle(Y, turn), t: Tag = { ...tag };
      const mover = ctx.physics.mover(null, p, [shape()], { quat, tag: t }), s: Slab = { mover, home: new THREE.Vector3(p.x, p.y, p.z), turn, state: 'solid', t: 0, delay: 1.4, tag: ctx.physics.tagOf(mover.colliders[0])!, mid: new THREE.Vector3(mid.x, mid.y, mid.z).applyQuaternion(quat).add(new THREE.Vector3(p.x, p.y, p.z)), heat: 0, dip: 0 };
      s.tag.data = s; this.list.push(s); this.mesh.setColorAt(i, _c.setRGB(1, 1, 1));
    });
  }
  /** Shakes and glows for `delay` seconds, then falls. */
  doom(i: number, delay = 1.4): boolean {
    const s = this.list[i]; if (!s || s.state !== 'solid') return false;
    s.state = 'doomed'; s.t = 0; s.delay = delay; this.ctx.audio.sfx('crumble', { at: s.mid, jitter: 0.12 }); this.ctx.fx.burst('dust', s.mid); return true;
  }
  step(dt: number): void {
    for (const s of this.list) {
      if (s.state === 'solid') { if (s.dip > 0) { s.dip = Math.max(0, s.dip - dt * 3); s.mover.moveTo(_p.copy(s.home).setY(s.home.y - Math.sin(s.dip * Math.PI) * 0.16)); this.dirty = true; } continue; }
      s.t += dt; this.dirty = true;
      if (s.state === 'doomed') {
        s.heat = Math.min(1, s.t / s.delay); s.mover.moveTo(_p.copy(s.home).setY(s.home.y - s.heat * 0.12));
        if (s.t >= s.delay) { s.state = 'gone'; s.t = 0; for (const c of s.mover.colliders) c.setEnabled(false); this.ctx.fx.burst('debris', s.mid); this.ctx.audio.sfx('break_block', { at: s.mid, jitter: 0.1, pitch: 0.8 }); }
      }
    }
  }
  /** Everything solid again. */
  reset(): void { for (const s of this.list) { s.state = 'solid'; s.t = s.heat = s.dip = 0; s.mover.teleport(s.home); for (const c of s.mover.colliders) c.setEnabled(true); } this.dirty = true; }
  draw(time: number): void {
    if (!this.dirty) return; this.dirty = false;
    for (let i = 0; i < this.list.length; i++) {
      const s = this.list[i]; let k = 1; _p.copy(s.mover.pos); _q.setFromAxisAngle(Y, s.turn);
      if (s.state === 'doomed') { const a = 0.03 + s.heat * 0.06; _p.x += Math.sin(time * 61 + i) * a; _p.z += Math.cos(time * 53 + i * 2) * a; _p.y += Math.sin(time * 71 + i) * a * 0.5; }
      if (s.state === 'gone') { _p.y -= 15 * s.t * s.t; _q.multiply(_qt.setFromEuler(_e.set(s.t * (0.5 + (i % 3) * 0.4), 0, s.t * (0.7 - (i % 4) * 0.35)))); if (s.t > 1.6) k = 0; }
      this.mesh.setMatrixAt(i, _m.compose(_p, _q, k ? _one : _zero));
      this.mesh.setColorAt(i, _c.setRGB(1 + s.heat * 2.4, 1 - s.heat * 0.1, 1 - s.heat * 0.55));
    }
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
}
const _qt = new THREE.Quaternion(), _zero = new THREE.Vector3(0, 0, 0);
