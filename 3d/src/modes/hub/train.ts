// The New Year train that never stops. Every wagon is solid: jump on and ride round the square.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { RAPIER, type Mover } from '../../core/physics';
import type { CharacterMotor } from '../../game/motor';
import { heightAt } from './terrain';
import { RAIL } from './layout';

const K = 4.6, SPEED = 5.4;
const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), _s = new THREE.Vector3(1, 1, 1);

export class Train {
  private readonly curve: THREE.CatmullRomCurve3; private readonly length: number;
  private readonly cars: { mover: Mover; back: number }[] = [];
  private s = 0; private honk = 0;
  readonly chimney = new THREE.Vector3(); readonly front = new THREE.Vector3(); readonly dir = new THREE.Vector3();
  constructor(private readonly ctx: Ctx) {
    const flat = new THREE.CatmullRomCurve3(RAIL.map((p) => new THREE.Vector3(p.x, 0, p.z)), true, 'centripetal');
    // The bed follows the ground, but evenly: no roller coaster.
    let ys = Array.from({ length: 90 }, (_, i) => { flat.getPointAt(i / 90, _p); return heightAt(_p.x, _p.z); });
    for (let r = 0; r < 6; r++) ys = ys.map((y, i) => (ys[(i + 89) % 90] + y * 2 + ys[(i + 1) % 90]) / 4);
    this.curve = new THREE.CatmullRomCurve3(ys.map((y, i) => { flat.getPointAt(i / 90, _p); return new THREE.Vector3(_p.x, Math.max(y, heightAt(_p.x, _p.z)) + 0.1, _p.z); }), true);
    this.length = this.curve.getLength(); this.buildTrack();
    let back = 0;
    for (const name of ['train_locomotive', 'train_tender_coal', 'train_wagon', 'train_tender_presents_A', 'train_wagon', 'train_tender_presents_B']) {
      const part = ctx.assets.part(name), holder = new THREE.Group(), o = ctx.assets.model(name), len = part.size.z * K;
      o.scale.setScalar(K); holder.add(o); holder.traverse((m) => { m.castShadow = true; m.receiveShadow = true; }); ctx.scene.add(holder);
      back += len / 2;
      const h = part.size.y * K, low = name === 'train_wagon' ? h * 0.92 : h * 0.72;
      this.cars.push({ mover: ctx.physics.mover(holder, { x: 0, y: -20, z: 0 }, [RAPIER.ColliderDesc.cuboid(part.size.x * K * 0.5, low / 2, len * 0.48).setTranslation(0, low / 2, 0)], { tag: { surface: 'wood', noGrab: false } }), back });
      back += len / 2 + 0.25;
    }
    this.place(true);
  }
  private buildTrack(): void {
    const n = Math.round(this.length / 1.05), wood = new THREE.MeshStandardMaterial({ color: 0x6b452b, roughness: 0.9 }), iron = new THREE.MeshStandardMaterial({ color: 0x8d8f96, roughness: 0.35, metalness: 0.8 });
    const ties = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.16, 0.42), wood, n); ties.receiveShadow = true; ties.castShadow = true;
    for (let i = 0; i < n; i++) { this.at((i / n) * this.length, _p, _q); _m.compose(_p.setY(_p.y - 0.02), _q, _s); ties.setMatrixAt(i, _m); }
    this.ctx.scene.add(ties);
    for (const side of [-0.72, 0.72]) {
      const N = 260, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        this.at(((i % N) / N) * this.length, _p, _q); _a.set(1, 0, 0).applyQuaternion(_q);
        for (const [x, y] of [[-0.07, 0.06], [-0.07, 0.24], [0.07, 0.24], [0.07, 0.06]]) pos.push(_p.x + _a.x * (side + x), _p.y + y, _p.z + _a.z * (side + x));
        if (i < N) for (let k = 0; k < 3; k++) { const v = i * 4 + k; idx.push(v, v + 1, v + 4, v + 1, v + 5, v + 4); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const rail = new THREE.Mesh(g, iron); (rail.material as THREE.Material).side = THREE.DoubleSide; rail.receiveShadow = true; this.ctx.scene.add(rail);
    }
  }
  private at(s: number, p: THREE.Vector3, q: THREE.Quaternion): void {
    const u = (((s / this.length) % 1) + 1) % 1; this.curve.getPointAt(u, p); this.curve.getTangentAt(u, _b);
    _m.lookAt(_b, _a.set(0, 0, 0), UP); q.setFromRotationMatrix(_m);
  }
  private place(jump: boolean): void {
    for (const c of this.cars) { this.at(this.s - c.back, _p, _q); _p.y += 0.24; if (jump) c.mover.teleport(_p, _q); else c.mover.moveTo(_p, _q); }
    const lead = this.cars[0].mover; this.dir.set(0, 0, 1).applyQuaternion(lead.quat); this.front.copy(lead.pos).addScaledVector(this.dir, 2.2); this.chimney.copy(lead.pos).addScaledVector(this.dir, 1.15); this.chimney.y += 2.9;
  }
  /** Before the characters move. Whoever stands in the way gets a friendly shove. */
  step(dt: number, motors: readonly CharacterMotor[]): void {
    this.s += SPEED * dt; this.place(false); this.honk -= dt;
    for (const m of motors) {
      const dx = m.pos.x - this.front.x, dz = m.pos.z - this.front.z, along = dx * this.dir.x + dz * this.dir.z, side = dx * this.dir.z - dz * this.dir.x;
      if (along > -1 && along < 9 && Math.abs(side) < 1.6 && this.honk <= 0) { this.honk = 4; this.ctx.audio.sfx('bell', { at: this.front }); }
      if (along > -0.6 && along < 1 && Math.abs(side) < 1.45 && m.pos.y < this.front.y + 2 && m.state !== 'off') { const w = side >= 0 ? 1 : -1; m.knock((this.dir.x + this.dir.z * w) * 9, 9, (this.dir.z - this.dir.x * w) * 9, 0.35); this.ctx.audio.sfx('hit', { at: m.pos }); }
    }
  }
  get lead(): THREE.Vector3 { return this.cars[0].mover.pos; }
}
