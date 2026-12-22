// «Кузница великана»: the clockwork under the volcano where Magnus's armour was once forged. A big gear turns three
// small ones, and all of them turn you. Presses come down where they meet. Nobody has oiled it for a thousand years:
// one gear after another drops out, and the last one spins faster and faster.
import * as THREE from 'three';
import { RAPIER, type Mover } from '../../../core/physics';
import type { PackId } from '../../../core/assets';
import { smooth } from '../../../core/math';
import { circle, gear, glow, hullPoints, join, prism, stone } from '../stone';
import { fxOf } from '../glue';
import { Arena, face, Hazard, type ArenaDeps } from './base';

const TAU = Math.PI * 2, R = 7.2, T = 14, SR = 4.1, ST = 8, DEPTH = 1.15, DIST = R + SR + DEPTH + 0.15;
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _w = new THREE.Vector3();
interface Wheel { mover: Mover; x: number; z: number; phase: number; drop: number; warned: boolean; glow: THREE.Mesh }
interface Press { hz: Hazard; x: number; z: number; at: number; y: number; was: number }

export class Gears extends Arena {
  readonly id = 'gears' as const; readonly env = 'crater'; static override packs: PackId[] = ['heroes', 'skeletons', 'weapons', 'platformer', 'dungeon', 'nature', 'blocks'];
  private big!: Wheel; private readonly small: Wheel[] = []; private readonly presses: Press[] = []; private angle = 0; private readonly wall: { m: THREE.Object3D; s: number }[] = []; private readonly fires: { stop?(): void }[] = [];
  constructor(d: ArenaDeps) { super(d, 18.6); this.radius = 17.5; this.view = 10.8; }
  build(): void {
    const { ctx, kit, rng } = this.d; this.base = -5; this.lava = ctx.fx.createLava({ size: 220, level: this.base } as never);
    const bronze = stone('metal'), iron = stone('metal', { tint: '#a9b2c0' });
    const wheel = (r: number, teeth: number, x: number, z: number, mat: THREE.Material, phase: number): Wheel => {
      const g = new THREE.Group(), outline = gear(r, teeth, DEPTH), body = new THREE.Mesh(join([{ g: prism(outline, { height: 1.15, bevel: 0.1, uv: 0.22 }) }, { g: prism(circle(r * 0.8, 36), { top: -1.1, height: 0.7, taper: 0.8, uv: 0.2 }) }]), mat), rim = new THREE.Mesh(prism(ringOutline(r * 0.86, r * 0.92), { top: 0.045, height: 0.06, uv: 0.4 }), mat === bronze ? iron : bronze), hub = new THREE.Mesh(prism(circle(r * 0.26, 28), { top: 0.05, height: 0.08, uv: 0.4 }), mat === bronze ? iron : bronze), light = new THREE.Mesh(prism(ringOutline(r * 0.29, r * 0.335), { top: 0.04, height: 0.05 }), glow('#ff6a1a', 2));
      const spokes: { g: THREE.BufferGeometry; m: THREE.Matrix4 }[] = []; for (let i = 0; i < 6; i++) spokes.push({ g: prism([[-0.16, r * 0.36], [0.16, r * 0.36], [0.26, r * 0.84], [-0.26, r * 0.84]], { top: 0.045, height: 0.06, uv: 0.4 }), m: new THREE.Matrix4().makeRotationY((i / 6) * TAU) });
      g.add(body, rim, hub, light, new THREE.Mesh(join(spokes), mat === bronze ? iron : bronze), new THREE.Mesh(new THREE.CylinderGeometry(r * 0.16, r * 0.22, 9, 14).translate(0, -6, 0), iron)); this.add(g);
      const shapes = [RAPIER.ColliderDesc.cylinder(0.55, r).setTranslation(0, -0.55, 0)]; for (let i = 0; i < teeth; i++) { const a = ((i + 0.52) / teeth) * TAU, w = (r * TAU / teeth) * 0.4; shapes.push(RAPIER.ColliderDesc.cuboid(w / 2 + 0.05, 0.55, DEPTH / 2 + 0.25).setTranslation(Math.sin(a) * (r + DEPTH / 2 - 0.25), -0.55, Math.cos(a) * (r + DEPTH / 2 - 0.25)).setRotation(new THREE.Quaternion().setFromAxisAngle(_v.set(0, 1, 0), a))); }
      const mover = ctx.physics.mover(g, { x, y: 0, z }, shapes, { tag: { surface: 'metal' } }); for (const c of mover.colliders) this.floors.push(ctx.physics.tagOf(c)!);
      return { mover, x, z, phase, drop: 0, warned: false, glow: light };
    };
    this.big = wheel(R, T, 0, 0, bronze, 0);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + Math.PI / 2; this.small.push(wheel(SR, ST, Math.sin(a) * DIST, Math.cos(a) * DIST, iron, a)); }
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + Math.PI / 2, x = Math.sin(a) * (R + 0.6), z = Math.cos(a) * (R + 0.6), g = new THREE.Group(), sq = (k: number): [number, number][] => [[-k, -k], [k, -k], [k, k], [-k, k]]; g.add(new THREE.Mesh(join([{ g: prism(sq(1.6), { top: 1, height: 1, bevel: 0.16, uv: 0.3 }) }, { g: prism(sq(1.1), { top: 2.1, height: 1.1, bevel: 0.14, uv: 0.3 }) }, { g: prism(sq(0.75), { top: 2.6, height: 0.5, bevel: 0.1, uv: 0.3 }) }]), iron), new THREE.Mesh(prism(sq(1.63), { top: 0.34, height: 0.2 }), glow('#ff5a14', 1.5))); const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 14, 10).translate(0, 9, 0), iron); g.add(rod); this.add(g); const hz = new Hazard(g, 14, 0.7, 20); for (const [bx, bz] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8], [0, 0]]) hz.ball(bx, 0.7, bz, 0.9); hz.on = false; this.hazards.push(hz); this.presses.push({ hz, x, z, at: 0, y: 9, was: 9 }); }
    // The hall: walls with furnaces, giant dead gears, chains, anvils.
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, r = 27, x = Math.sin(a) * r, z = Math.cos(a) * r, at = (s: number, y: number, k = 0) => ({ x: x + Math.cos(a) * s + Math.sin(a) * k, y, z: z - Math.sin(a) * s + Math.cos(a) * k }); for (let y = 0; y < 4; y++) kit.put('pillar', at(7, -7 + y * 7), { rot: a, scale: 1.8, solid: false }); kit.put(i % 3 === 0 ? 'wall_arched' : i % 3 === 1 ? 'wall_archedwindow_gated' : 'wall_cracked', at(0, -7), { rot: a, scale: 3.4, solid: false }); kit.put(i % 2 ? 'wall_scaffold' : 'wall_pillar', at(0, 6.6, 0.4), { rot: a, scale: 3.4, solid: false }); if (i % 3 === 0) { const f = new THREE.Mesh(new THREE.PlaneGeometry(7, 9), glow('#ff4a0a', 1.7)); const p = at(0, -2.5, 1); f.position.set(p.x, p.y, p.z); f.rotation.y = a + Math.PI; this.add(f, false); this.fires.push(fxOf(ctx).emitter('fire', { position: new THREE.Vector3(...Object.values(at(0, -3, -1.5)) as [number, number, number]), scale: 2.6, area: 3 })); } if (i % 2) kit.put('chain_full', at(3.4, 11, -5), { scale: 1.2, solid: false }); }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU + 0.35, big = 3.4 + (i % 2) * 1.6, m = new THREE.Mesh(prism(gear(big, 12, 0.9), { height: 0.8, bevel: 0.1, uv: 0.22 }), i % 2 ? bronze : iron), h = new THREE.Group(); m.rotation.x = Math.PI / 2; h.add(m); h.position.set(Math.sin(a) * 25.2, 4.5 + (i % 3) * 2.2, Math.cos(a) * 25.2); h.rotation.y = a + Math.PI; this.add(h); this.wall.push({ m, s: (i % 2 ? 1 : -1) * 2.4 / big }); }
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU - Math.PI / 6, x = Math.sin(a) * 18.5, z = Math.cos(a) * 18.5; const rock = new THREE.Mesh(prism(circle(2.1, 11), { height: 6, bevel: 0.2, taper: 1.25, torn: 0.4, uv: 0.2, seed: i }), stone('rough')); rock.position.set(x, -1.6, z); this.add(rock); kit.put('blocks/anvil', { x, y: -1.6, z }, { rot: a + 1.2, scale: 1.1, solid: false }); kit.put('hammer_D', { x: x + 1.3, y: -0.8, z }, { rot: 1, scale: 1.6, solid: false }); }
    kit.finish(); void hullPoints; void rng; this.reset();
  }
  spawn(team: number, i: number, n: number, out: THREE.Vector3): number { return face(team, i, n, 5.4, out); }
  override reset(): void { super.reset(); this.angle = 0; for (const w of this.small) { w.drop = 0; w.warned = false; w.mover.teleport(_v.set(w.x, 0, w.z), _q.identity()); } this.big.mover.teleport(_v.set(0, 0, 0), _q.identity()); this.presses.forEach((p, i) => { p.at = 8 + i * 3.1; p.y = p.was = 9; }); this.nav.scan(); }
  protected phase(dt: number): void {
    const t = this.t, { ctx } = this.d, fx = fxOf(ctx), first = this.d.crowd <= 3 ? 16 : 26, gap = this.d.crowd <= 3 ? 10 : 13, w = 0.26 + smooth((t - 12) / 50) * 0.62, jam = Math.sin(this.time * 0.37) > 0.94 ? 0.15 : 1; this.angle += w * jam * dt;
    const tilt = smooth((t - 58) / 20) * 0.15; this.big.mover.moveTo(_v.set(0, 0, 0), _q.setFromEuler(_e.set(Math.sin(this.time * 0.7) * tilt, 0, Math.cos(this.time * 0.7) * tilt)).multiply(_r.setFromAxisAngle(_w.set(0, 1, 0), this.angle)));
    if (tilt > 0) for (const f of this.d.combat.fighters) if (f.motor.grounded && f.alive) { const n = f.motor.groundNormal; f.motor.push.x += n.x * 15; f.motor.push.z += n.z * 15; }
    this.small.forEach((s, i) => {
      const due = first + i * gap; if (t > due - 2.4 && !s.warned) { s.warned = true; ctx.audio.sfx('crumble', { at: _v.set(s.x, 0, s.z), pitch: 0.7 }); fx.burst('spark', _v, { count: 24 }); }
      const shake = t > due - 2.4 && t < due ? 0.07 : 0; if (t > due) s.drop += dt; if (s.drop > 0 && s.drop <= dt * 1.5) { ctx.audio.sfx('explosion', { at: _v.set(s.x, 0, s.z), pitch: 0.6 }); ctx.engine.shake(0.4); }
      // Before they drop, the small ones also ride up and down like lifts.
      const y = s.drop > 0 ? -1.2 * s.drop * s.drop : Math.sin(this.time * 0.55 + i * 2.1) * 0.75 * smooth(t / 8); s.mover.moveTo(_v.set(s.x + Math.sin(this.time * 70) * shake, Math.max(-16, y), s.z + Math.cos(this.time * 63) * shake), _q.setFromAxisAngle(_w.set(0, 1, 0), -this.angle * (T / ST) + s.phase));
      if (s.drop > 1.8 && s.drop - dt <= 1.8) { this.lava.splash(_v.set(s.x, this.level, s.z), 3); ctx.audio.sfx('splash_lava', { at: _v, pitch: 0.7 }); }
      if (shake) this.threat(s.x, s.z, SR + 1.5, due - t); // leave it
    });
    // Presses: up, a shudder with dust, down in a blink, slow lift.
    for (const p of this.presses) {
      const u = t - p.at; p.was = p.y; const low = this.nav.floor(p.x, p.z), gone = low < -900 ? -3 : low; p.y = u < 0 ? 7.5 : u < 1.1 ? 7.5 + Math.sin(u * 60) * 0.06 : u < 1.24 ? 7.5 + (gone - 7.4) * ((u - 1.1) / 0.14) : u < 1.9 ? gone + 0.1 : Math.min(7.5, gone + 0.1 + (u - 1.9) * 3.6);
      p.hz.object.position.set(p.x, p.y, p.z); p.hz.on = u > 1.1 && u < 1.34; if (u > 0 && u < 1.24) this.threat(p.x, p.z, 2.6, 1.1 - u);
      if (u > 0 && u - dt <= 0) { fx.ring(_v.set(p.x, gone + 0.1, p.z), { from: 2.4, to: 0.6, life: 1.1, color: 0xff5a1a, kind: 'aim' }); ctx.audio.sfx('crumble', { at: _v, pitch: 1.4, volume: 0.5 }); }
      if (u > 1.24 && u - dt <= 1.24) { ctx.audio.sfx('giant_slam', { at: _v.set(p.x, gone, p.z), pitch: 1.3 }); fx.burst('land', _v, { count: 24, scale: 1.6 }); fx.burst('spark', _v, { count: 20 }); fx.ring(_v, { to: 4.5 }); ctx.engine.shake(0.25); }
      if (u > 4.2) p.at = t + (t > 35 ? 2.4 : 4.4) + this.d.rng.range(0, 1.6);
    }
    if (t > 66) this.setLava(Math.min(-0.8, this.base + (t - 66) * 0.17)); if (t > 92) this.setLava(-0.8 + (t - 92) * 0.09);
  }
  override draw(dt: number): void { super.draw(dt); for (const g of this.wall) g.m.rotation.y += g.s * dt * (0.26 + smooth((this.t - 12) / 50) * 0.62); }
  override dispose(): void { for (const f of this.fires) f.stop?.(); }
}
const _r = new THREE.Quaternion();
function ringOutline(r0: number, r1: number): [number, number][] { const out: [number, number][] = [], n = 40; for (let i = 0; i <= n; i++) { const a = (i / n) * (TAU - 0.002); out.push([Math.sin(a) * r1, Math.cos(a) * r1]); } for (let i = n; i >= 0; i--) { const a = (i / n) * (TAU - 0.002); out.push([Math.sin(a) * r0, Math.cos(a) * r0]); } return out; }
