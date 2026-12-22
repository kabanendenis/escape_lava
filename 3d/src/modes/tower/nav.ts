// The map in the bots' heads: places to stand and ways between them. Built together with the level, piece by piece.
import * as THREE from 'three';
import type { Crumble } from '../../game/kit';

export type LinkKind = 'walk' | 'jump' | 'pad' | 'wind' | 'cannon';
/** Something on the way that hurts at times. `clear(t)` looks into the future: machines are pure functions of time. */
export interface NavHazard { p: THREE.Vector3; /** half width of the dangerous strip along the way */ r: number; clear(t: number): boolean; /** true: jump over it instead of waiting */ hop?: boolean }
export interface NavLink {
  from: NavNode; to: NavNode; kind: LinkKind;
  /** Seconds a clean run takes; filled in from the distance when left out. */
  cost: number;
  /** 0 = for everybody … 1 = only for the bold. Bots with less `risk` do not take it. */
  brave: number;
  /** Longest gap to jump at. Moving targets are waited for until they are this close. */
  gap: number;
  /** The pad, the wind column or the mouth of the cannon. */
  via: THREE.Vector3 | null;
  hazards: NavHazard[];
  wait: ((t: number) => boolean) | null;
}
export interface NavNode {
  id: number; chunk: number;
  /** Middle of the top surface; for moving pieces the place at t = 0. */
  p: THREE.Vector3; hx: number; hz: number;
  /** Where the top is at time t. */
  at: ((t: number, out: THREE.Vector3) => THREE.Vector3) | null;
  /** Solid, still and harmless: heroes may be put back here. */
  safe: boolean;
  crumble: Crumble | null;
  /** Up and usable at time t (falling stairs, platforms the giant smashed). */
  there: ((t: number) => boolean) | null;
  round: boolean;
  /** Turning floors carry you round: stay near the middle. */
  spin: number;
  links: NavLink[];
  /** Seconds left to the goal from here along the ways that are for everybody. */
  left: number;
  /** The same for each rank 1..5, which dares more or less. */
  by?: number[];
}

export function topOf(n: NavNode, t: number, out: THREE.Vector3): THREE.Vector3 { return n.at ? n.at(t, out) : out.copy(n.p); }
export const present = (n: NavNode, t: number): boolean => (!n.crumble || n.crumble.state !== 'gone') && (!n.there || n.there(t));

/** Dijkstra backwards from the goal. `risk` closes the links that are too bold. */
export function solve(nodes: NavNode[], goal: NavNode, risk = 0): void {
  const back = new Map<NavNode, NavLink[]>();
  for (const n of nodes) { n.left = Infinity; for (const l of n.links) { if (l.brave > risk) continue; const b = back.get(l.to); if (b) b.push(l); else back.set(l.to, [l]); } }
  goal.left = 0;
  const open = [goal];
  while (open.length) {
    let bi = 0; for (let i = 1; i < open.length; i++) if (open[i].left < open[bi].left) bi = i;
    const n = open.splice(bi, 1)[0];
    for (const l of back.get(n) ?? []) { const c = n.left + l.cost; if (c < l.from.left - 1e-6) { if (l.from.left === Infinity) open.push(l.from); l.from.left = c; } }
  }
}
