// What every burst and emitter is made of. Plain data: sizes in units, times in seconds, colours linear HDR (above 1.5 it blooms).
import * as THREE from 'three';
import type { Sprite } from './atlas';

export type BurstName = 'dust' | 'land' | 'jump' | 'dash' | 'spark' | 'hit' | 'hit_heavy' | 'coin' | 'crystal' | 'confetti' | 'lava_splash' | 'lava_pop' | 'explosion' | 'smoke_puff'
  | 'debris' | 'snow_puff' | 'ice' | 'heal' | 'magic' | 'ko_stars' | 'portal' | 'leaves' | 'firework' | 'block_break' | 'level_up' | 'water_splash';
export type EmitterName = 'embers' | 'smoke_column' | 'fire' | 'steam' | 'snow' | 'ash' | 'fireflies' | 'board_jet' | 'dragon_fire' | 'magic_swirl' | 'waterfall_mist' | 'lava_foot' | 'ice_trail' | 'torch';

export interface Layer {
  s: Sprite | Sprite[]; n: number;
  /** Speed from..to, and how far it strays from `dir`: 0 beam, 1 half sphere, 2 all around, 'ring' flat on the ground. */
  v: [number, number]; spread: number | 'ring';
  size: [number, number]; vary?: number; life: [number, number];
  g?: number; drag?: number; a?: number; add?: number; spin?: number; stretch?: number; turb?: number; lit?: number; fadeIn?: number;
  /** Radius of the place it starts in, and lift of that place. */
  r?: number; up?: number;
  c0: THREE.Color; c1: THREE.Color;
  /** Pick colours from here instead of c0. */
  set?: THREE.Color[];
  /** Takes the colour the caller gives. */
  tint?: boolean; floor?: boolean; delay?: number;
}
export interface FlatRecipe { kind: number; from: number; to: number; life: number; c: THREE.Color; a?: number }
export interface Burst { layers: Layer[]; ring?: FlatRecipe; /** Light flash: how strong the post pulse should be is up to the caller. */ }

const c = (h: string, k = 1): THREE.Color => new THREE.Color(h).multiplyScalar(k);
const DUST0 = c('#d8c3a0'), DUST1 = c('#a8937a'), PUFF: Sprite[] = ['puffA', 'puffB', 'puffC'];
const HOT = c('#ffd070', 5), ORANGE = c('#ff6a14', 3.4), RED = c('#c81e04', 1.6), COOL = c('#3a0a04', 0.9), WHITE = c('#ffffff'), GOLD = c('#ffc21c', 3), SMOKE = c('#5b5355'), SMOKE1 = c('#2c282c');
const PARTY = ['#ff3b30', '#ffb800', '#1ec46b', '#19b5d8', '#ff7a1a', '#f4f4f0', '#ff5fa2'].map((h) => c(h, 1.1));

export const BURSTS: Record<BurstName, Burst> = {
  water_splash: { layers: [
    { s: 'drop', n: 26, v: [5.2, 7.9], spread: 0.07, size: [0.34, 0.14], vary: 0.5, life: [0.7, 1.05], g: -11, stretch: 0.03, a: 0.8, lit: 0.25, r: 0.3, c0: c('#cfeeff', 1.15), c1: c('#4fb4e6', 1.0), tint: true, floor: true },
    { s: 'spark', n: 46, v: [3.2, 7.0], spread: 0.45, size: [0.16, 0.07], vary: 0.6, life: [0.6, 1.1], g: -11, stretch: 0.018, a: 0.95, lit: 0.25, r: 0.5, c0: c('#f4fcff', 1.35), c1: c('#7fd0f4', 1.1), tint: true, floor: true },
    { s: PUFF, n: 10, v: [2.2, 5.2], spread: 0.14, size: [0.5, 1.25], life: [0.35, 0.7], drag: 1.6, g: -6, a: 0.42, lit: 0.25, spin: 1, r: 0.3, up: 0.2, c0: c('#dff4ff', 1.1), c1: c('#8fd0ee', 0.95) },
    { s: PUFF, n: 14, v: [2.4, 4.2], spread: 'ring', size: [0.3, 0.9], life: [0.45, 0.85], drag: 3, a: 0.45, lit: 0.25, r: 0.6, up: 0.05, c0: c('#eefaff', 1.1), c1: c('#9fd8f0', 0.95) }],
    ring: { kind: 0, from: 0.4, to: 3.2, life: 0.9, c: c('#c4ecff', 1.2), a: 0.9 } },
  dust: { layers: [{ s: PUFF, n: 7, v: [0.8, 2.2], spread: 'ring', size: [0.35, 1.1], life: [0.45, 0.9], drag: 3, g: 0.5, a: 0.5, lit: 1, spin: 1, c0: DUST0, c1: DUST1, r: 0.25, up: 0.2, tint: true }] },
  land: { layers: [{ s: PUFF, n: 14, v: [3.2, 5.0], spread: 'ring', size: [0.4, 1.35], life: [0.45, 0.85], drag: 4.5, g: 0.9, a: 0.62, lit: 1, spin: 1.5, c0: DUST0, c1: DUST1, r: 0.35, up: 0.2, tint: true }, { s: 'shard', n: 6, v: [2, 4.5], spread: 0.9, size: [0.13, 0.1], life: [0.4, 0.7], g: -14, spin: 9, lit: 1, c0: c('#6e5a49'), c1: c('#5a4a3d'), floor: true }] },
  jump: { layers: [{ s: PUFF, n: 6, v: [1.2, 2.4], spread: 'ring', size: [0.25, 0.8], life: [0.3, 0.55], drag: 4, a: 0.5, lit: 1, c0: DUST0, c1: DUST1, r: 0.2, up: 0.1, tint: true }], ring: { kind: 0, from: 0.3, to: 1.5, life: 0.28, c: c('#ffffff', 0.9), a: 0.5 } },
  dash: { layers: [{ s: 'streak', n: 10, v: [5, 13], spread: 0.18, size: [0.35, 0.12], life: [0.16, 0.32], stretch: 0.12, add: 1, c0: c('#9fe8ff', 2.4), c1: c('#2a8fd0', 1), r: 0.7, up: 0.6, tint: true }, { s: PUFF, n: 6, v: [1, 3], spread: 0.6, size: [0.35, 1.0], life: [0.3, 0.6], drag: 3, a: 0.4, lit: 1, c0: DUST0, c1: DUST1, r: 0.3, up: 0.1 }] },
  spark: { layers: [{ s: 'spark', n: 12, v: [4, 10], spread: 1, size: [0.09, 0.02], life: [0.25, 0.6], g: -16, drag: 0.6, stretch: 0.045, add: 1, c0: HOT, c1: ORANGE, floor: true, tint: true }, { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [1.1, 0.3], life: [0.12, 0.12], add: 1, c0: HOT, c1: ORANGE, tint: true }] },
  hit: { layers: [
    { s: 'twinkle', n: 1, v: [0, 0], spread: 0, size: [2.4, 0.9], life: [0.13, 0.13], add: 1, c0: c('#fff2cc', 6), c1: c('#ffb030', 2), tint: true },
    { s: 'spark', n: 14, v: [6, 13], spread: 1.1, size: [0.10, 0.02], life: [0.18, 0.42], g: -10, drag: 1.5, stretch: 0.05, add: 1, c0: c('#fff0b8', 5), c1: ORANGE },
    { s: 'star', n: 4, v: [3, 6], spread: 1.2, size: [0.32, 0.16], life: [0.35, 0.55], g: -7, drag: 1.5, spin: 6, c0: c('#ffd21f', 1.5), c1: c('#ff9d14', 1.3) }], ring: { kind: 0, from: 0.2, to: 1.7, life: 0.2, c: c('#ffe6a0', 2.4), a: 0.8 } },
  hit_heavy: { layers: [
    { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [4.4, 1.2], life: [0.16, 0.16], add: 1, c0: c('#fff0c0', 5), c1: ORANGE },
    { s: 'twinkle', n: 2, v: [0, 0], spread: 0, size: [4.2, 1.2], life: [0.16, 0.22], add: 1, c0: c('#ffffff', 7), c1: c('#ffb030', 2), spin: 3 },
    { s: 'spark', n: 26, v: [8, 19], spread: 1.2, size: [0.14, 0.03], life: [0.25, 0.6], g: -14, drag: 1.4, stretch: 0.055, add: 1, c0: HOT, c1: ORANGE, floor: true },
    { s: 'star', n: 7, v: [4, 9], spread: 1.3, size: [0.5, 0.22], life: [0.45, 0.8], g: -9, drag: 1.2, spin: 7, c0: c('#ffd21f', 1.6), c1: c('#ff8a14', 1.3) },
    { s: PUFF, n: 7, v: [2, 5], spread: 1.5, size: [0.5, 1.7], life: [0.35, 0.65], drag: 3.5, a: 0.55, lit: 1, c0: c('#efe6da'), c1: c('#a79c92') }], ring: { kind: 0, from: 0.4, to: 4.2, life: 0.32, c: c('#fff0c8', 2.8), a: 0.9 } },
  coin: { layers: [{ s: 'twinkle', n: 7, v: [1.5, 3.6], spread: 1.4, size: [0.55, 0.1], life: [0.3, 0.6], g: 1.5, drag: 2.5, add: 1, spin: 2, c0: GOLD, c1: c('#ff9a10', 1.6), r: 0.3 }, { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [1.5, 0.4], life: [0.18, 0.18], add: 1, c0: GOLD, c1: GOLD }] },
  crystal: { layers: [{ s: 'shard', n: 12, v: [3, 7.5], spread: 1.1, size: [0.26, 0.10], life: [0.5, 0.9], g: -13, spin: 8, add: 0.35, c0: c('#5fffe0', 2.0), c1: c('#12b8c8', 1.4), floor: true, tint: true }, { s: 'twinkle', n: 9, v: [1, 4], spread: 1.6, size: [0.7, 0.1], life: [0.35, 0.8], drag: 2, add: 1, c0: c('#c8fff4', 3), c1: c('#1fd6d0', 1.6), tint: true }], ring: { kind: 0, from: 0.2, to: 2.4, life: 0.35, c: c('#7dffe6', 2), a: 0.7 } },
  confetti: { layers: [{ s: ['square', 'square', 'streak'], n: 70, v: [6, 15], spread: 0.55, size: [0.30, 0.24], life: [1.8, 3.4], g: -6, drag: 1.7, spin: 10, turb: 1.0, lit: 0.45, c0: WHITE, c1: WHITE, set: PARTY, floor: true }] },
  lava_splash: { layers: [
    { s: 'drop', n: 34, v: [4.5, 11.5], spread: 0.36, size: [0.24, 0.07], vary: 0.9, life: [0.7, 1.35], g: -17, stretch: 0.045, c0: c('#ff9c30', 5), c1: RED, r: 0.5 },
    { s: 'drop', n: 26, v: [2.5, 6.5], spread: 0.95, size: [0.16, 0.05], vary: 0.9, life: [0.5, 1.0], g: -16, stretch: 0.03, c0: c('#ff7a1c', 4), c1: COOL, r: 0.7 },
    { s: 'glow', n: 2, v: [0, 0.5], spread: 0, size: [3.2, 5.5], life: [0.35, 0.55], add: 1, a: 0.5, c0: c('#ff7a20', 2.6), c1: c('#c02404', 0.7) },
    { s: PUFF, n: 7, v: [1.5, 3.5], spread: 0.6, size: [0.7, 2.8], life: [0.9, 1.7], drag: 1.6, g: 1.2, a: 0.42, lit: 0.8, spin: 0.7, c0: c('#8a5040'), c1: SMOKE1, r: 0.6, delay: 0.08 }] },
  lava_pop: { layers: [{ s: 'drop', n: 7, v: [2.2, 4.8], spread: 0.6, size: [0.17, 0.06], vary: 0.6, life: [0.4, 0.8], g: -15, stretch: 0.03, c0: c('#ffb040', 4), c1: RED, r: 0.15 }, { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [1.0, 1.6], life: [0.2, 0.3], add: 1, a: 0.6, c0: ORANGE, c1: RED }] },
  explosion: { layers: [
    { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [9, 5], life: [0.18, 0.22], add: 1, c0: c('#fff0c0', 5), c1: ORANGE },
    { s: PUFF, n: 16, v: [3, 9], spread: 1.5, size: [1.5, 4.2], life: [0.35, 0.7], drag: 4.2, g: 2, spin: 2, add: 0.55, c0: c('#ffb648', 4.6), c1: c('#b81c04', 1.0), r: 0.5 },
    { s: PUFF, n: 18, v: [2, 7], spread: 1.4, size: [1.2, 5.2], life: [0.9, 2.0], drag: 3, g: 2.0, spin: 1, a: 0.72, lit: 1, fadeIn: 0.18, c0: c('#6b5148'), c1: SMOKE1, r: 0.7, delay: 0.06 },
    { s: 'spark', n: 34, v: [9, 24], spread: 1.2, size: [0.15, 0.03], life: [0.4, 1.1], g: -16, drag: 0.9, stretch: 0.05, add: 1, c0: HOT, c1: ORANGE, floor: true },
    { s: 'shard', n: 16, v: [6, 15], spread: 1.1, size: [0.34, 0.26], vary: 0.7, life: [0.9, 1.6], g: -20, spin: 11, lit: 1, c0: c('#4a3f3a'), c1: c('#3a322f'), floor: true }], ring: { kind: 0, from: 0.8, to: 9, life: 0.42, c: c('#ffc27a', 2.2), a: 0.7 } },
  smoke_puff: { layers: [{ s: PUFF, n: 10, v: [0.8, 2.6], spread: 1.6, size: [0.6, 2.0], life: [0.6, 1.2], drag: 2.4, g: 1.0, spin: 1, a: 0.6, lit: 1, c0: c('#d9d5d2'), c1: c('#8e8a8c'), r: 0.3, tint: true }] },
  debris: { layers: [{ s: 'shard', n: 14, v: [3, 9], spread: 1, size: [0.32, 0.24], vary: 0.8, life: [0.8, 1.5], g: -20, spin: 10, lit: 1, c0: c('#7a6a5c'), c1: c('#65584d'), floor: true, tint: true }, { s: PUFF, n: 6, v: [1, 3], spread: 1.3, size: [0.6, 1.9], life: [0.5, 1.0], drag: 3, a: 0.5, lit: 1, c0: DUST0, c1: DUST1 }] },
  block_break: { layers: [{ s: 'square', n: 24, v: [2.5, 7], spread: 1.3, size: [0.46, 0.30], vary: 0.6, life: [0.45, 0.9], g: -18, spin: 7, lit: 1, c0: c('#8a7a6a'), c1: c('#7a6a5c'), r: 0.6, floor: true, tint: true }, { s: PUFF, n: 6, v: [0.8, 2.4], spread: 1.3, size: [0.6, 1.5], life: [0.35, 0.7], drag: 3, a: 0.45, lit: 1, spin: 1, r: 0.4, c0: DUST0, c1: DUST1, tint: true }] },
  snow_puff: { layers: [{ s: PUFF, n: 9, v: [1.2, 3.4], spread: 1.2, size: [0.4, 1.4], life: [0.4, 0.8], drag: 3, a: 0.75, lit: 0.4, c0: c('#eaf4ff'), c1: c('#bcd4ee'), r: 0.3 }, { s: 'spark', n: 16, v: [2, 6], spread: 1.2, size: [0.10, 0.06], life: [0.4, 0.9], g: -10, drag: 1, lit: 0.8, c0: c('#ffffff', 1.3), c1: c('#dcecff'), floor: true }] },
  ice: { layers: [{ s: 'shard', n: 16, v: [3, 9], spread: 1.3, size: [0.34, 0.14], vary: 0.7, life: [0.5, 1.0], g: -14, spin: 9, add: 0.3, c0: c('#c8f2ff', 1.6), c1: c('#6fc6f0', 1.1), floor: true }, { s: 'flake', n: 9, v: [1, 3.5], spread: 1.7, size: [0.42, 0.30], life: [0.7, 1.4], g: -1.5, drag: 1.8, spin: 2, add: 0.8, c0: c('#e4f8ff', 1.8), c1: c('#8fd4ff', 1.0) }, { s: PUFF, n: 6, v: [0.6, 2], spread: 1.5, size: [0.7, 2.2], life: [0.5, 1.1], drag: 2.5, a: 0.35, lit: 0.6, c0: c('#dff4ff'), c1: c('#a8d8f2') }], ring: { kind: 0, from: 0.3, to: 3.2, life: 0.35, c: c('#bff0ff', 2), a: 0.7 } },
  heal: { layers: [{ s: 'cross', n: 8, v: [1.2, 2.6], spread: 0.35, size: [0.30, 0.18], life: [0.7, 1.2], drag: 0.8, add: 0.6, c0: c('#7dff8a', 2.2), c1: c('#1fc95a', 1.4), r: 0.7 }, { s: 'glow', n: 14, v: [1.5, 3.2], spread: 0.3, size: [0.28, 0.06], life: [0.6, 1.2], add: 1, turb: 0.4, c0: c('#a8ffb0', 2.4), c1: c('#20d060', 1.2), r: 0.8 }], ring: { kind: 0, from: 0.4, to: 2.2, life: 0.5, c: c('#6dff8c', 1.8), a: 0.7 } },
  magic: { layers: [{ s: 'twinkle', n: 18, v: [1.5, 5.5], spread: 1.7, size: [0.65, 0.08], life: [0.4, 1.0], drag: 2, turb: 0.8, add: 1, spin: 3, c0: c('#8affea', 3.2), c1: c('#16a8c0', 1.4), r: 0.3, tint: true }, { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [3, 1], life: [0.25, 0.25], add: 1, c0: c('#5fffe0', 1.8), c1: c('#1090b0', 0.8), tint: true }], ring: { kind: 0, from: 0.2, to: 3.0, life: 0.4, c: c('#7dffe6', 2.2), a: 0.8 } },
  ko_stars: { layers: [{ s: 'star', n: 9, v: [4, 7.5], spread: 0.95, size: [0.55, 0.34], life: [0.8, 1.35], g: -9, drag: 0.6, spin: 5, c0: c('#ffd21f', 1.7), c1: c('#ff9412', 1.4) }, { s: 'twinkle', n: 8, v: [2, 6], spread: 1.4, size: [0.7, 0.1], life: [0.4, 0.8], drag: 1.5, add: 1, c0: c('#fff2b0', 4), c1: GOLD }], ring: { kind: 0, from: 0.4, to: 4.5, life: 0.38, c: c('#ffe28a', 2.4), a: 0.85 } },
  portal: { layers: [{ s: 'glow', n: 46, v: [2, 7], spread: 'ring', size: [0.55, 0.08], life: [0.5, 1.1], drag: 1.2, g: 4, add: 1, turb: 0.8, c0: c('#6dfff0', 3), c1: c('#118fd0', 1.4), r: 0.9, tint: true }, { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [5, 2], life: [0.4, 0.4], add: 1, c0: c('#5cf5ff', 1.8), c1: c('#1070c0', 0.8), up: 1, tint: true }], ring: { kind: 0, from: 0.4, to: 5, life: 0.5, c: c('#6dfff0', 2.4), a: 0.8 } },
  leaves: { layers: [{ s: 'leaf', n: 14, v: [1.5, 4.5], spread: 1.2, size: [0.26, 0.24], vary: 0.5, life: [1.2, 2.4], g: -3.2, drag: 1.8, spin: 5, turb: 1.2, lit: 1, c0: c('#7fae3c', 1.1), c1: c('#8a9a34'), set: ['#6fa53a', '#8fbf45', '#4f8a36', '#c9a53a'].map((h) => c(h, 1.1)), floor: true }] },
  firework: { layers: [{ s: 'spark', n: 130, v: [13, 16.5], spread: 2, size: [0.30, 0.06], life: [1.1, 1.8], g: -4.5, drag: 1.9, stretch: 0.045, add: 1, c0: c('#ffd86a', 5), c1: c('#ff3b14', 2), tint: true }, { s: 'twinkle', n: 26, v: [4, 13], spread: 2, size: [1.0, 0.1], life: [1.0, 2.2], g: -3, drag: 1.8, add: 1, c0: c('#ffffff', 4), c1: c('#ffc860', 2), delay: 0.25 }, { s: 'glow', n: 1, v: [0, 0], spread: 0, size: [11, 5], life: [0.25, 0.3], add: 1, c0: c('#fff0c8', 3), c1: ORANGE, tint: true }] },
  level_up: { layers: [{ s: 'streak', n: 24, v: [6, 11], spread: 0.05, size: [0.4, 0.15], life: [0.5, 0.9], drag: 1, stretch: 0.10, add: 1, c0: c('#ffe89a', 3), c1: c('#ff9d1c', 1.6), r: 0.95, tint: true }, { s: 'star', n: 8, v: [3, 6], spread: 1, size: [0.42, 0.2], life: [0.7, 1.1], g: -6, spin: 4, c0: c('#ffd21f', 1.7), c1: c('#ff9412', 1.4) }], ring: { kind: 0, from: 0.5, to: 4, life: 0.5, c: c('#ffe08a', 2.6), a: 0.9 } },
};

/** n = particles per second. */
export const EMITTERS: Record<EmitterName, Layer[]> = {
  embers: [{ s: 'spark', n: 14, v: [1.2, 3.4], spread: 0.45, size: [0.10, 0.03], vary: 0.6, life: [1.6, 3.6], g: 0.6, drag: 0.4, turb: 1.8, stretch: 0.02, add: 1, c0: HOT, c1: RED, r: 1.6 }],
  smoke_column: [{ s: PUFF, n: 7, v: [2.6, 4.2], spread: 0.14, size: [1.6, 7.5], vary: 0.35, life: [4.5, 7], g: 0.35, drag: 0.25, turb: 1.0, spin: 0.35, a: 0.62, lit: 1, fadeIn: 0.12, c0: SMOKE, c1: c('#8d888c'), r: 0.6, tint: true }, { s: PUFF, n: 3, v: [2, 3.2], spread: 0.12, size: [1.2, 2.6], life: [0.8, 1.4], add: 0.6, a: 0.55, c0: ORANGE, c1: COOL, r: 0.5 }],
  fire: [{ s: ['flame', 'flame', 'flame', 'flame', 'puffB'], n: 34, v: [1.5, 3.0], spread: 0.16, size: [1.15, 0.32], vary: 0.45, life: [0.35, 0.8], drag: 0.6, turb: 0.3, add: 0.9, a: 0.62, fadeIn: 0.12, c0: c('#ffae38', 3.4), c1: c('#e03008', 1.6), r: 0.28 }, { s: 'glow', n: 5, v: [0.2, 0.6], spread: 0.2, size: [1.6, 2.0], life: [0.3, 0.5], add: 1, a: 0.35, fadeIn: 0.3, c0: ORANGE, c1: RED }, { s: 'spark', n: 6, v: [2, 4.5], spread: 0.35, size: [0.07, 0.02], life: [0.6, 1.4], turb: 0.9, add: 1, c0: HOT, c1: RED, r: 0.25 }, { s: PUFF, n: 4, v: [1.8, 2.8], spread: 0.15, size: [0.5, 2.0], life: [1.0, 2.0], a: 0.28, lit: 1, fadeIn: 0.3, c0: SMOKE1, c1: SMOKE, up: 0.9 }],
  torch: [{ s: 'flame', n: 16, v: [0.7, 1.4], spread: 0.12, size: [0.5, 0.16], vary: 0.3, life: [0.28, 0.5], turb: 0.12, add: 0.85, a: 0.85, c0: c('#ffb848', 3.4), c1: c('#e03a08', 1.7), r: 0.07 }, { s: 'spark', n: 2, v: [1, 2], spread: 0.4, size: [0.05, 0.02], life: [0.5, 1.0], turb: 0.5, add: 1, c0: HOT, c1: RED }],
  steam: [{ s: PUFF, n: 9, v: [1.4, 2.8], spread: 0.3, size: [0.6, 3.2], vary: 0.4, life: [1.4, 2.8], g: 0.6, drag: 0.5, turb: 0.6, spin: 0.5, a: 0.30, lit: 1, fadeIn: 0.2, c0: c('#f2f4f6'), c1: c('#dfe6ec'), r: 0.6 }],
  snow: [{ s: 'spark', n: 60, v: [1.2, 2.2], spread: 0.3, size: [0.10, 0.10], vary: 0.5, life: [4, 6], g: -0.2, drag: 0.1, turb: 1.4, fadeIn: 0.1, lit: 0.9, c0: c('#ffffff', 1.1), c1: c('#eaf3ff', 1.1), r: 9 }],
  ash: [{ s: 'shard', n: 24, v: [0.4, 1.2], spread: 1, size: [0.11, 0.09], vary: 0.6, life: [4, 7], g: -0.12, drag: 0.3, turb: 1.8, spin: 2, fadeIn: 0.15, lit: 1, c0: c('#8c8482'), c1: c('#5c5654'), r: 9 }],
  fireflies: [{ s: 'glow', n: 5, v: [0.1, 0.5], spread: 2, size: [0.30, 0.26], life: [3, 6], turb: 1.6, add: 1, fadeIn: 0.3, c0: c('#d8ff5a', 2.6), c1: c('#7ae03a', 2.0), r: 6, up: 1.4 }],
  board_jet: [{ s: 'glow', n: 70, v: [7, 11], spread: 0.10, size: [0.50, 0.08], life: [0.14, 0.26], add: 1, c0: c('#9ff6ff', 3.2), c1: c('#1470ff', 1.6), r: 0.10, tint: true }, { s: 'spark', n: 14, v: [5, 10], spread: 0.35, size: [0.07, 0.02], life: [0.25, 0.5], g: -6, stretch: 0.04, add: 1, c0: c('#d4fbff', 4), c1: c('#2a90ff', 2), r: 0.12, tint: true }],
  dragon_fire: [{ s: PUFF, n: 46, v: [15, 21], spread: 0.09, size: [0.45, 3.4], vary: 0.35, life: [0.5, 0.95], drag: 1.1, g: 1.5, spin: 3, add: 0.75, a: 0.75, c0: c('#ffc452', 4.6), c1: c('#c02004', 0.9), r: 0.12 }, { s: 'glow', n: 26, v: [17, 22], spread: 0.05, size: [0.5, 1.8], life: [0.25, 0.5], add: 1, a: 0.7, c0: c('#fff0c0', 4), c1: ORANGE, r: 0.08 }, { s: 'spark', n: 26, v: [12, 24], spread: 0.16, size: [0.10, 0.03], life: [0.5, 1.1], drag: 0.8, g: -3, turb: 1, stretch: 0.03, add: 1, c0: HOT, c1: RED }, { s: PUFF, n: 9, v: [11, 15], spread: 0.12, size: [1.2, 4.2], life: [0.9, 1.6], drag: 1.2, g: 2, a: 0.32, lit: 1, fadeIn: 0.45, c0: SMOKE1, c1: SMOKE }],
  magic_swirl: [{ s: 'twinkle', n: 20, v: [0.6, 1.6], spread: 0.6, size: [0.42, 0.06], life: [0.7, 1.5], turb: 1.2, add: 1, spin: 2, c0: c('#8affea', 3), c1: c('#1690d0', 1.4), r: 0.9, tint: true }, { s: 'glow', n: 14, v: [0.8, 2.0], spread: 0.5, size: [0.22, 0.05], life: [0.8, 1.6], turb: 1.6, add: 1, c0: c('#5fffe0', 2.4), c1: c('#1f70e0', 1.4), r: 1.0, tint: true }],
  waterfall_mist: [{ s: PUFF, n: 10, v: [0.8, 2.2], spread: 1, size: [0.9, 3.4], life: [1.2, 2.4], drag: 0.8, turb: 0.6, a: 0.28, lit: 1, fadeIn: 0.25, c0: c('#f4fbff'), c1: c('#d8ecf6'), r: 1.6 }],
  lava_foot: [{ s: 'drop', n: 16, v: [3, 7], spread: 0.5, size: [0.22, 0.07], vary: 0.7, life: [0.6, 1.2], g: -15, stretch: 0.03, c0: c('#ffb040', 4.5), c1: RED, r: 1 }, { s: PUFF, n: 5, v: [1.5, 3], spread: 0.35, size: [1.2, 4.0], life: [1.4, 2.6], turb: 0.7, a: 0.34, lit: 0.8, fadeIn: 0.2, c0: c('#7a4a3c'), c1: SMOKE1, r: 1.2 }, { s: 'glow', n: 4, v: [0.2, 0.8], spread: 0.5, size: [3, 4.5], life: [0.4, 0.8], add: 1, a: 0.28, fadeIn: 0.4, c0: ORANGE, c1: RED, r: 0.8 }],
  ice_trail: [{ s: 'flake', n: 18, v: [0.3, 1.2], spread: 1.6, size: [0.30, 0.16], life: [0.6, 1.2], g: -1, spin: 2, add: 0.8, c0: c('#e4f8ff', 2), c1: c('#7fccff', 1.2), r: 0.4 }],
};
