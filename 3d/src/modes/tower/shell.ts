// The body of the tower: storeys of giant masonry, halls you fly through, the cellar walls of the first chapter, rocks in the lava.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import type { Rng } from '../../core/math';
import type { RAPIER } from '../../core/physics';
import { CORE, type Placed } from './build';
import type { Theme } from './theme';
import { fuse, mat, mesh, rod, boxGeo } from './props';

const _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
export interface Storey { group: THREE.Group; y0: number; y1: number; sides: THREE.Object3D[]; colliders: RAPIER.Collider[]; geometries: THREE.BufferGeometry[]; /** falling: speed of tilt, for finales */ fall: number; axis: number; outer: boolean }

export class Shell {
  readonly root = new THREE.Group(); readonly storeys: Storey[] = [];
  private top = 0; private outerTop = 0;
  constructor(private readonly ctx: Ctx, private readonly theme: Theme, private readonly rng: Rng, from: number, /** headless runs need only the colliders */ private readonly bare = false) { ctx.scene.add(this.root); this.top = this.outerTop = from; }

  private storey(y0: number, y1: number, outer = false): Storey { const s: Storey = { group: new THREE.Group(), y0, y1, sides: [], colliders: [], geometries: [], fall: 0, axis: 0, outer }; s.group.position.y = y0; this.root.add(s.group); this.storeys.push(s); return s; }
  private bake(s: Storey, items: Placed[], parent: THREE.Object3D, cast: boolean): void { for (const m of this.ctx.assets.merged(items)) { m.castShadow = cast; s.geometries.push(m.geometry); parent.add(m); } }

  /** Masonry from where the last piece ended up to y. */
  solid(y: number): void {
    while (y - this.top > 0.5) {
      const left = y - this.top, h = left > 26 ? 16 : left; const s = this.storey(this.top, this.top + h); s.colliders.push(this.ctx.physics.box({ x: 0, y: this.top + h / 2, z: 0 }, { x: CORE * 2, y: h, z: CORE * 2 }, undefined, { surface: 'stone', noGrab: true }));
      this.top += h; if (!this.bare) this.walls(s, h);
    }
  }
  private walls(s: Storey, h: number): void {
    const rows = Math.max(1, Math.round(h / 8)), rh = h / rows, items: Placed[][] = [[], [], [], []], glow: [number, number, number, number][] = [];
    for (let side = 0; side < 4; side++) for (let r = 0; r < rows; r++) for (let i = -1; i <= 1; i++) {
      const name = this.rng.pick(this.theme.panels), a = (side * Math.PI) / 2; _q.setFromAxisAngle(Y, a);
      _p.set(i * 8, r * rh, CORE - 1).applyQuaternion(_q); items[side].push({ name, matrix: new THREE.Matrix4().compose(_p, _q, _s.set(2.02, rh / 4, 2)) });
      if (this.theme.lit.has(name)) glow.push([i * 8, r * rh + rh * 0.5, side, rh]);
    }
    for (let c = 0; c < 4; c++) for (let r = 0; r < rows; r++) { const a = (c * Math.PI) / 2; _q.setFromAxisAngle(Y, a); _p.set(CORE - 1.1, r * rh, CORE - 1.1).applyQuaternion(_q); items[c].push({ name: 'pillar', matrix: new THREE.Matrix4().compose(_p, _q, _s.set(2.1, rh / 4, 2.1)) }); }
    for (let side = 0; side < 4; side++) {
      const g = new THREE.Group(); g.userData.n = new THREE.Vector3(Math.sin((side * Math.PI) / 2), 0, Math.cos((side * Math.PI) / 2)); this.bake(s, items[side], g, false); s.sides.push(g); s.group.add(g);
      const panes = new THREE.Group(); g.add(panes);
      for (const [x, y, sd, r] of glow) if (sd === side) { const m = mesh(boxGeo(6.6, 5.6, 0.1), 'warm'); m.scale.y = r / 8; _q.setFromAxisAngle(Y, (side * Math.PI) / 2); m.position.set(x, y, CORE - 1.9).applyQuaternion(_q); m.quaternion.copy(_q); panes.add(m); }
      fuse(panes, null); for (const c of panes.children) if (!(c as THREE.Mesh).geometry.userData.shared) s.geometries.push((c as THREE.Mesh).geometry);
    }
    // One plain box throws the shadow for all of it, and hides the inside.
    const core = new THREE.Mesh(boxGeo(1, 1, 1), mat('dark')); core.scale.set(CORE * 2 - 4.2, h, CORE * 2 - 4.2); core.position.y = h / 2; core.castShadow = true; s.group.add(core);
  }
  /** Open storey on four piers. */
  hall(y0: number, y1: number): void {
    this.solid(y0); const h = y1 - y0, s = this.storey(y0, y1), ph = this.ctx.physics; this.top = y1;
    s.colliders.push(ph.box({ x: 0, y: y0 - 0.25, z: 0 }, { x: CORE * 2, y: 0.5, z: CORE * 2 }, undefined, { surface: 'stone' }));
    for (const x of [-1, 1]) for (const z of [-1, 1]) s.colliders.push(ph.box({ x: x * (CORE - 2), y: y0 + h / 2, z: z * (CORE - 2) }, { x: 4, y: h, z: 4 }, undefined, { surface: 'stone', noGrab: true }));
    if (this.bare) return;
    const items: Placed[] = [], add = (name: string, x: number, y: number, z: number, r: number, sx: number, sy = sx, sz = sx): void => { items.push({ name, matrix: new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromAxisAngle(Y, r), _s.set(sx, sy, sz)) }); };
    for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) add('floor_tile_large', -CORE + 2.17 + i * 4.33, 0, -CORE + 2.17 + j * 4.33, ((i + j * 3) % 4) * (Math.PI / 2), 1.083, 1, 1.083);
    for (const x of [-1, 1]) for (const z of [-1, 1]) { add('pillar_decorated', x * (CORE - 2), 0, z * (CORE - 2), x > 0 ? 0 : Math.PI, 2.5, h / 4, 2.5); add('column', x * (CORE - 7), 0, z * (CORE - 7), 0, 1.6); }
    for (let side = 0; side < 4; side++) { const a = (side * Math.PI) / 2; _q.setFromAxisAngle(Y, a); for (const i of [-1, 0, 1]) { _p.set(i * 6, h - 4.8, CORE - 1).applyQuaternion(_q); add('arch', _p.x, _p.y, _p.z, a, 1.46, 1.1, 2); } _p.set(0, 0, CORE - 0.7).applyQuaternion(_q); add('banner_triple_red', _p.x * 0.55, h - 5, _p.z * 0.55, a, 1.5); }
    this.bake(s, items, s.group, true);
    const lid = new THREE.Mesh(boxGeo(1, 1, 1), mat('dark')); lid.scale.set(CORE * 2 - 0.3, 0.6, CORE * 2 - 0.3); lid.position.y = h - 0.3; lid.castShadow = true; s.group.add(lid);
    for (const [x, z] of [[0, 0], [5.5, -5.5], [-5.5, 5.5]]) { const r = rod(3, 0.07); r.position.set(x, h - 2, z); s.group.add(r); const l = this.ctx.assets.model('lantern_hanging'); l.scale.setScalar(2.2); l.position.set(x, h - 3.4, z); s.group.add(l); }
  }
  /** Cellar only: colossal walls all round. */
  outer(y: number): void {
    while (!this.bare && this.outerTop < y) {
      const s = this.storey(this.outerTop, this.outerTop + 16, true), R = 40; this.outerTop += 16;
      for (let side = 0; side < 4; side++) { const items: Placed[] = [], a = (side * Math.PI) / 2; _q.setFromAxisAngle(Y, a); for (let i = 0; i < 5; i++) { _p.set(-32 + i * 16, 0, R).applyQuaternion(_q); items.push({ name: this.rng.pick(['wall', 'wall', 'wall_pillar', 'wall_arched', 'wall_broken', 'wall_gated']), matrix: new THREE.Matrix4().compose(_p, _q, _s.set(4.02, 4, 4)) }); } this.bake(s, items, s.group, false);
        const back = new THREE.Mesh(boxGeo(1, 1, 1), mat('dark')); back.scale.set(84, 16, 1); _p.set(0, 8, R + 2).applyQuaternion(_q); back.position.copy(_p); back.quaternion.copy(_q); s.group.add(back); }
      for (const [x, z, w, l] of [[0, R - 0.5, 82, 3], [0, -R + 0.5, 82, 3], [R - 0.5, 0, 3, 82], [-R + 0.5, 0, 3, 82]]) s.colliders.push(this.ctx.physics.box({ x, y: s.y0 + 8, z }, { x: w, y: 16, z: l }, undefined, { surface: 'stone', noGrab: true }));
    }
  }
  /** Towers of rock around, some higher than you can see at first. */
  rocks(n: number, height: number): void {
    if (this.bare) return; const names = ['Rock_1_J', 'Rock_1_K', 'Rock_1_N', 'Rock_1_Q', 'Rock_1_O'], m = new THREE.Matrix4();
    for (const [k, name] of names.entries()) { const c = Math.ceil(n / names.length), mesh = this.ctx.assets.instanced(name, c); for (let i = 0; i < c; i++) { const a = ((i + k / names.length) / c) * Math.PI * 2 + this.rng.range(-0.2, 0.2), r = this.rng.range(75, 190), h = this.rng.range(0.25, 0.95) * height * (0.6 + r / 300); m.compose(_p.set(Math.sin(a) * r, -24, Math.cos(a) * r), _q.setFromAxisAngle(Y, this.rng.range(0, 6)), _s.set(this.rng.range(5, 11), (h + 24) / 4, this.rng.range(5, 11))); mesh.setMatrixAt(i, m); } mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.castShadow = false; this.root.add(mesh); }
  }

  /** Only what somebody can see is drawn. */
  update(dt: number, eyes: readonly THREE.Vector3[], lava: number): void {
    for (const s of this.storeys) {
      if (s.fall > 0) { s.fall += dt * (0.5 + s.fall * 1.4); s.group.rotation.set(Math.cos(s.axis) * s.fall * 0.12, 0, Math.sin(s.axis) * s.fall * 0.12); s.group.position.y = s.y0 - s.fall * s.fall * 1.6; }
      let near = false; for (const e of eyes) if (s.y1 > e.y - 52 && s.y0 < e.y + 62) near = true; s.group.visible = near && s.group.position.y + (s.y1 - s.y0) > lava - 1; if (!s.group.visible) continue;
      for (const g of s.sides) { const n = g.userData.n as THREE.Vector3; let seen = s.fall > 0; for (const e of eyes) if (e.x * n.x + e.z * n.z > CORE - 1) seen = true; g.visible = seen; }
    }
  }
  /** Everything below y leans over and sinks. */
  collapse(y: number, axis: number): void { for (const s of this.storeys) if (!s.outer && s.y1 <= y && s.fall === 0) { s.fall = 0.02; s.axis = axis + (s.y0 % 3) * 0.3; } }
  forget(y: number): void { for (let i = this.storeys.length - 1; i >= 0; i--) { const s = this.storeys[i]; if (s.y1 > y) continue; for (const c of s.colliders) this.ctx.physics.remove(c); for (const g of s.geometries) g.dispose(); s.group.removeFromParent(); this.storeys.splice(i, 1); } }
}
