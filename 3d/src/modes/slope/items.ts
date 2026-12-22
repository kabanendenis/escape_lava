// What the boxes hold. Rules only; `view.ts` draws them. Each one has a way out, written beside it.
import type { Rider, Sim } from './sim';

export type ItemId = 'slipper' | 'snowball' | 'geyser' | 'bubble' | 'magnet' | 'pepper' | 'chickens' | 'giant';
export interface ItemDef {
  /** Icon of the UI pack. */
  icon: string;
  /** How often it comes for the first, the middle and the last rider. */
  odds: [number, number, number];
  use(sim: Sim, r: Rider): void;
}
const spend = (sim: Sim, r: Rider): void => { sim.emit('use', r, ITEM_IDS.indexOf(r.item!)); if (--r.count <= 0) { r.item = null; r.count = 0; } };
/** The rider in front, or for the leader the closest one behind. */
const leader = (sim: Sim, r: Rider): number => { const o = sim.order; for (const x of o) if (x !== r && !x.done && x.mode !== 'out') return x.id; return -1; };
const ahead = (sim: Sim, r: Rider): Rider | null => { const i = sim.order.indexOf(r); for (let k = i - 1; k >= 0; k--) if (!sim.order[k].done) return sim.order[k]; return null; };

export const ITEM_LIST: Record<ItemId, ItemDef> = {
  // Flies along the road to the leader and slaps. Way out: a bubble, or a jump when it whistles right behind you.
  slipper: { icon: 'target', odds: [0, 1.4, 2.2], use(sim, r) { const t = leader(sim, r); sim.shoot('slipper', r, false, t); spend(sim, r); } },
  // Grows as it rolls and takes riders along. Way out: step aside, or jump it while it is small.
  snowball: { icon: 'snowball', odds: [1.6, 2, 1.2], use(sim, r) { sim.shoot('snowball', r, r.ctl.back); spend(sim, r); } },
  // A puddle that throws you up. Way out: steer round it; in the air, a finished trick makes a boost of it.
  geyser: { icon: 'fire', odds: [3, 1.4, 0.3], use(sim, r) { sim.shoot('geyser', r, true); spend(sim, r); } },
  // Takes one blow. Way out for the others: make it burst with something cheap first.
  bubble: { icon: 'shield', odds: [3, 1.6, 0.8], use(sim, r) { r.shield = 9; spend(sim, r); } },
  // Pulls you to the rider in front and holds them back. Way out: a bubble, or a boost.
  magnet: { icon: 'magnet', odds: [0, 1.6, 1.8], use(sim, r) { const t = ahead(sim, r); if (t) { r.magnet = 3.2; r.magnetTo = t.id; if (t.shield > 0) sim.hit(t, 'spin', 0, r.id); else t.pulled = 1.6; } else r.magnet = 1.5; spend(sim, r); } },
  // Three boosts, and fire from the mouth. Way out: do not ride right in front.
  pepper: { icon: 'rocket', odds: [0.3, 1.6, 2.4], use(sim, r) { sim.boost(r, 1.15, 16); r.fire = 0.95; spend(sim, r); } },
  // They sit down on the leader's nose. Way out: any clean trick shakes them off.
  chickens: { icon: 'eye', odds: [0.5, 1.4, 1.2], use(sim, r) { const t = sim.riders[leader(sim, r)]; if (t) { if (t.shield > 0) sim.hit(t, 'spin', 0, r.id); else { t.blind = 4.5; sim.emit('flock', t, r.id); } } spend(sim, r); } },
  // Big, fast, afraid of nothing. Way out: get off the road, it is over soon.
  giant: { icon: 'star', odds: [0, 0.35, 1.9], use(sim, r) { r.giant = 5.5; r.stunT = 0; r.stun = ''; sim.boost(r, 1.2, 12); spend(sim, r); } },
};
export const ITEM_IDS = Object.keys(ITEM_LIST) as ItemId[];

export function pickItem(sim: Sim, r: Rider): ItemId {
  const n = sim.riders.length, p = n < 2 ? 0.5 : (r.place - 1) / (n - 1); let sum = 0;
  const w = (id: ItemId): number => { if (n < 2 && (id === 'slipper' || id === 'magnet' || id === 'chickens')) return 0; const o = ITEM_LIST[id].odds; return p < 0.5 ? o[0] + (o[1] - o[0]) * p * 2 : o[1] + (o[2] - o[1]) * (p - 0.5) * 2; };
  for (const id of ITEM_IDS) sum += w(id);
  let k = sim.rng.next() * sum; for (const id of ITEM_IDS) if ((k -= w(id)) <= 0) return id;
  return 'bubble';
}
