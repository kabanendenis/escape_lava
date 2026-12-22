// How a bot rides. It sees the same road and the same clock as a person and answers with the same few buttons.
// Rank changes how far ahead it looks, how exact its line is, whether it drifts, tricks and thinks about its item.
import { clamp } from '../../core/math';
import { danger, lipL, lipR, BRIDGE, Spot, type Danger } from './track';
import { lower, type Rider, type Sim } from './sim';

export interface Brain { seed: number; think: number; aim: number; dodge: number; dodgeT: number; pace: number; start: number; fork: number; trickPlan: number; hold: number; oops: number; oopsX: number; hop: number; driftFor: number; boxLane: number }
export const newBrain = (): Brain => ({ seed: 0, think: 0, aim: 0, dodge: 0, dodgeT: 0, pace: 1, start: 0, fork: -1, trickPlan: 0, hold: 0, oops: 0, oopsX: 0, hop: 0, driftFor: 0, boxLane: 0 });

const PACE = [0.75, 0.77, 0.86, 0.93, 1];
/** Metres of lead for the full discount, and the discount. */
const EASY = [[900, 0.03], [250, 0.15], [900, 0.08]];
const q1 = new Spot(), _d: Danger = { ds: 0, x: 0, y: 0, on: 0, spin: 0 };

export function drive(sim: Sim, r: Rider, dt: number): void {
  const b = r.brain, k = r.skill, lv = r.init.level, c = r.ctl, tr = sim.track, P = tr.paths[r.path], rng = sim.rng, t = sim.t;
  if (r.done) { // rolling out behind the finish line, waving
    c.steer = clamp(((r.id % 3 - 1) * 3.4 - r.x) * 0.2 - r.yaw * 2, -1, 1); c.tuck = c.jump = c.drift = c.use = c.press = false; c.brake = r.s > tr.length - 90 + (r.place % 3) * 8 || r.v > 24; if (r.s > tr.length - 34) { r.v *= 0.95; } return;
  }
  if (b.pace === 1 && b.think === 0) { b.start = lv >= 5 ? 0.6 : lv === 4 ? (rng.chance(0.75) ? 0.6 : 1.2) : lv === 3 ? (rng.chance(0.4) ? 0.65 : 1.4) : 1.9; }
  c.press = false; c.use = false; c.back = false; c.brake = false;

  // --- pace: a Noob does not press on. Nobody ever gets more push than a person has.
  let pace = PACE[lv - 1];
  // Up to Pros they look back: whoever fell behind keeps rivals in sight, and sometimes wins against Fighters.
  if (lv <= 3) { const h = human(sim); if (h) pace *= 1 + clamp((h.prog - r.prog) / EASY[lv - 1][0], -EASY[lv - 1][1], lv === 3 ? 0 : 0.03); }
  b.pace = pace;

  const see = 8 + r.v * (0.38 + 0.1 * k.predict), rx = r.air ? r.X : r.x;
  // --- which way: side roads for the brave
  if (r.path === 0) {
    b.fork = b.fork < 0 ? -1 : b.fork;
    for (const f of tr.branches) { const d = f.s0 - r.s; if (d > 0 && d < 75) { if (b.hold !== f.path.index) { b.hold = f.path.index; b.dodgeT = 0; b.fork = rng.chance(clamp(k.risk * 0.75 + 0.15 - f.risk * (1 - k.risk) * 0.8, 0.04, 0.92)) ? f.path.index : -1; } } }
  }
  P.at(r.s + see, q1);
  let want = P.lineAt(r.s + see);
  const sloppy = (1 - k.predict) * 1.9 + k.jumpError; want += Math.sin(t * 0.55 + b.seed * 9) * sloppy;
  if (b.fork > 0 && r.path === 0) { const f = tr.branches[b.fork - 1], d = f.s0 - r.s; if (d > -3 && d < 75) want = f.o0; else b.fork = -1; }
  else if (r.path === 0) for (const f of tr.branches) { const d = f.s0 - r.s; if (d > -3 && d < 60) want = f.side > 0 ? Math.min(want, f.gate - 7) : Math.max(want, 7 - f.gate); }

  // --- mistakes: sometimes the mind wanders
  if ((b.think -= dt) <= 0) { b.think = 0.5 + rng.next() * 0.5; if (rng.chance(k.mistake)) { b.oops = 0.5 + rng.next() * 0.7; b.oopsX = rng.sign() * 6; } b.boxLane = rng.next(); }
  if (r.blind > 0 && b.oops <= 0 && rng.chance(0.05)) { b.oops = 0.35; b.oopsX = rng.sign() * 5; }
  if (b.oops > 0) { b.oops -= dt; want += b.oopsX; }

  // --- boxes when the hands are empty, boost strips always
  if (!r.item && r.rolling <= 0) {
    let best = 99, bx = 0;
    for (let i = lower(tr.boxes, r.path, r.s + 4); i < tr.boxes.length; i++) { const o = tr.boxes[i]; if (o.path !== r.path || o.s > r.s + 70) break; if (sim.boxOff[i] > (o.s - r.s) / r.v) continue; const d = Math.abs(o.x - rx) + ((o.id * 7 + r.id * 3) % 5) * 0.8; if (d < best) { best = d; bx = o.x; } }
    if (best < 99) want = bx;
  }
  for (const o of tr.pads) { const d = o.s - r.s; if (o.path === r.path && d > 0 && d < 46 && k.items > 0.3 && Math.abs(o.x - rx) < 3 + d * 0.22) { want = o.x; break; } }

  // --- things in the way
  if (b.dodgeT > 0) b.dodgeT -= dt;
  const reach = r.v * (0.5 + k.dodge * 1.1) + 6; let near = 1e9, side = 0, jumpIt = false;
  const block = (s: number, x: number, w: number, low: boolean): void => {
    const d = s - r.s; if (d < 0.5 || d > reach || d > near) return;
    const gap = w + 1.1; if (Math.abs(x - want) > gap && Math.abs(x - rx) > gap) return;
    near = d; const hi = lipR(q1) * 0.8, lo = -lipL(q1) * 0.8; let to = rx >= x ? x + gap + 0.6 : x - gap - 0.6; if (to > hi) to = x - gap - 0.6; if (to < lo) to = x + gap + 0.6; side = to; jumpIt = low && d < r.v * 0.34;
  };
  if (sim.rng.next() < 0.35 + k.dodge * 0.65) {
    for (let i = lower(tr.obstacles, r.path, r.s - 30); i < tr.obstacles.length; i++) {
      const o = tr.obstacles[i]; if (o.path !== r.path || o.s > r.s + reach + 30) break; if (sim.broken[o.id]) continue;
      const eta = Math.max(0, (o.s - r.s) / Math.max(8, r.v)); danger(o, t + eta * (0.35 + 0.65 * k.predict), _d);
      if (_d.on < 2 && !((o.kind === 'geyser' || o.kind === 'icicle') && _d.on === 1 && k.predict < 0.9)) continue; if (_d.y > 4 && o.kind === 'hammer') continue;
      block(o.s + _d.ds, _d.x, o.r + (o.amp ? 0.5 : 0), o.kind === 'saw' || o.kind === 'crate');
    }
    for (const s of sim.shots) if (s.on && s.path === r.path && s.kind !== 'slipper' && !(s.owner === r.id && s.t < 1.5)) block(s.kind === 'geyser' ? s.s : s.s, s.x, s.r + 0.3, false);
    if (r.brain.hop <= 0) for (const o of sim.riders) if (o !== r && o.path === r.path && o.mode === 'ride' && o.v < r.v - 1.5 && r.giant <= 0) block(o.s, o.air ? o.X : o.x, 0.9, false);
  }
  if (near < 1e9) { b.dodge = side; b.dodgeT = 0.28; }
  if (b.dodgeT > 0) want = b.dodge;
  // broken planks ahead: take the lane that still stands
  if (q1.flag & BRIDGE || r.q.flag & BRIDGE) for (const g of tr.bridges) if (g.old && g.path === r.path && sim.bridgeT[g.id] >= 0 && r.s > g.a - 40 && r.s < g.b) {
    const s = clamp(r.s + 7 + r.v * 0.22, g.a, g.b - 1), row = Math.floor((s - g.a) / 2), lane = sim.keepLane(g.id, row); if (sim.plankAge(g.id, s, lane === 0 ? 4 : lane === 1 ? -4 : 0) > -0.9 || t - sim.bridgeT[g.id] > 1) want = (lane - 1) * 3.9 + (lane === 1 ? 0 : 0);
  }
  // a good one closes the door on whoever comes from behind
  if (k.aggression > 0.8 && near > 1e8) for (const o of sim.riders) if (o !== r && o.path === r.path && !o.air && r.s - o.s > 2 && r.s - o.s < 9 && o.v > r.v + 0.5 && Math.abs(o.x - rx) < 4) { want += clamp(o.x - rx, -1.6, 1.6); break; }

  // --- steering: the angle that leads there, plus what the bend takes away
  const lim = 0.75, hi = lipR(r.q) - 1.6, lo = -lipL(r.q) + 1.6; want = clamp(want, lo, hi);
  const wv = clamp((want - rx) * 2.1, -14, 14) - r.slide * 0.7, yaw = Math.asin(clamp(wv / Math.max(10, r.v), -lim, lim)), bend = r.q.kh * r.v * 0.55;
  let st = (yaw * 3.1 + bend) / 1.55 + (yaw - r.yaw) * 2.2;
  // --- drift through long bends for the sparks
  if (!r.air && k.items > 0.35 && !r.helpless) {
    if (!r.drift) {
      if (b.driftFor > 0) b.driftFor -= dt;
      else if (b.driftFor <= 0 && r.v > 20) { let bendy = 0; for (let d = 6; d <= 54; d += 12) { const i = Math.min(P.n - 1, Math.floor(r.s + d)); bendy += P.kh[i]; } bendy /= 5; if (Math.abs(bendy) > 0.0052 && near > 24 && rng.chance(k.items * k.items * 0.14)) { c.drift = true; st = Math.sign(bendy); } }
    }
    if (r.drift) {
      const into = r.drift; st = ((yaw * 2.1 + bend) / (1.55 * into) - 0.62) / 0.62 * into + (yaw - r.yaw) * 2.4; const full = lv >= 4 ? 2 : 1, i = Math.min(P.n - 1, Math.floor(r.s + r.v * 0.35));
      if (r.driftLv >= full || Math.abs(P.kh[i]) < 0.004 && r.driftLv >= 1 || near < r.v * 0.4 || (Math.abs(want - rx) > 5 && Math.sign(want - rx) !== into) || r.driftT > 3) { c.drift = false; b.driftFor = 0.5 + (1 - k.items) * 1.5; }
    }
  } else c.drift = false;
  c.steer = clamp(st, -1, 1); c.tuck = Math.abs(c.steer) < 0.55 && near > 25 && k.speed > 0.9 && !r.drift && !r.air;

  // --- jumps and tricks
  c.jump = false;
  if (!r.air) {
    let ramp = 1e9; for (const o of tr.ramps) if (o.path === r.path && o.s > r.s && Math.abs(o.x - rx) < o.hw + 0.5) { ramp = o.s - r.s; break; }
    if (ramp < r.v * 0.35 && k.items > 0.5) c.jump = true;
    else if (jumpIt && k.dodge > 0.4) b.hop = 0.12;
    else if (slipperNear(sim, r) && k.dodge > 0.6 && !r.shield && rng.chance(k.dodge * 0.25)) b.hop = 0.14;
    if (b.hop > 0) { c.jump = true; if ((b.hop -= dt) <= 0) c.jump = false; }
    b.trickPlan = 0;
  } else {
    b.hop = 0; const left = sim.airLeft(r), need = lv >= 5 ? 0.56 : lv === 4 ? 0.6 : lv === 3 ? 0.68 : 0.8;
    if (!r.trick && r.airT > 0.1 + k.reaction * 0.5 && left > need && r.stunT <= 0) {
      if (b.trickPlan === 0) b.trickPlan = rng.chance(0.25 + k.items * 0.8) ? 1 : -1;
      if (b.trickPlan > 0) { c.press = true; const w = (r.id + Math.floor(t * 2)) % 5; c.tuck = w === 0 || w === 3; c.brake = w === 1; if (w === 2) c.steer = 0.6; if (w === 4) c.steer = -0.6; b.trickPlan = lv >= 3 || rng.chance(0.4) ? 1 : -1; }
    } else if (r.stun === 'fly' && r.stunT > 0 && k.items > 0.6) { /* a flying rider waits it out */ }
  }

  // --- items
  if (r.item && !r.helpless && r.path >= 0) { if (useNow(sim, r, near)) { c.use = rng.chance(0.05 + k.items * k.items * 0.5); c.back = r.item === 'snowball' && r.place === 1; } }
}

/** The person who is furthest down the slope. */
function human(sim: Sim): Rider | null { let best: Rider | null = null; for (const r of sim.riders) if (r.human && (!best || r.prog > best.prog)) best = r; return best; }
function slipperNear(sim: Sim, r: Rider): boolean { for (const s of sim.shots) if (s.on && s.kind === 'slipper' && s.target === r.id && s.path === r.path && !s.back) { const d = (r.s - s.s) / Math.max(5, s.v - r.v); if (d > 0 && d < 0.42) return true; } return false; }

function useNow(sim: Sim, r: Rider, near: number): boolean {
  const k = r.skill.items, wise = k > 0.65, P = sim.track.paths[r.path], i = Math.min(P.n - 1, Math.floor(r.s + 14)), straight = Math.abs(P.kh[i]) < 0.012;
  switch (r.item) {
    case 'bubble': // a Legend keeps it for the slipper
      if (!wise) return true; for (const s of sim.shots) if (s.on && ((s.kind === 'slipper' && s.target === r.id) || (s.kind === 'snowball' && s.path === r.path && s.owner !== r.id && Math.abs(s.x - r.x) < 3)) && Math.abs(r.s - s.s) < 45) return true; return sim.track.finish - r.prog < 260;
    case 'geyser': { if (!wise) return true; for (const o of sim.riders) if (o !== r && o.path === r.path && r.s - o.s > 6 && r.s - o.s < 32 && Math.abs(o.x - r.x) < 4) return true; return false; }
    case 'snowball': { for (const o of sim.riders) { const d = o.s - r.s; if (o !== r && o.path === r.path && d > 5 && d < 60 && Math.abs((o.air ? o.X : o.x) - r.x) < (wise ? 3 : 7)) return true; } return r.place === 1; }
    case 'pepper': return !r.air && (!wise || (straight && r.boostT < 0.15 && near > 20));
    case 'giant': return !wise || straight;
    case 'magnet': { if (!wise) return true; const a = sim.order[r.place - 2]; return !!a && a.prog - r.prog > 7 && a.prog - r.prog < 130; }
    case 'slipper': return !wise || r.place > 1;
    default: return true;
  }
}
