// «Каменный корабль»: a pirate captain asked a witch for a ship that never burns. She made one of stone. It has been
// drifting on the lava ever since. The deck rolls, cannonballs roll with it, and stone is not good at swimming: the hull
// cracks in two, the stern goes down first.
import * as THREE from 'three';
import { RAPIER, type Mover } from '../../../core/physics';
import { lerp, smooth } from '../../../core/math';
import type { Hit, Target } from '../../../game/combat';
import { hullPoints, join, prism, stone, type P2 } from '../stone';
import { fxOf } from '../glue';
import { Arena, Hazard, type ArenaDeps } from './base';

const BOW: P2[] = [[-5.6, 0], [-5.5, 6], [-4.7, 10.5], [-2.9, 14.2], [0, 17], [2.9, 14.2], [4.7, 10.5], [5.5, 6], [5.6, 0]], STERN: P2[] = [[5.6, 0], [5.7, -7], [5, -13.5], [-5, -13.5], [-5.7, -7], [-5.6, 0]];
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _n = new THREE.Vector3(), _w = new THREE.Vector3();
interface Half { mover: Mover; roll: number; pitch: number; y: number; z: number }

/** An iron ball that rolls with the deck. Hit it and it becomes yours. */
class Ball implements Target {
  team = -1; alive = true; radius = 0.95; readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); readonly mesh: THREE.Object3D; readonly hazard: Hazard; live = false; private readonly spin = new THREE.Quaternion();
  constructor(readonly ship: Ship, mesh: THREE.Object3D) { this.mesh = mesh; this.hazard = new Hazard(mesh, 12, 0.6, 10).ball(0, 0, 0, 0.95); }
  center(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.pos); }
  hurt(h: Hit): boolean { if (!this.live) return false; const l = Math.hypot(h.knock.x, h.knock.z) || 1; this.vel.x = (h.knock.x / l) * 19; this.vel.z = (h.knock.z / l) * 19; this.ship.kicked(this, h); return true; }
  step(dt: number, slopeX: number, slopeZ: number): void {
    this.vel.x = (this.vel.x + slopeX * 26 * dt) * (1 - 0.25 * dt); this.vel.z = (this.vel.z + slopeZ * 26 * dt) * (1 - 0.25 * dt); this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const v = Math.hypot(this.vel.x, this.vel.z); if (v > 0.01) { this.spin.setFromAxisAngle(_n.set(this.vel.z / v, 0, -this.vel.x / v), (v * dt) / 0.95); this.mesh.quaternion.premultiply(this.spin); }
  }
}

export class Ship extends Arena {
  readonly id = 'ship' as const; readonly env = 'volcano';
  private bow!: Half; private stern!: Half; private readonly balls: Ball[] = []; private islands!: THREE.InstancedMesh; private isles: { x: number; z: number; s: number; r: number }[] = []; private sail!: THREE.Mesh; private wake: { stop?(): void; position?: THREE.Vector3 }[] = []; private cracked = false; private sank = false; private roll = 0; private ballAt = 5;
  constructor(d: ArenaDeps) { super(d, 18.5); this.radius = 15; this.view = 10.8; }

  build(): void {
    const { ctx, rng, kit } = this.d; this.base = -4.2; this.lava = ctx.fx.createLava({ size: 320, level: this.base, flow: [0, -3] } as never);
    const half = (outline: P2[], parts: THREE.Object3D[], solids: { c: [number, number, number]; s: [number, number, number] }[], seed: number): Half => {
      const g = new THREE.Group(), hull = new THREE.Mesh(join([{ g: prism(outline, { height: 0.9, bevel: 0.12, uv: 0.22, seed }) }]), stone('plank', { tint: '#c9b39c' })), keel = new THREE.Mesh(prism(outline, { top: -0.85, height: 4.8, taper: 0.72, torn: 0.35, uv: 0.16, seed: seed + 3 }), stone('rough', { tint: '#b8a8a0' }));
      g.add(hull, keel, ...parts); this.add(g);
      const shapes = [RAPIER.ColliderDesc.convexHull(hullPoints(outline, 0, 4))!, ...solids.map((b) => RAPIER.ColliderDesc.cuboid(b.s[0] / 2, b.s[1] / 2, b.s[2] / 2).setTranslation(...b.c))];
      const mover = ctx.physics.mover(g, { x: 0, y: 0, z: 0 }, shapes, { tag: { surface: 'wood' } }); for (const c of mover.colliders) this.floors.push(ctx.physics.tagOf(c)!);
      return { mover, roll: 0, pitch: 0, y: 0, z: 0 };
    };
    const model = (name: string, x: number, y: number, z: number, ry = 0, k = 1): THREE.Object3D => { const o = ctx.assets.model(name); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(k); return o; };
    // Everything that rides on a half is merged into it by material.
    const cargo = (items: [string, number, number, number, number?, number?][]): THREE.Object3D[] => ctx.assets.merged(items.map(([name, x, y, z, r = 0, k = 1]) => ({ name, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r, 0)), new THREE.Vector3(k, k, k)) })));
    const pave = stone('pave', { tint: '#cdb8a6' }), deck = (w: number, d: number, h: number, x: number, z: number): THREE.Mesh => { const m = new THREE.Mesh(prism([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], { top: h, height: h + 0.1, bevel: 0.12, uv: 0.25 }), pave); m.position.set(x, 0, z); return m; };
    // Stern castle with the wheel, lanterns and the captain's treasure. Bow with a dragon skull.
    this.stern = half(STERN, [deck(9.6, 4, 1.5, 0, -11.3), deck(9.9, 1.6, 0.75, 0, -8.5), ...cargo([['chest_gold', 3.4, 1.5, -12.3, 0.3], ['barrel_large_decorated', -3.7, 1.5, -12.3], ['post_lantern', 4.7, 1.5, -9.7, -1.57], ['post_lantern', -4.7, 1.5, -9.7, 1.57], ['crates_stacked', -4.4, 0, -5.9, 0.2, 0.8], ['pillar', 0, 0, -3.2, 0, 0.8], ['pillar', 0, 3.2, -3.2, 0, 0.72], ['pillar', 0, 6, -3.2, 0, 0.62], ['pillar', 0, 8.4, -3.2, 0, 0.55], ['flag_C_red', 0, 10.4, -3.2, 1.57]]),
      ...this.wheel()], [{ c: [0, 0.75, -11.3], s: [9.6, 1.5, 4] }, { c: [0, 0.375, -8.5], s: [9.9, 0.75, 1.6] }, { c: [0, 3, -3.2], s: [1.1, 6, 1.1] }], 5);
    this.bow = half(BOW, [...cargo([['skull', 0, 0.4, 16.2, 0, 2.6], ['post_skull', 4.4, 0, 10.7, 2.6], ['post_skull', -4.4, 0, 10.7, 0.5], ['barrel_small_stack', 4.3, 0, 4.4, 1.3], ['cannon_base_red', 4.2, 0, 7.6, 1.57, 0.7], ['cannon_base_red', -4.2, 0, 7.6, -1.57, 0.7]])], [{ c: [4.3, 0.8, 4.4], s: [1.2, 1.6, 1.8] }, { c: [4.4, 0.8, 7.6], s: [1.8, 1.6, 1.8] }, { c: [-4.4, 0.8, 7.6], s: [1.8, 1.6, 1.8] }], 9);
    // The sail: old cloth with a flame on it, high enough not to hide the fight.
    const cloth = new THREE.PlaneGeometry(10.5, 6.5, 14, 8); this.sail = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ map: sailTexture(), roughness: 0.95, side: THREE.DoubleSide, alphaTest: 0.4 })); this.sail.position.set(0, 10.4, -2.4); this.sail.castShadow = true; this.stern.mover.object!.add(this.sail);
    const yard = model('strut_horizontal', 0, 13.7, -2.7, 0, 1); yard.scale.set(5.6, 0.9, 0.9); this.stern.mover.object!.add(yard);
    for (let i = 0; i < 3; i++) { const m = ctx.assets.model('spikeball'); m.scale.setScalar(0.72); const holder = new THREE.Group(); holder.add(m); this.add(holder); holder.visible = false; const b = new Ball(this, holder); this.balls.push(b); this.hazards.push(b.hazard); this.d.combat.targets.push(b); b.alive = false; b.hazard.on = false; }
    // The shore goes by: basalt stacks and wrecks.
    this.islands = ctx.assets.instanced('Rock_3_Q_Color4', 26); this.islands.frustumCulled = false; this.islands.castShadow = false; ctx.scene.add(this.islands);
    for (let i = 0; i < 26; i++) { const far = i % 3 === 0; this.isles.push({ x: rng.sign() * (far ? rng.range(48, 85) : rng.range(19, 40)), z: rng.range(-90, 90), s: far ? rng.range(4, 8) : rng.range(1.2, 3), r: rng.range(0, 6) }); }
    for (const s of [-1, 1]) this.wake.push(fxOf(ctx).emitter('lava_foot', { position: new THREE.Vector3(s * 5, this.base, 6), scale: 1.4 }));
    kit.finish(); this.reset();
  }
  private wheel(): THREE.Object3D[] { const g = new THREE.Group(), m = stone('metal', { tint: '#e0b070' }); const rim = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.1, 8, 28), m); g.add(rim); for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.1, 0.1), m); s.rotation.z = (i * Math.PI) / 4; g.add(s); } g.position.set(0, 2.9, -11.1); return [g]; }
  /** @internal */ kicked(b: Ball, h: Hit): void { this.d.ctx.fx.burst('spark', b.pos); this.d.ctx.audio.sfx('block', { at: b.pos, pitch: 0.6 }); if (h.by) for (const f of this.d.combat.fighters) if (f.team !== h.by.team) { f.lastBy ??= h.by; } }
  spawn(team: number, i: number, n: number, out: THREE.Vector3): number { const s = team === 0 ? -1 : 1; out.set((i - (n - 1) / 2) * 2.4, 0.1, s * (6 - Math.abs(i - (n - 1) / 2) * 0.4)); return team === 0 ? 0 : Math.PI; }
  override reset(): void { super.reset(); this.cracked = this.sank = false; this.ballAt = this.d.crowd <= 3 ? 7 : 9; for (const b of this.balls) { b.live = b.alive = b.hazard.on = false; b.mesh.visible = false; } for (const h of [this.bow, this.stern]) { h.roll = h.pitch = h.y = h.z = 0; h.mover.teleport(_v.set(0, 0, 0), _q.identity()); } this.nav.scan(); }

  protected phase(dt: number): void {
    const t = this.t, { ctx, rng } = this.d, amp = lerp(0.035, 0.13, smooth((t - 6) / 34)), split = this.d.crowd <= 3 ? 26 : 36, gone = split + 22, c = smooth((t - split) / 4), low = smooth((t - gone) / 9), end = smooth((t - gone - 18) / 14);
    this.roll = Math.sin(this.time * 0.95) * amp;
    if (t > split - 1.6 && t < split && Math.floor(t * 6) !== Math.floor((t - dt) * 6)) { fxOf(ctx).burst('dust', _v.set(rng.range(-5, 5), 0.1, 0)); if (Math.floor(t * 2) !== Math.floor((t - dt) * 2)) ctx.audio.sfx('crumble', { at: _v }); }
    if (t > split && !this.cracked) { this.cracked = true; ctx.audio.sfx('explosion', { at: _v.set(0, 0, 0), pitch: 0.7 }); ctx.engine.shake(0.8, 0.8); for (let i = -2; i <= 2; i++) { fxOf(ctx).burst('explosion', _v.set(i * 2.4, 0, 0), { scale: 0.7 }); fxOf(ctx).burst('debris', _v); } }
    if (t > gone && !this.sank) { this.sank = true; ctx.audio.sfx('giant_slam', { at: _v.set(0, 0, -8) }); ctx.engine.shake(0.5, 1); }
    this.pose(this.stern, this.roll - c * 0.05, c * 0.1 + low * 0.28, -low * 11, -c * 2.1); this.pose(this.bow, this.roll * lerp(1, 1.35, c) + end * 0.16, -c * 0.06 - end * 0.16, -end * 5.4, c * 2.1);
    for (const f of this.d.combat.fighters) if (f.motor.grounded && f.alive) { const n = f.motor.groundNormal; f.motor.push.x += n.x * 15; f.motor.push.z += n.z * 9; }
    // Cannonballs break loose one by one.
    if (t > this.ballAt) { const b = this.balls.find((x) => !x.live); this.ballAt = t + (t < 30 ? 9 : 6); if (b) { b.live = b.alive = b.hazard.on = true; b.pos.set(rng.sign() * 3.6, 6, rng.range(1.6, 12)); b.vel.set(0, 0, 0); b.mesh.visible = true; } }
    for (const b of this.balls) if (b.live) {
      const s = b.pos.z < 0 ? this.stern : this.bow; _w.set(0, 1, 0).applyQuaternion(s.mover.quat); const y = this.deckY(b.pos.x, b.pos.z), over = y === null; b.step(dt, over ? 0 : _w.x, over ? 0 : _w.z * 0.5);
      if (over) { b.vel.y -= 32 * dt; b.pos.y += b.vel.y * dt; } else { if (b.pos.y > y + 1.2) { b.vel.y -= 32 * dt; b.pos.y = Math.max(y + 0.95, b.pos.y + b.vel.y * dt); if (b.pos.y <= y + 0.96) { ctx.audio.sfx('hit_heavy', { at: b.pos, pitch: 0.6 }); fxOf(ctx).burst('dust', b.pos); b.vel.y = 0; } } else { b.pos.y = y + 0.95; b.vel.y = 0; } if (Math.abs(b.pos.x) < 1.6 && Math.abs(b.pos.z + 3.2) < 1.6) { b.vel.x += Math.sign(b.pos.x || 1) * 30 * dt; } if (b.pos.z < -6.6) { b.pos.z = -6.6; b.vel.z = Math.abs(b.vel.z) * 0.6; } }
      b.mesh.position.copy(b.pos); const v = Math.hypot(b.vel.x, b.vel.z); b.hazard.on = v > 2.4 || b.pos.y > (y ?? 0) + 1.3; b.hazard.power = 6 + v * 0.75; if (v > 3) { this.threat(b.pos.x + b.vel.x * 0.25, b.pos.z + b.vel.z * 0.25, 1.9, 0.15, true); this.threat(b.pos.x + b.vel.x * 0.6, b.pos.z + b.vel.z * 0.6, 1.7, 0.5, true); }
      if (b.pos.y < this.level) { this.lava.splash(b.pos, 1); ctx.audio.sfx('splash_lava', { at: b.pos }); b.live = b.alive = b.hazard.on = false; b.mesh.visible = false; }
    }
  }
  /** Deck height for a rolling ball, or null when it is past the rail. */
  private deckY(x: number, z: number): number | null { const y = this.nav.floor(x, z); if (y < -900) return null; const s = z < 0 ? this.stern : this.bow, n = _n.set(0, 1, 0).applyQuaternion(s.mover.quat); return s.mover.pos.y - (n.x * (x - s.mover.pos.x) + n.z * (z - s.mover.pos.z)) / n.y; }
  private pose(h: Half, roll: number, pitch: number, y: number, z: number): void { h.mover.moveTo(_v.set(0, y + Math.sin(this.time * 1.3) * 0.12, z), _q.setFromEuler(_e.set(-pitch, 0, roll))); }
  override draw(dt: number): void {
    super.draw(dt);
    for (let i = 0; i < this.isles.length; i++) { const o = this.isles[i]; o.z -= 3.2 * dt; if (o.z < -95) o.z += 190; _m.compose(_v.set(o.x, this.level - 1.2 * o.s, o.z), _q.setFromEuler(_e.set(0, o.r, 0)), _w.setScalar(o.s)); this.islands.setMatrixAt(i, _m); } this.islands.instanceMatrix.needsUpdate = true;
    const p = this.sail.geometry.getAttribute('position') as THREE.BufferAttribute, w = this.time; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, (1 - (x / 5.4) ** 2) * (1.5 - y * 0.12) + Math.sin(w * 2.2 + x * 0.7 + y * 0.5) * 0.16); } p.needsUpdate = true;
    // When the stern goes down the sail comes down with it: never between the eye and the fight.
    this.sail.getWorldPosition(_v); this.sail.visible = !this.d.ctx.engine.views.some((e) => e.camera.position.distanceToSquared(_v) < 90);
    for (let i = 0; i < 2; i++) this.wake[i].position?.set(i ? 5.4 : -5.4, this.level + 0.1, 8 + this.bow.mover.pos.z);
  }
  override setLava(y: number): void { super.setLava(y); }
  override dispose(): void { for (const w of this.wake) w.stop?.(); }
}
const _m = new THREE.Matrix4();
let sailTex: THREE.CanvasTexture | null = null;
function sailTexture(): THREE.Texture {
  if (sailTex) return sailTex; const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d')!; g.fillStyle = '#7e2a1c'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#d9c4a0'; for (let i = 0; i < 4; i++) g.fillRect(64 + i * 128, 0, 64, 320);
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${i % 2 ? '30,12,8' : '255,230,190'},.05)`; g.fillRect((i * 97) % 512, (i * 57) % 320, 26, 2); }
  g.fillStyle = '#1c1110'; g.beginPath(); g.moveTo(256, 40); g.bezierCurveTo(330, 110, 300, 130, 338, 170); g.bezierCurveTo(360, 250, 300, 275, 256, 275); g.bezierCurveTo(200, 275, 150, 245, 176, 165); g.bezierCurveTo(196, 180, 210, 170, 206, 140); g.bezierCurveTo(204, 100, 250, 90, 256, 40); g.fill(); g.fillStyle = '#ffb347'; g.beginPath(); g.arc(228, 205, 15, 0, 7); g.arc(286, 205, 15, 0, 7); g.fill(); g.fillStyle = '#d9c4a0'; for (let i = 0; i < 5; i++) g.fillRect(222 + i * 15, 236, 10, 15);
  g.globalCompositeOperation = 'destination-out'; for (const [x, y, r] of [[70, 318, 26], [150, 322, 18], [360, 320, 30], [470, 316, 22], [420, 90, 9], [96, 200, 7]]) { g.beginPath(); g.moveTo(x - r, y); g.lineTo(x, y - r * 1.6); g.lineTo(x + r, y); g.lineTo(x, y + r); g.fill(); }
  sailTex = new THREE.CanvasTexture(c); sailTex.colorSpace = THREE.SRGBColorSpace; sailTex.anisotropy = 8; return sailTex;
}

