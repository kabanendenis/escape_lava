// Four places. A theme decides what floors are made of, what hangs on the wall, the light, and how the tower itself looks.
import * as THREE from 'three';
import type { Surface } from '../../core/physics';
import type { Color } from '../../game/kit';
import type { EnvPreset } from '../../fx/fx';
import { WALL_X, type Builder } from './build';

export interface Theme {
  id: 1 | 2 | 3 | 4;
  surface: Surface; /** colour of things that hit you */ hot: Color; /** colour of things that carry you */ ride: Color; pad: Color;
  banners: string[]; env: EnvPreset; envOptions: Record<string, unknown>; lava: Record<string, unknown>;
  /** Panels of the tower, scale 2. Repeats are likelier. */
  panels: string[]; /** panels with a lit room behind */ lit: Set<string>;
  slab(b: Builder, x: number, top: number, z: number, w: number, l: number, th: number): void;
  /** Dresses the corner landing a chunk starts on. */
  landing(b: Builder): void;
  /** Dresses the wall and the air beside a finished chunk. h = its height. */
  dress(b: Builder, h: number): void;
}
const HP = Math.PI / 2;

/** Masonry block of any even size: dark brick sides from the dungeon foundation, a light top. */
function masonry(b: Builder, x: number, top: number, z: number, w: number, l: number, th: number, tile: (b: Builder) => string, big: string | null, lift = 0): void {
  const nx = Math.max(1, Math.round(w / 2)), nz = Math.max(1, Math.round(l / 2)), sy = (th - 0.05) / 2, y = top - th;
  const put = (name: string, i: number, j: number, r: number): void => b.deco(name, x - w / 2 + 1 + i * 2, y, z - l / 2 + 1 + j * 2, { rot: r, s: [1, sy, 1] });
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const L = i === 0, R = i === nx - 1, B = j === 0, F = j === nz - 1;
    // Fronts look to +z, corners to -x and +z.
    if (L && R && B && F) put('floor_foundation_allsides', i, j, 0);
    else if (L && R) put(B || F ? 'floor_foundation_front_and_sides' : 'floor_foundation_front_and_back', i, j, F ? 0 : B ? Math.PI : HP);
    else if (B && F) put(L || R ? 'floor_foundation_front_and_sides' : 'floor_foundation_front_and_back', i, j, R ? HP : L ? -HP : 0);
    else if (L && F) put('floor_foundation_corner', i, j, 0);
    else if (R && F) put('floor_foundation_corner', i, j, HP);
    else if (R && B) put('floor_foundation_corner', i, j, Math.PI);
    else if (L && B) put('floor_foundation_corner', i, j, -HP);
    else if (F || B || L || R) put('floor_foundation_front', i, j, F ? 0 : B ? Math.PI : R ? HP : -HP);
  }
  if (big && w % 4 === 0 && l % 4 === 0) for (let i = 0; i < w / 4; i++) for (let j = 0; j < l / 4; j++) b.topped(big, x - w / 2 + 2 + i * 4, top + lift, z - l / 2 + 2 + j * 4, { rot: b.rng.int(0, 3) * HP });
  else for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) b.topped(tile(b), x - w / 2 + 1 + i * 2, top + lift, z - l / 2 + 1 + j * 2, { rot: b.rng.int(0, 3) * HP });
}
const HILLS = new Set(['2x2', '4x2', '4x4', '8x4', '8x8']);
function hill(b: Builder, x: number, top: number, z: number, w: number, l: number, th: number): boolean {
  const flip = l > w, key = flip ? `${l}x${w}` : `${w}x${l}`; if (!HILLS.has(key)) return false;
  b.topped(`Hill_${key}x2_Color${b.rng.pick([1, 1, 2])}`, x, top + 0.03, z, { rot: flip ? HP : 0, s: [0.95, (th + 0.5) / 2, 0.95] }); return true;
}
/** Free places along the wall, away from the first and last steps. */
function spots(b: Builder, h: number, n: number, f: (y: number, z: number, i: number) => void): void { for (let i = 0; i < n; i++) f(b.rng.range(1.5, h + 3), 4 + ((i + b.rng.range(0.2, 0.8)) / n) * 24, i); }
function lampPost(b: Builder, x: number, z: number, r: number): void { b.deco('post_lantern', x, 0, z, { rot: r }); b.torches.push(b.to(x + Math.sin(r) * 0.8, 2.6, z + Math.cos(r) * 0.8)); }

const tiles = (b: Builder): string => b.rng.pick(['floor_tile_small', 'floor_tile_small', 'floor_tile_small', 'floor_tile_small_broken_A', 'floor_tile_small_broken_B']);
const mossy = (b: Builder): string => b.rng.pick(['floor_tile_small', 'floor_tile_small_weeds_B', 'floor_tile_small_broken_A']);

export const THEMES: Record<1 | 2 | 3 | 4, Theme> = {
  // Under the ground: basalt, lamps, barrels, the giant's own cellar.
  1: {
    id: 1, surface: 'stone', hot: 'red', ride: 'yellow', pad: 'yellow', env: 'volcano', envOptions: { fog: 0.9, weather: 'embers' }, lava: { open: 0.45, glow: 1.15 },
    banners: ['banner_red', 'banner_patternA_red', 'banner_shield_red', 'banner_triple_red', 'banner_brown'],
    panels: ['wall', 'wall', 'wall_pillar', 'wall_archedwindow_gated', 'wall_broken', 'wall_shelves', 'wall_arched'], lit: new Set(['wall_archedwindow_gated', 'wall_broken']),
    slab: (b, x, top, z, w, l, th) => masonry(b, x, top, z, w, l, th, tiles, 'floor_tile_large'),
    landing: (b) => {
      const r = b.rng; lampPost(b, 2.4, -2.3, -2.4);
      b.deco(r.pick(['barrel_large', 'barrel_small_stack', 'crates_stacked', 'keg']), 2, 0, r.pick([1.6, 2]), { rot: -HP });
      if (r.chance(0.5)) b.deco('Rock_1_E', -2.3, 0, -2.4, { s: 0.9 });
    },
    dress: (b, h) => {
      spots(b, h, 3, (y, z) => b.torch(y + 1.5, z)); spots(b, h, 2, (y, z) => b.banner(y + 3, z));
      b.onWall('sword_shield', b.rng.range(3, h), b.rng.range(8, 24), { s: 1.5, out: 0.2 });
    },
  },
  // Snow on every ledge, a clock as big as a house.
  2: {
    id: 2, surface: 'snow', hot: 'red', ride: 'blue', pad: 'blue', env: 'snow', envOptions: {}, lava: { open: 0.3 },
    banners: ['banner_blue', 'banner_patternA_blue', 'banner_shield_blue', 'banner_triple_blue', 'banner_white'],
    panels: ['wall', 'wall', 'wall_pillar', 'wall_window_closed', 'wall_archedwindow_open', 'wall_window_open'], lit: new Set(['wall_archedwindow_open', 'wall_window_open']),
    slab: (b, x, top, z, w, l, th) => masonry(b, x, top, z, w, l, th, tiles, 'floor_tile_large'),
    landing: (b) => {
      const r = b.rng; lampPost(b, 2.4, -2.3, -2.4);
      b.deco(r.pick(['snowman_A', 'snowman_B', 'present_D_red', 'christmas_tree_withoutLights', 'snowball_pile']), 2, 0, 1.9, { rot: -2.2, s: 0.8 });
      if (r.chance(0.6)) b.deco('Tree_4_A_Color6', -2.3, 0, -2.4, { s: 0.7 });
    },
    dress: (b, h) => {
      spots(b, h, 2, (y, z) => b.torch(y + 1.5, z)); spots(b, h, 2, (y, z) => b.banner(y + 3, z)); spots(b, h, 1, (y, z) => b.onWall('wreath', y + 3, z, { s: 2.2, out: 0.35 }));
    },
  },
  // The tower has become a garden in the evening sun.
  3: {
    id: 3, surface: 'grass', hot: 'red', ride: 'green', pad: 'green', env: 'sunset', envOptions: { weather: 'fireflies', weatherAmount: 0.6 }, lava: { open: 0.4, glow: 1.1 },
    banners: ['banner_green', 'banner_patternC_green', 'banner_shield_yellow', 'banner_yellow', 'banner_triple_yellow'],
    panels: ['wall', 'wall_arched', 'wall_pillar', 'wall_broken', 'wall_archedwindow_open', 'wall_cracked'], lit: new Set(['wall_archedwindow_open', 'wall_broken']),
    slab: (b, x, top, z, w, l, th) => { if (!hill(b, x, top, z, w, l, th)) masonry(b, x, top, z, w, l, th, mossy, null); },
    landing: (b) => {
      const r = b.rng; b.deco(r.pick(['Tree_1_A', 'Tree_3_A', 'Tree_6_A', 'Tree_2_A']), 2.1, 0, 2.1, { rot: r.range(0, 6), s: 0.85 }); b.deco(r.pick(['Bush_2_C', 'Bush_4_C', 'Bush_1_C']), -2.2, 0, -2.4, { s: 0.9 }); lampPost(b, 2.4, -2.3, -2.4);
      for (let i = 0; i < 5; i++) b.deco(r.pick(['Grass_1_C', 'Grass_2_C']), r.range(-2.6, 2.6), 0, r.range(-2.7, 2.7), { rot: r.range(0, 6) });
    },
    dress: (b, h) => {
      spots(b, h, 4, (y, z) => { b.deco(b.rng.pick(['Bush_1_G', 'Bush_4_F', 'Bush_3_C', 'Bush_2_E']), WALL_X + 0.2, y + 1, z, { rot: b.rng.range(0, 6), s: b.rng.range(1, 1.6) }); });
      spots(b, h, 2, (y, z) => b.banner(y + 3, z)); spots(b, h, 1, (y, z) => b.torch(y + 1.5, z));
      for (const n of b.nodes) if (n.safe && n.w * n.l >= 8 && b.rng.chance(0.5)) b.deco(b.rng.pick(['Grass_2_C', 'Bush_2_B', 'Grass_1_D']), n.lx + (n.w / 2 - 0.4) * b.rng.sign(), n.ly, n.lz + (n.l / 2 - 0.5) * b.rng.sign(), { rot: b.rng.range(0, 6) });
    },
  },
  // Gears, pipes, night. Everything moves.
  4: {
    id: 4, surface: 'metal', hot: 'red', ride: 'yellow', pad: 'yellow', env: 'night', envOptions: { weather: 'embers', weatherAmount: 0.7 }, lava: { open: 0.55, glow: 1.25 },
    banners: ['banner_patternA_yellow', 'banner_shield_yellow', 'banner_triple_red', 'banner_patternB_yellow'],
    panels: ['wall_scaffold', 'wall_window_open_scaffold', 'wall_archedwindow_gated_scaffold', 'wall_pillar', 'wall_gated', 'wall'], lit: new Set(['wall_window_open_scaffold', 'wall_archedwindow_gated_scaffold', 'wall_gated']),
    slab: (b, x, top, z, w, l, th) => masonry(b, x, top, z, w, l, th, () => 'floor_wood_small_dark', 'floor_wood_large_dark'),
    landing: (b) => {
      const r = b.rng; lampPost(b, 2.4, -2.3, -2.4); b.deco(r.pick(['Fuel_A_Barrels', 'Fuel_C_Barrels', 'Parts_Pile_Large', 'Containers_Crate_Large']), 2, 0, 1.9, { rot: r.range(0, 3), s: 1.2 });
    },
    dress: (b, h) => {
      spots(b, h, 2, (y, z) => b.torch(y + 1.5, z)); spots(b, h, 1, (y, z) => b.banner(y + 3, z));
      spots(b, h, 2, (y, z) => { b.deco('pipe_straight_B_red', WALL_X + 0.6, y, z, { s: [0.6, 3.5, 0.6] }); });
    },
  },
};
