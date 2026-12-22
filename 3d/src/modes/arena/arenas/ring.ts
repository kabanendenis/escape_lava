// «Турнир костей»: the old tournament ground of the skeleton king. A round stone floor over the lava, stands full of
// skeletons that have been cheering for three hundred years. On the gong the king turns his whirligig on, and then the
// outer stones start to go, one after another, until only the round shield in the middle is left.
import * as THREE from 'three';
import { RAPIER } from '../../../core/physics';
import { Character } from '../../../game/character';
import { Slabs } from '../slabs';
import { Crowd } from '../crowd';
import { circle, glow, hullPoints, join, prism, stone, wedge } from '../stone';
import { Arena, face, Hazard, type ArenaDeps } from './base';
import type { PackId } from '../../../core/assets';
import { fxOf } from '../glue';

const TAU = Math.PI * 2, R0 = 4.4, R1 = 9.4, R2 = 14.2, NA = 10, NB = 16, H = 1.7;

export class Ring extends Arena {
  readonly id = 'ring' as const; readonly env = 'sunset'; static override packs: PackId[] = ['heroes', 'skeletons', 'weapons', 'platformer', 'dungeon', 'nature'];
  private inner!: Slabs; private outer!: Slabs; private crowd: Crowd | null = null; private king!: Character; private readonly order: number[] = []; private readonly orderA: number[] = [];
  private spinner!: THREE.Group; private spin!: Hazard; private spinAngle = 0; private spinUp = 0; private readonly fires: { stop?(): void }[] = [];
  constructor(d: ArenaDeps) { super(d, 16.8); this.radius = R2; this.air = 21.5; }

  build(): void {
    const { ctx, kit, rng } = this.d; this.base = -4.6;
    this.lava = ctx.fx.createLava({ size: 320, level: this.base });
    const pave = stone('pave'), rough = stone('rough');
    const ring = (r0: number, r1: number, n: number, seed: number): Slabs => {
      const o = wedge(r0, r1, -Math.PI / n, Math.PI / n, 0.045), hull = hullPoints(o, 0, H);
      return this.slab(new Slabs(ctx, prism(o, { height: H, bevel: 0.13, taper: 0.94, torn: 0.55, uv: 0.21, polar: 8, seed }), pave, Array.from({ length: n }, (_, i) => ({ x: 0, y: 0, z: 0, turn: (i / n) * TAU })), () => RAPIER.ColliderDesc.convexHull(hull)!, { x: 0, y: 0, z: (r0 + r1) / 2 }, { surface: 'stone' }));
    };
    this.outer = ring(R1, R2, NB, 3); this.inner = ring(R0, R1, NA, 8);
    // The middle never falls: a round shield on a pillar of rock.
    const disc = new THREE.Mesh(prism(circle(R0 - 0.04, 44), { height: H, bevel: 0.14, uv: 0.17 }), pave); this.add(disc);
    this.floors.push(ctx.physics.tagOf(ctx.physics.cylinder({ x: 0, y: -H / 2, z: 0 }, R0, H, { surface: 'stone' }))!);
    this.add(new THREE.Mesh(prism(circle(R0 * 0.93, 22), { top: -H + 0.05, height: 9, taper: 1.35, torn: 0.8, uv: 0.16 }), rough));
    this.add(new THREE.Mesh(this.emblem(), stone('bone', { tint: '#f0ab45' })), false); this.add(new THREE.Mesh(prism(wedge(R0 - 0.62, R0 - 0.36, 0, TAU - 0.001, 0), { top: 0.02, height: 0.04 }), glow('#ff7a22', 1.6)), false);
    this.stands(); this.machine();
    // Order in which the stones go: opposite pairs, never the same twice.
    const a = Array.from({ length: NB / 2 }, (_, i) => i); rng.shuffle(a); for (const i of a) this.order.push(i, i + NB / 2);
    const b = Array.from({ length: NA / 2 }, (_, i) => i); rng.shuffle(b); for (const i of b) this.orderA.push(i, i + NA / 2);
    kit.finish(); this.setLava(this.base);
  }
  /** Crossed swords and a flame, inlaid in bronze. */
  private emblem(): THREE.BufferGeometry {
    const p: { g: THREE.BufferGeometry; m?: THREE.Matrix4 }[] = [], bar = (w: number, l: number, x: number, z: number, a: number): void => { p.push({ g: prism([[-w, -l], [w, -l], [w, l * 0.86], [0, l], [-w, l * 0.86]], { top: 0.035, height: 0.06, uv: 0.6 }), m: new THREE.Matrix4().makeRotationY(a).setPosition(x, 0, z) }); };
    for (const s of [-1, 1]) { bar(0.17, 2.5, 0, 0, s * 0.72); bar(0.5, 0.13, -s * 1.05, -1.2, s * 0.72 + Math.PI / 2 * 0); }
    p.push({ g: prism([[0, 1.5], [0.55, 0.55], [0.42, -0.1], [0.75, 0.2], [0.62, -0.75], [0, -1.15], [-0.62, -0.75], [-0.75, 0.2], [-0.42, -0.1], [-0.5, 0.6]], { top: 0.05, height: 0.07, uv: 0.6 }) });
    p.push({ g: prism(wedge(3.05, 3.3, 0, TAU - 0.001, 0), { top: 0.03, height: 0.05, uv: 0.5, polar: 12 }) });
    return join(p);
  }
  private stands(): void {
    const { ctx, kit, rng } = this.d, tiers: { g: THREE.BufferGeometry }[] = [], seats: { x: number; y: number; z: number; yaw: number }[] = [], gates = 4, r0 = 21.5;
    for (let g = 0; g < gates; g++) {
      const a0 = (g / gates) * TAU + 0.17, a1 = ((g + 1) / gates) * TAU - 0.17;
      for (let k = 0; k < 4; k++) {
        const r = r0 + k * 2.5, y = -0.6 + k * 1.55; tiers.push({ g: prism(wedge(r, r + (k === 3 ? 3.4 : 2.6), a0, a1, 0), { top: y, height: y + 9, bevel: 0.1, uv: 0.2, polar: 14 }) });
        const n = Math.round((r * (a1 - a0)) / 1.75); for (let i = 0; i < n; i++) if (rng.chance(0.86)) { const a = a0 + ((i + 0.5 + rng.range(-0.18, 0.18)) / n) * (a1 - a0); seats.push({ x: Math.sin(a) * (r + 1.35), y, z: Math.cos(a) * (r + 1.35), yaw: a + Math.PI }); }
      }
      // Gate towers between the stands, banners on them.
      const a = (g / gates) * TAU, sx = Math.sin(a), sz = Math.cos(a), at = (r: number, s: number, y: number) => ({ x: sx * r + sz * s, y, z: sz * r - sx * s }), col = ['red', 'yellow', 'blue', 'green'][g];
      for (const s of [-1, 1]) for (let y = 0; y < 3; y++) kit.put(y === 2 ? 'pillar_decorated' : 'pillar', at(24, s * 2.6, -6 + y * 4), { rot: a, scale: 1.5, solid: false });
      kit.put('wall_arched', at(24.4, 0, -2.4), { rot: a, scale: 1.3, solid: false }); kit.put('wall_archedwindow_gated', at(24.4, 0, 2.8), { rot: a, scale: 1.3, solid: false }); kit.put(`banner_shield_${col}`, at(23.4, 0, 3.6), { rot: a + Math.PI, scale: 1.5, solid: false });
      for (const s of [-1, 1]) { kit.put(`banner_triple_${col}`, at(23.1, s * 7.2, -3.8), { rot: a + Math.PI - s * 0.3, scale: 1.1, solid: false }); }
      if (g !== 0) for (const s of [-1, 1]) { const p = at(22.6, s * 2.6, 6.2); this.torch(p.x, p.y, p.z); }
    }
    // Posts with skulls and lanterns stand in the lava round the ring.
    for (let i = 0; i < 12; i++) { const a = ((i + 0.5) / 12) * TAU, r = 17.6; kit.put('pillar', { x: Math.sin(a) * r, y: -6.4, z: Math.cos(a) * r }, { rot: a, solid: false }); kit.put(i % 3 ? 'post_skull' : 'post_lantern', { x: Math.sin(a) * r, y: -2.4, z: Math.cos(a) * r }, { rot: a + Math.PI / 2, solid: false }); }
    // Broken cliffs behind everything.
    for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU + rng.range(-0.08, 0.08), r = rng.range(38, 50), s = rng.range(3.2, 6.5); kit.put(`Rock_3_${'MNOPQR'[i % 6]}_Color4`, { x: Math.sin(a) * r, y: -7, z: Math.cos(a) * r }, { rot: rng.range(0, 6), scale: s, solid: false }); }
    this.add(new THREE.Mesh(join(tiers), stone('pave', { tint: '#d8c2ac' })));
    this.crowd = new Crowd(ctx, seats, rng);
    // The king of bones on his throne above the north gate.
    kit.put('coffin', { x: 0, y: 8.6, z: 25.2 }, { rot: Math.PI, scale: 0.9, solid: false });
    this.king = new Character(ctx, { hero: 'necromancer', marker: false, scale: 1.7 }); this.king.root.position.set(0, 9.6, 24.2); this.king.root.rotation.y = Math.PI; this.king.idle = 'Idle_B';
  }
  private torch(x: number, y: number, z: number): void { this.d.kit.put('torch_lit', { x, y, z }, { scale: 2, solid: false }); this.fires.push(fxOf(this.d.ctx).emitter('torch', { position: new THREE.Vector3(x, y + 2, z), scale: 1.8 })); }
  /** The king's whirligig: two padded beams on a post that comes up through the middle. */
  private machine(): void {
    this.spinner = new THREE.Group(); const m = this.d.ctx.assets.model('swiper_double_long_red'), k = 1.75; m.scale.set(k, 1.15, 1.15); this.spinner.add(m); this.add(this.spinner);
    this.spin = new Hazard(this.spinner, 15, 0.62, 9); for (let d = 1.6; d < 7.6; d += 0.8) for (const s of [-1, 1]) this.spin.ball(d * s, 0.75, 0, 0.5); this.hazards.push(this.spin); this.spin.on = false; this.spinner.position.y = -4; this.spinner.visible = false;
  }
  spawn(team: number, i: number, n: number, out: THREE.Vector3): number { return face(team, i, n, 7.6, out); }
  override reset(): void { super.reset(); this.spinUp = 0; this.spin.on = false; this.next = 0; }
  private next = 0;
  protected phase(dt: number): void {
    const t = this.t, small = this.d.crowd <= 3, first = small ? 13 : 20, step = small ? 1.7 : 2.3;
    if (this.crowd) this.crowd.update(dt);
    // Stones: the outer ring in pairs, a breath, then the inner one by one.
    const due = t < first ? 0 : t < first + (NB / 2) * step ? Math.floor((t - first) / step + 1) * 2 : NB + Math.max(0, Math.floor((t - first - (NB / 2) * step - 7) / 2.6 + 1));
    while (this.next < Math.min(due, NB + NA)) { if (this.next < NB) this.outer.doom(this.order[this.next], 1.7); else this.inner.doom(this.orderA[this.next - NB], 1.8); this.next++; }
    if (t > 62) this.setLava(Math.min(-0.9, this.base + (t - 62) * 0.14)); if (t > 88) this.setLava(-0.9 + (t - 88) * 0.09);
    // The whirligig: 9 s to 21 s, and again later, faster.
    const u = t < 9 ? 0 : (t - 9) % 26, live = t >= 9 && u < 11.5, was = this.spin.on; this.spin.on = live && this.spinUp > 0.9; this.spinUp = Math.max(0, Math.min(1, this.spinUp + (live ? dt * 1.1 : -dt * 1.4)));
    if (live && this.spinUp > 0 && this.spinUp <= dt * 1.2) { this.d.ctx.audio.sfx('bell' as never, { at: this.spinner.position, pitch: 0.6 }); this.king.anim.once('Ranged_Magic_Raise', { seconds: 1.4 }); }
    if (this.spin.on && !was) fxOf(this.d.ctx).ring(this.spinner.position, { to: 4 });
    const w = (t > 35 ? 2.05 : 1.5) * this.spinUp; this.spinAngle += w * dt; this.spinner.visible = this.spinUp > 0; this.spinner.position.y = -2.4 + this.spinUp * 2.4 + 0.08; this.spinner.rotation.y = this.spinAngle;
    if (this.spin.on) for (const s of [0, Math.PI]) for (let k = 1; k <= 2; k++) { const a = this.spinAngle + s + Math.PI / 2 + 0.42 * k; for (const r of [2.4, 5]) this.threat(Math.sin(a) * r, Math.cos(a) * r, 1.5, (0.42 * k) / w, true); }
  }
  override draw(dt: number): void { super.draw(dt); this.king.anim.loop(this.king.idle); this.king.anim.update(dt); this.king.outfit.update(dt); }
  override cheer(k: number): void { this.crowd?.cheer(k); if (k > 0.6) this.king.anim.once(k > 0.85 ? 'Cheering' : 'Waving', { seconds: 1.8 }); }
  override dispose(): void { this.crowd?.dispose(); this.king.dispose(); for (const f of this.fires) f.stop?.(); }
}
