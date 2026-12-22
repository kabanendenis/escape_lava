// A person in the block world: walks, digs, builds, throws, gets singed and jumps up again. The mode reads the controls
// into `intent` and gives an eye ray; everything after that is the same for a mouse, a gamepad, a child on the arrow
// keys and the scripted player of the tests.
import * as THREE from 'three';
import type { MoveIntent } from '../../core/types';
import { emptyIntent } from '../../core/types';
import { clamp } from '../../core/math';
import type { Character } from '../../game/character';
import type { Fighter } from '../../game/combat';
import { B, HARDNESS, SOLID, newRayHit, isLadder, isTorch, DEFS } from '../../voxel';
import { VoxelMotor } from './motor';
import { isBlock, type Slot } from './items';
import type { Game } from './game';
import { standable } from './path';

export const REACH = 7.5, DIG = 0.34;
const _v = new THREE.Vector3(), _o = new THREE.Vector3();

export class Miner {
  readonly motor: VoxelMotor; readonly intent: MoveIntent = emptyIntent(); fighter: Fighter | null = null;
  hearts = 3; readonly maxHearts = 3; invuln = 0; /** Times the hearts ran out. */ falls = 0; /** Hearts lost in all. */ burns = 0; dug = 0; built = 0;
  slots: Slot[] = []; at = 0;
  /** Eye ray of this person: where the crosshair points. `assist`: no way to aim, so the block in front is meant. */
  readonly eye = new THREE.Vector3(); readonly look = new THREE.Vector3(0, 0, 1); assist = false;
  /** What is aimed at, for the cursor. */
  readonly hit = newRayHit(); aiming = false; progress = 0;
  readonly spot = { on: false, ok: false, x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, pillar: false };
  /** The hand is busy with this block; turns the body to the aim for a moment after the work. */
  busy = 0; private dx = -1; private dy = -1; private dz = -1; private chipT = 0; private digT = 0; private placeT = 0; private useT = 0; private wasBlock = false;
  safe = new THREE.Vector3(); private safeT = 0; private trail: number[] = [];
  /** Nobody controls this one while a cutscene runs. */
  frozen = false; name = '';
  constructor(readonly game: Game, readonly body: Character, at: THREE.Vector3Like, readonly index: number) {
    this.motor = new VoxelMotor(game.world, at); this.safe.copy(at as THREE.Vector3);
  }
  get slot(): Slot | null { return this.slots[this.at] ?? null; }
  give(id: number, n: number): void { const have = this.slots.find((q) => q.id === id); if (have) have.n += n; else if (this.slots.length < 9) this.slots.push({ id, n }); this.game.hudDirty = true; }
  select(i: number): void { if (!this.slots.length) return; i = (i + this.slots.length) % this.slots.length; if (i !== this.at) { this.at = i; this.game.hudDirty = true; this.game.sfx('ui_move', null, 0.6); } }
  /** Middle click: take the block that is looked at. */
  pick(): boolean { if (!this.aiming || !this.hit.hit) return false; let id = this.hit.id; if (isLadder(id)) id = B.ladder_px; if (isTorch(id)) id = B.torch; const k = this.slots.findIndex((q) => q.id === id); if (k >= 0) { this.select(k); return true; } if (!this.game.rules.pickAny || id === B.bedrock) return false; this.slots[this.at] = { id, n: Infinity }; this.game.hudDirty = true; return true; }

  step(dt: number): void {
    const { motor: m, intent: w, game: g } = this; this.invuln = Math.max(0, this.invuln - dt); this.busy = Math.max(0, this.busy - dt); this.placeT -= dt; this.useT -= dt;
    if (this.frozen) { w.x = w.z = 0; w.jump = w.jumpHeld = w.dash = w.attack = w.attackHeld = w.block = w.use = false; }
    this.aim();
    // A foe in front is hit, everything else is dug.
    const f = this.fighter; let fighting = false;
    if (f) { fighting = f.busy || (g.combat.aim(f, f.weapon.reach + 1.6, 1.1) !== null && !m.climbing); if (!fighting) w.attack = false; const held = w.attackHeld, blk = w.block; if (!fighting) w.attackHeld = false; w.block = false; g.combat.control(f, w, dt); w.attackHeld = held; w.block = blk; }
    if (!fighting) this.dig(dt); else { this.progress = 0; this.dx = -1; }
    this.build();
    m.faceYaw = this.busy > 0 && !fighting && !this.assist ? Math.atan2(this.look.x, this.look.z) : null;
    // Holding "jump" and "build" with a look down climbs a tower block by block.
    if (w.block && w.jumpHeld && m.grounded && this.spot.pillar) w.jump = true;
    m.step(dt, w); m.push.set(0, 0, 0); this.heat(dt); this.wasBlock = w.block;
  }

  // ---- aiming ------------------------------------------------------------------------------------------------------
  private aim(): void {
    const { motor: m, game: g, hit: h, spot: p, look: l } = this, w = g.world, still = Math.hypot(this.intent.x, this.intent.z) < 0.1;
    this.aiming = false; p.on = false; p.pillar = false;
    const fx = Math.floor(m.pos.x), fz = Math.floor(m.pos.z), fy = Math.floor(m.pos.y + 0.02), item = this.slot;
    if (this.assist) { this.assistAim(fx, fy, fz, still); return; }
    w.raycast(this.eye, l, 40, h); _v.set(h.px - m.pos.x, h.py - m.pos.y - 1.5, h.pz - m.pos.z);
    this.aiming = h.hit && _v.lengthSq() < REACH * REACH;
    if (!still && this.intent.attackHeld && Math.abs(l.y) < 0.5 && (!this.aiming || Math.hypot(_v.x, _v.z) > 2.2)) this.shoulder(fx, fy, fz);
    if (!item || !isBlock(item.id)) return;
    const down = l.y < -0.62;
    // A tower under one's own feet: straight down, or jumping with the build button held.
    if (down && this.aiming && h.x === fx && h.z === fz && h.y < fy + 1 || (this.intent.block && this.intent.jumpHeld && l.y < -0.35 && still)) { this.pillar(fx, fz); if (p.on) return; }
    // The next plank of a bridge: running with the button held, or looking over the edge at nothing.
    if ((!this.aiming || (this.intent.block && l.y < -0.12)) && this.bridge(still ? l.x : this.intent.x, still ? l.z : this.intent.z)) return;
    if (!this.aiming) return;
    const thin = !SOLID[h.id]; p.x = h.x + (thin ? 0 : h.nx); p.y = h.y + (thin ? 0 : h.ny); p.z = h.z + (thin ? 0 : h.nz); p.nx = thin ? 0 : h.nx; p.ny = thin ? 1 : h.ny; p.nz = thin ? 0 : h.nz; p.on = true; p.ok = this.free(p.x, p.y, p.z);
  }
  /** Digging on the run while the crosshair looks through a hole that is too low to pass: the block that stops the body is meant. */
  private shoulder(fx: number, fy: number, fz: number): void {
    const { motor: m, hit: h, look: l, intent: i } = this, w = this.game.world, n = Math.hypot(i.x, i.z), ll = Math.hypot(l.x, l.z); if ((i.x * l.x + i.z * l.z) < 0.7 * n * ll) return;
    const x = Math.floor(m.pos.x + i.x / n * 0.85), z = Math.floor(m.pos.z + i.z / n * 0.85); if (x === fx && z === fz) return;
    const y = SOLID[w.get(x, fy + 1, z)] ? fy + 1 : SOLID[w.get(x, fy, z)] && SOLID[w.get(x, fy + 2, z)] ? fy : -1; if (y < 0) return;
    h.hit = true; h.id = w.get(x, y, z); h.x = x; h.y = y; h.z = z; h.nx = h.nz = 0; h.ny = 1; h.px = x + 0.5; h.py = y + 0.5; h.pz = z + 0.5; this.aiming = true;
  }
  private pillar(fx: number, fz: number): void {
    const { motor: m, spot: p, game: g } = this; let y = Math.floor(m.pos.y + 0.02) - 1; if (m.grounded) y++;
    while (y > 0 && !SOLID[g.world.get(fx, y - 1, fz)] && m.pos.y - y < 3.2) y--;
    if (!SOLID[g.world.get(fx, y - 1, fz)]) return; if (SOLID[g.world.get(fx, y, fz)]) return;
    p.on = true; p.pillar = true; p.x = fx; p.y = y; p.z = fz; p.nx = p.nz = 0; p.ny = 1; p.ok = m.pos.y >= y + 0.98 && !g.world.isSolid(fx, m.pos.y + 1.95, fz);
  }
  private bridge(dx: number, dz: number): boolean {
    const { motor: m, spot: p, game: g } = this, w = g.world; const l = Math.hypot(dx, dz); if (l < 0.05 || m.climbing) return false; dx /= l; dz /= l;
    if (!m.grounded && m.airTime > 0.2) return false; const y = Math.floor(m.pos.y + 0.02) - 1, fx = Math.floor(m.pos.x), fz = Math.floor(m.pos.z);
    for (const k of STEPS) {
      let x = Math.floor(m.pos.x + dx * k), z = Math.floor(m.pos.z + dz * k); if (SOLID[w.get(x, y, z)]) continue; if (SOLID[w.get(x, y + 1, z)]) return false;
      let nx = 0, nz = 0; // It must lean on something: go round the corner when the way is diagonal.
      if (x !== fx && z !== fz && !SOLID[w.get(x, y, fz)] && !SOLID[w.get(fx, y, z)]) z = fz;
      if (SOLID[w.get(x - 1, y, z)]) nx = 1; else if (SOLID[w.get(x + 1, y, z)]) nx = -1; else if (SOLID[w.get(x, y, z - 1)]) nz = 1; else if (SOLID[w.get(x, y, z + 1)]) nz = -1; else return false;
      p.on = true; p.x = x; p.y = y; p.z = z; p.nx = nx; p.ny = 0; p.nz = nz; p.ok = this.free(x, y, z); return p.ok;
    }
    return false;
  }
  /** Two on one keyboard: nobody has a mouse. The block in front at chest, foot, head height is meant; standing still, the floor in front: steps, never a shaft under the own feet. */
  private assistAim(fx: number, fy: number, fz: number, still: boolean): void {
    const { motor: m, hit: h, spot: p, game: g } = this, w = g.world, sx = Math.sin(m.yaw), sz = Math.cos(m.yaw), up = this.intent.jumpHeld;
    const look = (x: number, y: number, z: number): boolean => { const id = w.get(x, y, z); if (!id || (!SOLID[id] && !isTorch(id) && !isLadder(id)) || HARDNESS[id] === Infinity) return false; h.hit = true; h.id = id; h.x = x; h.y = y; h.z = z; h.nx = h.nz = 0; h.ny = 1; h.px = x + 0.5; h.py = y + 0.5; h.pz = z + 0.5; this.aiming = true; return true; };
    h.hit = false; const ax = Math.floor(m.pos.x + sx * 0.95), az = Math.floor(m.pos.z + sz * 0.95), bx = Math.floor(m.pos.x + sx * 1.9), bz = Math.floor(m.pos.z + sz * 1.9), wait = still && this.intent.attackHeld;
    if (up && (look(fx, fy + 2, fz) || look(fx, fy + 3, fz))) { /* digging up */ } else if (!look(ax, fy + 1, az) && !look(ax, fy, az) && !look(bx, fy + 1, bz) && !look(bx, fy, bz)) { if (wait || still) look(ax, fy - 1, az); }
    const item = this.slot; if (!item || !isBlock(item.id)) return;
    if (up || !m.grounded) { this.pillar(fx, fz); if (p.on) return; }
    if (this.bridge(sx, sz)) return;
    for (let k = 0; k < 3; k++) { const y = fy + k; if (!SOLID[w.get(ax, y, az)]) { if (!SOLID[w.get(ax, y - 1, az)]) return; p.on = true; p.x = ax; p.y = y; p.z = az; p.nx = p.nz = 0; p.ny = 1; p.ok = this.free(ax, y, az); return; } }
  }
  /** Nobody stands there. */
  private free(x: number, y: number, z: number): boolean {
    if (!this.game.world.grid.inside(x, y, z) || SOLID[this.game.world.get(x, y, z)]) return false; const id = this.slot?.id ?? 0; if (id < 256 && !SOLID[id]) return true;
    return !this.game.bodyIn(x, y, z);
  }

  // ---- hands -------------------------------------------------------------------------------------------------------
  private dig(dt: number): void {
    const { hit: h, intent: w, game: g } = this, W = g.world;
    if (!w.attackHeld || !this.aiming) { this.progress = Math.max(0, this.progress - dt * 4); if (!this.progress) this.dx = -1; if (w.attack && !this.aiming) this.swing(0.28); return; }
    this.busy = 0.45; if (HARDNESS[h.id] === Infinity || !g.canDig(h.x, h.y, h.z, h.id)) { if (w.attack) { g.sfx('block', this.motor.pos, 0.5); W.cubes.chip(h.id, h.px, h.py, h.pz, h.nx, h.ny, h.nz); this.swing(0.3); } this.progress = 0; return; }
    if (h.x !== this.dx || h.y !== this.dy || h.z !== this.dz) { this.dx = h.x; this.dy = h.y; this.dz = h.z; this.progress = 0; }
    if (!SOLID[h.id] && !isTorch(h.id) && !isLadder(h.id)) this.progress = 1; else this.progress += dt / Math.max(0.06, HARDNESS[h.id] * DIG / g.rules.digSpeed);
    if ((this.digT -= dt) <= 0) { this.digT = 0.23; this.swing(0.3); g.sfx('dig', this.motor.pos, 0.55, SOUND[DEFS[h.id].sound] ?? 1); }
    if ((this.chipT -= dt) <= 0) { this.chipT = 0.07; W.cubes.chip(h.id, h.px, h.py, h.pz, h.nx, h.ny, h.nz); }
    if (this.progress >= 1) { const id = h.id, { x, y, z } = h; this.progress = 0; this.dx = -1; g.breakBlock(this, x, y, z, id); }
  }
  swing(seconds: number): void { this.body.anim.once('Pickaxe', { arms: true, seconds, fade: 0.04 }); this.swung = seconds; }
  /** Seconds left of the last swing, for the hand in first person. */
  swung = 0;
  private build(): void {
    const { intent: w, spot: p, game: g } = this, item = this.slot; if (!item || item.n <= 0) { if (w.block && !this.wasBlock && item) g.sfx('ui_denied', null, 0.5); return; }
    if (!isBlock(item.id)) { if (w.block && !this.wasBlock && this.useT <= 0) { this.useT = 0.35; this.busy = 0.5; g.useItem(this, item); } return; }
    if (!w.block || !p.on) return; const fresh = !this.wasBlock;
    if (!fresh && this.placeT > 0) return; if (!p.ok) return;
    if (!g.canPlace(p.x, p.y, p.z, item.id)) { if (fresh) g.sfx('ui_denied', null, 0.5); return; }
    if (g.world.place(item.id, p.x, p.y, p.z, p.nx, p.ny, p.nz)) { item.n--; this.built++; this.busy = 0.4; this.placeT = p.pillar ? 0.16 : p.ny === 0 && this.motor.pace > 0.3 ? 0.05 : 0.2; g.placed(this, p.x, p.y, p.z, item.id); this.swing(0.2); }
  }

  // ---- lava --------------------------------------------------------------------------------------------------------
  private heat(dt: number): void {
    const { motor: m, game: g } = this, p = m.pos, w = g.world;
    const deep = w.lavaDepth(p.x, p.y + 0.06, p.z); if (deep > 0.04) this.burn();
    if (p.y < -4) this.burn(true);
    if ((this.safeT -= dt) <= 0 && m.grounded) { this.safeT = 0.8; const x = Math.floor(p.x), y = Math.floor(p.y + 0.05), z = Math.floor(p.z); if (standable(w, x, y, z)) { this.trail.push(w.grid.index(x, y, z)); if (this.trail.length > 110) this.trail.shift(); } }
  }
  /** For computer players: out of the race at the first touch of lava. */
  onOut: (() => void) | null = null;
  burn(must = false): void {
    const { motor: m, game: g } = this; if (this.onOut) { this.onOut(); return; } if (this.frozen && !must) return;
    if (this.invuln > 0 && !must) { if (m.vel.y < 6) m.bounce(13); return; }
    if (!g.rules.danger) { this.invuln = 0.4; if (must) { const h = g.level.haven(this); if (h) m.teleport(h); return; } g.sfx('splash_lava', m.pos, 0.6); g.ctx.fx.burst('lava_splash', m.pos); this.body.flash(); m.bounce(17); return; }
    this.hearts--; this.burns++; this.invuln = 1.5; g.hudDirty = true; g.sfx('splash_lava', m.pos, 0.9); g.sfx('hurt', m.pos, 0.8); g.ctx.fx.burst('lava_splash', m.pos); g.ctx.engine.shake(0.5); this.body.flash(); g.onBurn?.(this);
    if (this.hearts <= 0) { g.respawn(this); return; }
    // Up like a cork, and back towards the last dry place.
    m.bounce(17); const back = this.lastSafe(); if (back) { _v.copy(back).sub(m.pos).setY(0); const d = _v.length(); if (d > 0.3) { _v.multiplyScalar(Math.min(7, d * 1.6) / d); m.vel.x = _v.x; m.vel.z = _v.z; } }
  }
  /** Something heavy hit. */
  hurt(kx: number, ky: number, kz: number): void { if (this.onOut || !this.game.rules.danger) { this.motor.knock(kx, ky, kz, 0.4); return; } if (this.invuln > 0 || this.frozen) return; const g = this.game; this.hearts--; this.burns++; this.invuln = 1.6; g.hudDirty = true; g.sfx('hurt', this.motor.pos, 0.8); g.ctx.engine.shake(0.5); this.body.flash(); this.motor.knock(kx, ky, kz, 0.4); if (this.hearts <= 0) g.respawn(this); }
  heal(n = 1): void { this.hearts = clamp(this.hearts + n, 0, this.maxHearts); this.game.hudDirty = true; }
  /** Followers who are far behind walk in the footsteps: the newest one within reach, or else the nearest. */
  footprint(p: THREE.Vector3, reach: number, out: THREE.Vector3): boolean {
    const G = this.game.world.grid; let best = -1, d = Infinity; for (let k = this.trail.length - 1; k >= 0; k--) { const i = this.trail[k], q = Math.hypot((i % G.w) + 0.5 - p.x, ((i / G.sy) | 0) - p.y, (((i / G.w) | 0) % G.d) + 0.5 - p.z); if (q < reach) { best = q < 1.8 ? this.trail[Math.min(this.trail.length - 1, k + 1)] : i; break; } if (q < d) { d = q; best = i; } }
    if (best < 0) return false; out.set((best % G.w) + 0.5, (best / G.sy) | 0, (((best / G.w) | 0) % G.d) + 0.5); return true;
  }
  /** A dry place on the trail some steps nearer to this miner than `p`. */
  ahead(p: THREE.Vector3, out: THREE.Vector3): boolean {
    const w = this.game.world, G = w.grid; let n = -1, d = 9; for (let k = 0; k < this.trail.length; k++) { const i = this.trail[k], q = Math.hypot((i % G.w) + 0.5 - p.x, ((i / G.sy) | 0) - p.y, (((i / G.w) | 0) % G.d) + 0.5 - p.z); if (q < d) { d = q; n = k; } }
    if (n < 0) return false; for (let k = Math.min(this.trail.length - 1, n + 8); k > n; k--) { const i = this.trail[k], x = i % G.w, y = (i / G.sy) | 0, z = ((i / G.w) | 0) % G.d; if (standable(w, x, y, z) && y > w.seaLevel) { out.set(x + 0.5, y, z + 0.5); return true; } } return false;
  }
  /** The newest place on the trail that is dry and will stay so for a while. */
  lastSafe(): THREE.Vector3 | null {
    const w = this.game.world, G = w.grid, wet = Math.max(w.seaLevel, this.game.tide.rising ? this.game.tide.next : 0);
    for (let pass = 0; pass < 2; pass++) for (let k = this.trail.length - 1; k >= 0; k--) { const i = this.trail[k], x = i % G.w, z = ((i / G.w) | 0) % G.d, y = (i / G.sy) | 0; if (y > (pass ? w.seaLevel : wet) + 0.6 && standable(w, x, y, z) && !w.lavaAt(x + 1, y, z) && !w.lavaAt(x - 1, y, z) && !w.lavaAt(x, y, z + 1) && !w.lavaAt(x, y, z - 1)) return _o.set(x + 0.5, y + 0.01, z + 0.5); }
    return null;
  }
}
const STEPS = [0.45, 0.8, 1.15];
const SOUND: Record<string, number> = { stone: 0.9, wood: 1.15, sand: 1.3, grass: 1.25, glass: 1.5, wool: 1.3, snow: 1.35, leaves: 1.5, metal: 0.8 };
