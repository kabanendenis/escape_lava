// A player made of a few honest rules, for checking that the hunt can be won and lost (?bot=1..5, the skill). It sees only what
// a person sees: marks on the ground, hot slabs, the dragon. It presses the same buttons and reacts late, and sometimes not at all.
import type { Rng } from '../../core/math';
import { clamp, wrapAngle } from '../../core/math';
import type { Climber } from './climber';
import type { Hunt } from './hunt';
import type { Mark } from './marks';

const REACT = [0, 0.55, 0.4, 0.28, 0.2, 0.12], BLIND = [0, 0.4, 0.24, 0.12, 0.05, 0.015], EAGER = [0, 0.35, 0.55, 0.75, 0.9, 1];
export class Bot {
  private seen = new Map<Mark, { t: number; blind: boolean }>(); private hit = 0; private jumpT = -1; private wander = 0; private dashT = 0; private stray = 0; private away = 1;
  constructor(private readonly me: Climber, private readonly g: Hunt, private readonly skill: number, private readonly rng: Rng) {}
  think(dt: number): void {
    const { me, g } = this, p = me.pad, { arena, marks, players, rescue } = g.world, b = g.boss; p.world = true; p.x = p.y = 0; p.jump = p.jumpHeld = p.attack = p.attackHeld = p.use = p.dash = p.hold = false; this.hit -= dt; this.dashT -= dt; this.wander -= dt; if (this.skill < 1) return; // stands still
    if (rescue) { if (rescue.state === 'pull' && this.hit <= 0 && rescue.beat > 0.8 + (this.rng.next() - 0.5) * 0.5 / this.skill) { p.attack = true; this.hit = 0.55; } return; }
    const ride = g.ride; if (ride && ride.who === me) { p.world = false; const late = REACT[this.skill]; p.x = Math.abs(ride.lean) > 0.12 + late * 0.5 ? -Math.sign(ride.lean) : 0; p.world = true; p.hold = ride.roll !== 'no' && (ride.warn > 0.35 + late || ride.roll === 'roll') && ride.warn !== 0.001 && !(this.skill < 3 && ride.t % 7 < 1.1); if (this.hit <= 0 && ride.roll === 'no') { p.attack = true; this.hit = 0.38 + late * 0.4; } return; }
    if (me.mode !== 'play') return;
    const x = me.pos.x, z = me.pos.z; let gx = 0, gz = 0, go = 0, danger = false;
    const run = (dx: number, dz: number, w = 1): void => { const l = Math.hypot(dx, dz) || 1; gx += (dx / l) * w; gz += (dz / l) * w; go = Math.max(go, w); };
    // Marks.
    for (const m of [...this.seen.keys()]) if (!m.on) this.seen.delete(m);
    for (const m of marks.list) {
      if (!m.on || m.cool) continue; let q = this.seen.get(m); if (!q) { q = { t: 0, blind: this.rng.chance(BLIND[this.skill]) }; this.seen.set(m, q); this.away = this.rng.sign(); } q.t += dt; if (q.t < REACT[this.skill] || q.blind) continue;
      const dx = x - m.x, dz = z - m.z, d = Math.hypot(dx, dz);
      if (m.kind === 'disc') { if (d < m.a + 0.9) { run(dx || 0.1, dz, 3); danger = true; } }
      else if (m.kind === 'strip') { const sx = Math.sin(m.yaw), sz = Math.cos(m.yaw), al = dx * sx + dz * sz, off = dx * sz - dz * sx; if (al > -4 && al < m.b + 3 && Math.abs(off) < m.a + 1.3) { const sg = Math.abs(off) < 0.3 ? this.away : Math.sign(off); run(sz * sg, -sx * sg, 3); danger = true; if (m.k > 0.9 && this.dashT <= 0 && this.skill > 2) { p.dash = true; this.dashT = 0.9; } } }
      else if (m.kind === 'cone' && b.move === 'sweep') { const a = wrapAngle(Math.atan2(dx, dz) - m.yaw - Math.PI), l = Math.max(1, d); if (Math.abs(a) > 0.5) run((-dz / l) * Math.sign(a), (dx / l) * Math.sign(a), 3); if (d > 7) run(-dx, -dz, 2.2); else if (d < 5) run(dx, dz, 1.5); danger = true; }
      else if (m.kind === 'cone') { const a = wrapAngle(Math.atan2(dx, dz) - m.yaw); if (d < m.a + 1 && Math.abs(a) < m.b + 0.35) { const sg = Math.abs(a) < 0.06 ? this.away : Math.sign(a); run(Math.cos(m.yaw + a) * sg, -Math.sin(m.yaw + a) * sg, 3); if (m.a < 12) run(dx, dz, 1.2); danger = true; } }
      else if (m.kind === 'ring') { if (m.b < 3.3 && m.b > 3.1) { if (d < m.a && d > 2.6) { if (m.k > 0.94 && me.motor.grounded) this.jumpT = 0; if (d < 4.4) run(-dx, -dz, 1); } } else if (d > m.a - 2.4 && d < m.a + 2.6 && me.motor.grounded) this.jumpT = 0; }
    }
    if (b.move === 'tail' && me.motor.grounded && this.jumpT < 0 && Math.hypot(x - b.pos.x, z - b.pos.z) < 14 && b.dragon.action === 'tail' && b.dragon.actionTime > 0.6 && b.dragon.actionTime < 1.3 && !this.rng.chance(BLIND[this.skill])) this.jumpT = 0;
    if (this.jumpT >= 0) { if (this.jumpT === 0) p.jump = true; p.jumpHeld = true; const was = this.jumpT; this.jumpT += dt; if (was < 0.42 && this.jumpT >= 0.42) p.jump = true; if (this.jumpT > 0.8) this.jumpT = -1; }
    // Hot or missing ground.
    const here = arena.tileAt(x, z); if (here && here.state !== 'up') { let best = arena.tiles[0], d = 1e9; for (const t of arena.tiles) if (t.state === 'up' && t.y > -0.6) { const q = Math.hypot(t.x - x, t.z - z); if (q < d) { d = q; best = t; } } run(best.x - x, best.z - z, 5); danger = true; }
    if (!danger) {
      const near = Math.hypot(b.pos.x - x, b.pos.z - z);
      if (b.rideable) { const r = Math.hypot(x, z); if (r > 1 && me.pos.y < 4) run(-x, -z, 1); if (me.pos.y > 4) run(b.pos.x - x, b.pos.z - z, 1); }
      else if (g.phase === 2 && b.air) {
        if (me.crystal) { if (this.hit <= 0 && near < 40) { p.attack = true; this.hit = 1.2 - this.skill * 0.15; } }
        else { let tx = 0, tz = 0, d = 1e9, use = false; for (const c of arena.shards) if (c.on) { const q = Math.hypot(c.x - x, c.z - z); if (q < d) { d = q; tx = c.x; tz = c.z; } } for (const c of arena.ballistas) if (c.tile.state === 'up' && c.ready > 0.75) { const q = Math.hypot(c.x - x, c.z - z) * 0.8; if (q < d) { d = q; tx = c.x * 0.89; tz = c.z * 0.89; use = Math.hypot(c.x - x, c.z - z) < 3; } } if (d < 1e8) { if (use) { if (this.hit <= 0) { p.use = true; this.hit = 0.4 + REACT[this.skill]; } } else run(tx - x, tz - z, 1); } }
      } else if (b.soft >= 0.5 || b.stunned) { const c = b.dragon.hitSpheres[2].position, d = Math.hypot(c.x - x, c.z - z); if (d > 3.4) run(c.x - x, c.z - z, 1); if (d < 5 && this.hit <= 0) { p.attack = true; this.hit = 0.16 + (1 - EAGER[this.skill]) * 0.35; } }
      else { const want = b.move === 'fire' ? 8 : 9.5; if (this.wander <= 0) { this.wander = 0.7 + this.rng.next(); this.stray = this.rng.range(-1, 1); } if (near < want - 1.5) run(x - b.pos.x, z - b.pos.z, 0.8); else if (near > want + 4) run(b.pos.x - x, b.pos.z - z, 0.7); run((z - b.pos.z) * this.stray, -(x - b.pos.x) * this.stray, 0.5); }
    }
    // Do not walk off: look a step and a half ahead; jump small gaps when the next slab is there.
    if (go > 0) {
      const l = Math.hypot(gx, gz) || 1; gx /= l; gz /= l; const r = Math.hypot(x, z); if (r > 21.5 && gx * x + gz * z > 0) { const k = (gx * x + gz * z) / r; gx -= (x / r) * k * 1.3; gz -= (z / r) * k * 1.3; }
      for (let k = 0; k < 9; k++) { const a = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4, dx = gx * Math.cos(a) - gz * Math.sin(a), dz = gz * Math.cos(a) + gx * Math.sin(a), t = arena.tileAt(x + dx * 2.2, z + dz * 2.2), far = arena.tileAt(x + dx * 5.5, z + dz * 5.5); if (t && t.state === 'up' && t.y > -1) { gx = dx; gz = dz; break; } if (k === 0 && far && far.state === 'up' && far.y > -1 && me.motor.grounded && !danger) { this.jumpT = 0; p.jump = p.jumpHeld = true; break; } if (k === 8 && !danger) { gx = gz = 0; } }
      if (!me.motor.grounded || danger) { const l2 = Math.hypot(gx, gz) || 1; p.x = gx / l2; p.y = gz / l2; } else { p.x = clamp(gx, -1, 1); p.y = clamp(gz, -1, 1); }
    }
    void players;
  }
}
