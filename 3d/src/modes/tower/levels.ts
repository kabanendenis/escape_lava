// The twelve climbs, the endless one and the one of the day: which chunks, how fierce, how fast the lava.
import { Rng } from '../../core/math';
import type { LavaRule } from './race';
import type { PowerKind } from './build';
import type { PlanItem } from './tower';
import type { Theme } from './theme';
import { CHUNKS, type ChunkDef } from './chunks/index';
import { FALLING, HAND, ROOF } from './chunks/finale';

export interface LevelPlan { theme: Theme['id']; items: PlanItem[]; lava: LavaRule; /** seconds for the third crystal, for people who do not win the race */ par: number; mirror: boolean; seed: number; finale: boolean }
interface Row { t: Theme['id']; ids: string; d: [number, number]; lava: number; par: number; mirror?: boolean; finale?: string }

// Every trick is met first where nothing can go wrong, then with the lava close, then mixed with another one.
const ROWS: Row[] = [
  { t: 1, ids: 'steps crumble scaffold movers pads steps hammers cannon shortcut', d: [0, 0.2], lava: 1.15, par: 95 },
  { t: 1, ids: 'steps hammers ledges carousel spikes dash elevator crumble cannon rollers', d: [0.1, 0.35], lava: 1.3, par: 105 },
  { t: 1, ids: 'movers rollers boulders pads saws scaffold ship collapse hammers', d: [0.2, 0.5], lava: 1.45, par: 105, finale: 'hand' },
  { t: 2, ids: 'crumble icicles carousel gears bouncers spikes clock conveyor shortcut elevator', d: [0.2, 0.45], lava: 1.5, par: 110 },
  { t: 2, ids: 'ledges logs clock saws icicles pads wheel hammers chandeliers dash', d: [0.3, 0.55], lava: 1.6, par: 118 },
  { t: 2, ids: 'icicles gears pistons bouncers pillars elevator conveyor collapse wheel', d: [0.4, 0.65], lava: 1.7, par: 118, finale: 'falling' },
  { t: 3, ids: 'wind bouncers lavafall movers shortcut ship boulders dash cannon rollers', d: [0.35, 0.55], lava: 1.7, par: 112 },
  { t: 3, ids: 'bouncers pillars wind crumble lavafall carousel saws pads chandeliers logs', d: [0.45, 0.7], lava: 1.8, par: 118, mirror: true },
  { t: 3, ids: 'lavafall wind pistons spikes ship bouncers boulders collapse dash', d: [0.5, 0.75], lava: 1.9, par: 122, finale: 'hand' },
  { t: 4, ids: 'gears conveyor pistons saws elevator gauntlet carousel clock cannon rollers', d: [0.4, 0.65], lava: 1.85, par: 122 },
  { t: 4, ids: 'conveyor logs gauntlet wheel lavafall pillars wind pistons chandeliers hammers', d: [0.5, 0.8], lava: 1.95, par: 128, mirror: true },
  { t: 4, ids: 'gears saws clock gauntlet pistons collapse elevator spikes boulders', d: [0.6, 0.9], lava: 2, par: 140, finale: 'hand falling' },
];
export const LEVELS = ROWS.length;
export const chapterOf = (level: number): Theme['id'] => ROWS[level - 1].t;
const POWERS: PowerKind[] = ['ice', 'boots', 'magnet', 'shield', 'jetpack'];
const FINALES: Record<string, ChunkDef> = { hand: HAND, falling: FALLING };
export const chunkOf = (id: string): ChunkDef => { const c = CHUNKS.get(id) ?? FINALES[id]; if (!c) throw new Error(`tower: no chunk ${id}`); return c; };

function dress(items: PlanItem[], rng: Rng, crystals: boolean): void {
  const n = items.length; if (crystals) for (const u of [0.18, 0.5, 0.82]) items[Math.min(n - 1, Math.floor(u * n))].crystal = true;
  const bag = rng.shuffle([...POWERS]); for (let i = 2, k = 0; i < n; i += 3, k++) items[i].bonus = bag[k % bag.length];
}
export function level(n: number): LevelPlan {
  const r = ROWS[Math.max(0, Math.min(ROWS.length - 1, n - 1))], ids = r.ids.split(' '), rng = new Rng(4200 + n), items: PlanItem[] = ids.map((id, i) => ({ def: chunkOf(id), d: r.d[0] + (r.d[1] - r.d[0]) * (i / (ids.length - 1)) }));
  const plain = items.length; dress(items, rng, true); for (const f of r.finale?.split(' ') ?? []) items.push({ def: chunkOf(f), d: r.d[1], surge: true }); void plain; items.push({ def: ROOF, d: 0 });
  return { theme: r.t, items, par: r.par, mirror: !!r.mirror, seed: 4200 + n, finale: !!r.finale, lava: { speed: r.lava, wait: 7, start: -11, grow: 0 } };
}

function weighted<T>(rng: Rng, list: T[], w: (x: T) => number): T { let sum = 0; for (const x of list) sum += w(x); let v = rng.next() * sum; for (const x of list) if ((v -= w(x)) <= 0) return x; return list[list.length - 1]; }
/** Never the same idea twice in a row, never two leaps through the hall in a row, harder and harder. */
export class Endless {
  private readonly rng: Rng; private readonly last: string[] = []; private n = 0; theme: Theme['id'];
  constructor(seed: number, private readonly rise = 0.035, private readonly from = 0) { this.rng = new Rng(seed); this.theme = this.rng.pick([1, 2, 3, 4] as const); }
  next(): PlanItem {
    const i = this.n++, rng = this.rng, hard = Math.min(1, this.from + i * this.rise), top = 2.2 + hard * 3.2;
    const fits = [...CHUNKS.values()].filter((c) => c.hard <= top && !(c.exit && i < 2)), fresh = fits.filter((c) => !this.last.includes(c.id)), list = fresh.length ? fresh : fits.filter((c) => c.id !== this.last[this.last.length - 1]), pick = i === 0 ? chunkOf('steps') : weighted(rng, list, (c) => (c.exit ? 0.7 : 1) * (c.hard >= 1 + hard * 2 ? 1.4 : 0.8));
    this.last.push(pick.id); if (this.last.length > 7) this.last.shift(); if (pick.exit) this.last.push('cannon', 'chandeliers');
    return { def: pick, d: hard * 0.95, bonus: i % 3 === 2 ? rng.pick(POWERS) : undefined };
  }
}
/** Twelve chunks from the date: everybody who plays on this day climbs the same tower. */
export function daily(seed: number): LevelPlan {
  const e = new Endless(seed, 0.055, 0.12), items = Array.from({ length: 11 }, () => e.next()), rng = new Rng(seed ^ 0x5f3759df); for (const i of items) i.bonus = undefined; dress(items, rng, true); items.push({ def: rng.next() < 0.5 ? HAND : FALLING, d: 0.6, surge: true }, { def: ROOF, d: 0 });
  return { theme: e.theme, items, par: 130, mirror: rng.next() < 0.5, seed, finale: true, lava: { speed: 1.7, wait: 7, start: -11, grow: 0 } };
}
export const ENDLESS_LAVA: LavaRule = { speed: 1.2, wait: 7, start: -11, grow: 0.16 };
