// The three mountains, and the one that never ends. A segment is one line; what it does not say stays as it was.
import { Rng } from '../../core/math';
import { Track, type Fork, type ObstacleKind, type Put, type Seg, type TrackDef } from './track';

export type Theme = 'ash' | 'ice' | 'mine';
export interface Course { id: string; theme: Theme; def: TrackDef }

/** From the rim of the crater through lava rivers and jungle to the beach, into the sunset. */
const ash: Seg[] = [
  { len: 66, drop: 3, w: 9, zone: 0, surf: 'ash', L: 'cliff', R: 'cliff', show: [['gate', 0.6]] },
  { len: 120, drop: 22, w: 8, L: 'wall', R: 'drop', coin: [[0.3, 0.8, 0, 4]], show: [['lavafall', 0.55, -1, 1.2]] },
  { len: 130, turn: 62, drop: 14, box: [[0.12, 5]], coin: [[0.35, 0.9, 5, 5]] },
  { len: 74, turn: 0, drop: 24, L: 'drop', R: 'wall', ramp: [[0.45, 11, 0, 4]], pad: [[0.1]], show: [['arch', 0.05]] },
  { len: 150, turn: -88, drop: 13, L: 'wall', R: 'drop', edge: 'gutter', coin: [[0.2, 0.9, -5, -5]], show: [['lavafall', 0.4, -1, 1]] },
  { len: 40, turn: 0, drop: 18, edge: 'road', L: 'wall', R: 'hill', ob: [['rock', 0.7, -4]] },
  { len: 130, turn: 34, drop: 12, L: 'wall', R: 'hill', box: [[0.75, 3]], ob: [['geyser', 0.3, -3, 0, 3.4, 0], ['geyser', 0.55, 3, 0, 3.4, 0.4]],
    fork: { span: 250, side: 1, out: 40, lift: 7, w: 4.6, L: 'drop', R: 'wall', risk: 0.3, pad: [[0.3, 0], [0.62, 0]], coin: [[0.36, 0.58, 0, 0]], ob: [['crate', 0.45, -2], ['crate', 0.45, 0], ['crate', 0.45, 2]], ramp: [[0.8, 9]] } },
  { len: 120, turn: -34, drop: 15, coin: [[0.1, 0.6, -4, 3]], ob: [['geyser', 0.35, 0, 0, 3.2, 0.2], ['geyser', 0.7, -4, 0, 3.2, 0.7]] },
  { len: 90, turn: 0, drop: 12, w: 8, L: 'wall', R: 'wall', box: [[0.1, 5]], pad: [[0.62, -3], [0.62, 3]] },
  { len: 26, drop: -7, ramp: [[0.92, 14]], show: [['sign_jump', 0.1]] },
  { len: 30, drop: 4, gap: true, show: [['lavariver', 0.5]] },
  { len: 90, drop: 25, L: 'hill', R: 'drop', coin: [[0.3, 0.9, -3, 3]] },
  { len: 30, turn: 8, drop: 16, L: 'cliff', R: 'cliff' },
  { len: 190, turn: 52, drop: 15, w: 1.5, edge: 'tube', surf: 'rock', coin: [[0.1, 0.5, -9, 9], [0.55, 0.9, 0, -10]], pad: [[0.3, -7, 2.5], [0.6, 8, 2.5], [0.85, 0, 2]], show: [['tubeglow', 0.5]] },
  { len: 70, turn: 0, drop: 20, w: 8, edge: 'road', surf: 'ash', zone: 1, L: 'wall', R: 'drop', box: [[0.6, 5]] },
  { len: 150, turn: -66, drop: 13, L: 'hill', R: 'hill', ob: [['boulder', 0.35, 0, 6.5, 4.4, 0], ['boulder', 0.7, 0, 6.5, 4.4, 0.5]], coin: [[0.1, 0.3, 4, 4]] },
  { len: 90, turn: 26, drop: 20, ramp: [[0.5, 12, -3.4, 2.6]], pad: [[0.3, -3.4, 2]], coin: [[0.6, 0.85, -3, -3, 5]], ob: [['rock', 0.5, 4.5]] },
  { len: 210, turn: 44, drop: 15, w: 4, edge: 'pipe', L: 'hill', R: 'hill', box: [[0.08, 3]], pad: [[0.3, -10, 2], [0.5, 10, 2], [0.75, -10, 2]], coin: [[0.25, 0.45, -12, 12], [0.55, 0.8, 12, -12]] },
  { len: 60, turn: 0, drop: 15, w: 7.5, edge: 'road', L: 'hill', R: 'hill', box: [[0.5, 5]] },
  { len: 100, drop: 9, w: 6.6, bridge: 'old', L: 'drop', R: 'drop', coin: [[0.2, 0.8, 0, 0]], show: [['chasm', 0.5]] },
  { len: 100, turn: 70, drop: 14, w: 8, L: 'hill', R: 'drop', coin: [[0.3, 0.8, 5, 5]] },
  { len: 120, turn: -84, drop: 15, L: 'drop', R: 'wall', edge: 'gutter', ob: [['crate', 0.5, -4], ['crate', 0.5, -2]], show: [['waterfall', 0.4, 1, 1]] },
  { len: 40, turn: 0, drop: 16, edge: 'road', L: 'wall', R: 'hill' },
  { len: 160, turn: -40, drop: 13, box: [[0.7, 4]], ob: [['boulder', 0.4, 0, 6, 4, 0.2], ['rock', 0.62, 3.5]],
    fork: { span: 240, side: -1, out: 30, lift: -3, w: 4.2, around: 'cave', L: 'cliff', R: 'cliff', risk: 0.55, pad: [[0.42, 0], [0.7, 0]], coin: [[0.2, 0.4, -2, 2]], ob: [['crate', 0.55, 0], ['geyser', 0.3, 1.5, 0, 3, 0.5]] } },
  { len: 100, turn: 30, drop: 12, L: 'hill', R: 'hill', coin: [[0.2, 0.7, 4, -4]] },
  { len: 60, turn: 0, drop: 8, ramp: [[0.9, 16]], pad: [[0.3, 0, 3]], box: [[0.05, 5]], show: [['arch', 0.88]] },
  { len: 110, drop: 34, L: 'hill', R: 'hill', coin: [[0.2, 0.7, 0, 0, 3]] },
  { len: 160, turn: 58, drop: 11, zone: 2, surf: 'sand', w: 9, L: 'flat', R: 'hill', box: [[0.5, 5]], ob: [['crate', 0.8, 3], ['crate', 0.8, 5], ['crate', 0.83, 4]] },
  { len: 140, turn: -58, drop: 8, ob: [['boulder', 0.4, 0, 7, 4.6, 0], ['geyser', 0.75, -3, 0, 3, 0]], coin: [[0.1, 0.35, -5, -5]], pad: [[0.6, 4]] },
  { len: 150, turn: 0, drop: 9, w: 10, L: 'flat', R: 'flat', pad: [[0.3, -4], [0.3, 4], [0.6, 0]], coin: [[0.35, 0.55, -4, 0]], ramp: [[0.78, 10, 0, 3]] },
  { len: 60, drop: 6, show: [['finish', 0.98]] },
  { len: 170, drop: 1, w: 12 },
];

/** Snow, a forest with lights, a cave of blue ice, a corkscrew under the northern lights. */
const ice: Seg[] = [
  { len: 66, drop: 3, w: 9, zone: 3, surf: 'snow', L: 'hill', R: 'hill', show: [['gate', 0.6]] },
  { len: 130, drop: 24, w: 8, L: 'hill', R: 'drop', coin: [[0.3, 0.9, -4, 4]], show: [['fir', 0.5, 1]] },
  { len: 120, turn: -48, drop: 15, box: [[0.15, 5]], ob: [['snowman', 0.6, 3], ['snowman', 0.75, -3]] },
  { len: 120, turn: 52, drop: 16, ob: [['snowman', 0.3, -3], ['snowman', 0.45, 3], ['snowman', 0.6, -3]], coin: [[0.25, 0.7, 3, -3]] },
  { len: 80, turn: 0, drop: 10, ramp: [[0.75, 13, 0, 4.5]], pad: [[0.35, 0, 3]], show: [['arch', 0.3]] },
  { len: 120, drop: 30, L: 'drop', R: 'hill', coin: [[0.1, 0.5, 0, 0, 4]] },
  { len: 170, turn: 96, drop: 13, L: 'drop', R: 'wall', edge: 'gutter', coin: [[0.2, 0.9, 6, 6]], box: [[0.05, 5]] },
  { len: 50, turn: 0, drop: 16, edge: 'road', L: 'cliff', R: 'cliff', show: [['caveglow', 1]] },
  { len: 210, turn: -58, drop: 13, w: 7.5, around: 'cave', surf: 'ice', zone: 4, box: [[0.5, 4]], ob: [['icicle', 0.2, -3, 0, 3.6, 0], ['icicle', 0.32, 2, 0, 3.6, 0.35], ['icicle', 0.66, -1, 0, 3.6, 0.2], ['icicle', 0.8, 4, 0, 3.6, 0.6]], pad: [[0.42, 3]], coin: [[0.05, 0.3, 4, -4]] },
  { len: 120, turn: 40, drop: 16, ramp: [[0.55, 10, 0, 7]], show: [['crystalhall', 0.5]] },
  { len: 60, turn: 0, drop: 14, around: 'land', L: 'cliff', R: 'cliff', surf: 'snow' },
  { len: 110, drop: 14, w: 7.5, L: 'drop', R: 'drop', zone: 3, box: [[0.35, 5]], pad: [[0.75, 0, 3]] },
  { len: 170, turn: 24, drop: 12, w: 5.5, roll: 360, edge: 'gutter', surf: 'ice', coin: [[0.15, 0.85, 0, 0]], show: [['ringlights', 0.5]] },
  { len: 90, turn: 0, drop: 20, w: 8, edge: 'road', surf: 'snow', L: 'drop', R: 'hill', coin: [[0.3, 0.8, -3, 3]] },
  { len: 40, drop: 16, L: 'hill', R: 'hill' },
  { len: 150, turn: -50, drop: 13, L: 'hill', R: 'hill', box: [[0.75, 4]], ob: [['boulder', 0.35, 0, 6.5, 4.2, 0], ['boulder', 0.6, 0, 6.5, 4.2, 0.4]],
    fork: { span: 270, side: -1, out: 36, lift: 9, w: 4.4, surf: 'ice', L: 'wall', R: 'drop', risk: 0.45, coin: [[0.25, 0.6, 0, 0]], pad: [[0.35, 0], [0.75, 0]], ramp: [[0.5, 9]], ob: [['icicle', 0.65, 0, 0, 3.4, 0]] } },
  { len: 140, turn: 44, drop: 15, coin: [[0.1, 0.6, 4, 4]], ob: [['snowman', 0.5, -2], ['snowman', 0.54, 0], ['snowman', 0.58, -3]] },
  { len: 70, turn: 0, drop: 14 },
  { len: 230, turn: 70, drop: 16, w: 4, edge: 'pipe', surf: 'ice', zone: 4, L: 'hill', R: 'hill', box: [[0.06, 3]], pad: [[0.25, 10, 2], [0.45, -10, 2], [0.7, 10, 2]], coin: [[0.2, 0.42, 12, -12], [0.5, 0.75, -12, 12]] },
  { len: 60, turn: 0, drop: 14, w: 8, edge: 'road', surf: 'snow', zone: 3, box: [[0.6, 5]] },
  { len: 30, drop: -6, ramp: [[0.92, 15]], pad: [[0.05, 0, 4]], show: [['sign_jump', 0.05]] },
  { len: 34, drop: 6, gap: true, show: [['chasm', 0.5]] },
  { len: 100, drop: 28, L: 'hill', R: 'drop', coin: [[0.3, 0.8, 3, -3]] },
  { len: 130, turn: -92, drop: 12, L: 'wall', R: 'drop', edge: 'gutter', coin: [[0.2, 0.9, -5, -5]] },
  { len: 110, turn: 80, drop: 14, L: 'drop', R: 'wall', box: [[0.8, 5]] },
  { len: 90, turn: 0, drop: 10, w: 6.6, edge: 'road', bridge: true, L: 'drop', R: 'drop', ob: [['icicle', 0.3, 0, 0, 3.2, 0], ['icicle', 0.7, 2, 0, 3.2, 0.5]] },
  { len: 150, turn: -36, drop: 18, w: 8.5, L: 'hill', R: 'hill', ob: [['snowman', 0.3, 4], ['snowman', 0.36, 0], ['snowman', 0.42, -4], ['boulder', 0.75, 0, 7, 4, 0]], pad: [[0.55, 0]], show: [['fir', 0.5, -1]] },
  { len: 140, turn: 36, drop: 12, w: 9, coin: [[0.1, 0.5, -4, 4]], ramp: [[0.7, 12, 0, 4]], pad: [[0.5, 0, 2.4]] },
  { len: 130, turn: 0, drop: 10, w: 10, box: [[0.05, 5]], pad: [[0.6, -4], [0.6, 4]], show: [['village', 0.6]] },
  { len: 60, drop: 6, show: [['finish', 0.98]] },
  { len: 170, drop: 1, w: 12, show: [['bigtree', 0.72, 0, 1]] },
];

/** Out of the golden canyon into the mountain: trestles, carts, saws, a loop round the giant wheel. */
const mine: Seg[] = [
  { len: 66, drop: 3, w: 9, zone: 6, surf: 'rock', L: 'cliff', R: 'cliff', show: [['gate', 0.6]] },
  { len: 110, drop: 20, w: 8, L: 'cliff', R: 'drop', coin: [[0.3, 0.8, 3, -3]], show: [['headframe', 0.7, 1]] },
  { len: 130, turn: -64, drop: 14, L: 'wall', R: 'drop', box: [[0.1, 5]], ob: [['crate', 0.6, 0], ['crate', 0.6, 2]], coin: [[0.3, 0.55, -5, -5]] },
  { len: 100, turn: 58, drop: 15, L: 'drop', R: 'cliff', ob: [['cart', 0.6, -2.5, 16, 5, 0]] },
  { len: 60, turn: 0, drop: 14, L: 'cliff', R: 'cliff', pad: [[0.4, 0]], show: [['minedoor', 0.95]] },
  { len: 200, turn: 60, drop: 14, w: 7.5, around: 'cave', zone: 5, box: [[0.72, 4]], ob: [['cart', 0.35, 3, 20, 5.4, 0], ['cart', 0.55, -3, 20, 5.4, 0.5]], coin: [[0.1, 0.4, -4, -4]], show: [['lamps', 0.5]] },
  { len: 60, turn: 0, drop: 12, L: 'deep', R: 'deep' },
  { len: 130, turn: 0, drop: 9, w: 6.6, around: 'land', bridge: 'old', L: 'deep', R: 'deep', coin: [[0.15, 0.5, -3, 3]], show: [['chasm', 0.5], ['wheel', 0.6, 1, 1.2]] },
  { len: 90, turn: 24, drop: 14, w: 8, L: 'cliff', R: 'deep', box: [[0.25, 5]], pad: [[0.8, 0, 3]] },
  { len: 124, turn: 0, drop: 7, w: 5, loop: true, edge: 'gutter', surf: 'metal', coin: [[0.1, 0.9, 0, 0]], show: [['ringlights', 0.5]] },
  { len: 90, drop: 20, w: 8, edge: 'road', surf: 'rock', L: 'cliff', R: 'drop', coin: [[0.3, 0.8, 0, 4]] },
  { len: 140, turn: -78, drop: 13, L: 'cliff', R: 'drop', edge: 'gutter', box: [[0.8, 4]], coin: [[0.15, 0.7, -5, -5]], show: [['lavafall', 0.6, -1, 0.8]] },
  { len: 40, turn: 0, drop: 14, edge: 'road', L: 'wall', R: 'wall' },
  { len: 160, turn: -30, drop: 13, L: 'wall', R: 'wall', ob: [['hammer', 0.35, 0, 0, 3.4, 0], ['hammer', 0.6, 0, 0, 3.4, 0.5]], pad: [[0.85, 0]],
    fork: { span: 280, side: 1, out: 38, lift: 5, w: 4.2, bridge: true, L: 'drop', R: 'drop', risk: 0.6, coin: [[0.2, 0.7, 0, 0]], pad: [[0.3, 0], [0.8, 0]], ob: [['saw', 0.5, 0, 2.6, 3, 0]] } },
  { len: 160, turn: 36, drop: 15, box: [[0.3, 4]], ob: [['saw', 0.55, 0, 5, 3.6, 0], ['saw', 0.75, 0, 5, 3.6, 0.5]] },
  { len: 60, turn: 0, drop: 14, pad: [[0.6, -3], [0.6, 3]] },
  { len: 26, drop: -7, ramp: [[0.92, 14.5]], show: [['sign_jump', 0.1]] },
  { len: 32, drop: 5, gap: true, show: [['lavariver', 0.5]] },
  { len: 90, drop: 25, L: 'cliff', R: 'cliff', coin: [[0.3, 0.9, 3, -3]] },
  { len: 200, turn: -70, drop: 14, w: 1.5, edge: 'tube', surf: 'metal', box: [[0.04, 2]], pad: [[0.3, 8, 2.5], [0.55, -8, 2.5], [0.8, 8, 2.5]], coin: [[0.1, 0.45, 10, -10], [0.5, 0.85, -10, 10]], show: [['tubeglow', 0.5]] },
  { len: 60, turn: 0, drop: 16, w: 8, edge: 'road', surf: 'rock', around: 'cave', L: 'cliff', R: 'cliff', box: [[0.7, 5]] },
  { len: 170, turn: 84, drop: 12, ob: [['cart', 0.4, 0, 22, 5, 0], ['crate', 0.7, 4], ['crate', 0.7, 6], ['hammer', 0.85, 0, 0, 3.6, 0.2]], show: [['crystalhall', 0.5]] },
  { len: 60, turn: 0, drop: 14, around: 'land', L: 'cliff', R: 'drop', zone: 6 },
  { len: 190, turn: -56, drop: 16, w: 4, edge: 'pipe', L: 'wall', R: 'hill', pad: [[0.2, 10, 2], [0.45, -10, 2], [0.7, 10, 2]], coin: [[0.2, 0.45, 12, -12], [0.5, 0.8, -12, 12]] },
  { len: 60, turn: 0, drop: 13, w: 8, edge: 'road', L: 'wall', R: 'drop', box: [[0.5, 5]] },
  { len: 120, turn: 66, drop: 14, L: 'drop', R: 'wall', ob: [['boulder', 0.5, 0, 6.5, 4, 0]], coin: [[0.2, 0.8, 5, 5]] },
  { len: 110, turn: -60, drop: 15, L: 'wall', R: 'drop', ob: [['crate', 0.4, -3], ['crate', 0.4, -5], ['crate', 0.44, -4]] },
  { len: 70, turn: 0, drop: 8, ramp: [[0.88, 15, 0, 5]], pad: [[0.4, 0, 3]], show: [['headframe', 0.5, -1]] },
  { len: 110, drop: 32, L: 'wall', R: 'wall', coin: [[0.2, 0.6, 0, 0, 4]] },
  { len: 150, turn: 20, drop: 10, w: 10, L: 'cliff', R: 'cliff', box: [[0.1, 5]], ob: [['saw', 0.45, -3, 4, 3.2, 0], ['saw', 0.6, 3, 4, 3.2, 0.3]], pad: [[0.8, -4], [0.8, 4]] },
  { len: 60, turn: 0, drop: 6, show: [['finish', 0.98]] },
  { len: 170, drop: 1, w: 12 },
];

const tight = (segs: Seg[], k: number): Seg[] => segs.map((s) => (s.turn ? { ...s, turn: s.turn * k } : s));
export const COURSES: readonly Course[] = [
  { id: 'ash', theme: 'ash', def: { id: 'ash', segs: tight(ash, 1.3), runout: 170 } },
  { id: 'ice', theme: 'ice', def: { id: 'ice', segs: tight(ice, 1.3), runout: 170 } },
  { id: 'mine', theme: 'mine', def: { id: 'mine', segs: tight(mine, 1.3), runout: 170 } },
];

/** A mountain without an end: about 20 km of it. The heading stays within 80° of straight down, so it can never meet itself. */
export function endlessDef(seed: number, length = 20000): TrackDef {
  const rng = new Rng(seed * 104729 + 7), segs: Seg[] = [
    { len: 66, drop: 3, w: 9, zone: 0, surf: 'ash', L: 'cliff', R: 'cliff', show: [['gate', 0.6]] }, { len: 90, drop: 18, w: 8, L: 'wall', R: 'drop', coin: [[0.3, 0.8, -3, 3]] }];
  let at = 156, head = 0, last = '', world = rng.int(0, 2), worldLeft = 900;
  const LOOK = [
    { zone: 0, surf: 'ash', obs: ['geyser', 'boulder', 'rock', 'crate'] }, { zone: 3, surf: 'snow', obs: ['snowman', 'boulder', 'icicle', 'snowman'] }, { zone: 6, surf: 'rock', obs: ['saw', 'hammer', 'cart', 'crate'] },
    { zone: 1, surf: 'ash', obs: ['boulder', 'crate', 'geyser', 'rock'] },
  ] as const;
  const sides = (): Pick<Seg, 'L' | 'R'> => { const a = rng.pick(['wall', 'hill', 'cliff', 'hill'] as const), b = rng.pick(['drop', 'hill', 'drop', 'wall'] as const); return rng.chance(0.5) ? { L: a, R: b } : { L: b, R: a }; };
  const bend = (max: number): number => { const t = rng.range(max * 0.45, max) * rng.sign(), h = head + t; const r = Math.abs(h) > 80 ? -t : t; head += r; return Math.abs(head) > 80 ? (head -= r, 0) : r; };
  const put = (hard: number, n: number): Pick<Put, 'ob'> => { const L = LOOK[world], ob: Put['ob'] = []; for (let i = 0; i < n; i++) { const k = rng.pick(L.obs) as ObstacleKind, p = 4.6 - hard * 1.4, t = (i + 0.6) / (n + 0.3);
    ob.push(k === 'boulder' ? [k, t, 0, 6.3, p, rng.next()] : k === 'saw' ? [k, t, 0, 4.6, p, rng.next()] : k === 'hammer' ? [k, t, 0, 0, p - 0.6, rng.next()] : k === 'cart' ? [k, t, rng.sign() * 2.8, 14, 5, rng.next()] : [k, t, rng.range(-4.5, 4.5), 0, k === 'geyser' ? 3.2 : 3.4, rng.next()]); } return { ob }; };
  const wave = (w: number): Pick<Put, 'coin'> => { const a = rng.range(-w, w); return { coin: [[0.2, 0.75, a, -a]] }; };
  const box = (t = 0.1): Pick<Put, 'box'> => ({ box: [[t, 4]] });
  type Make = (hard: number) => Seg[];
  const make: Record<string, Make> = {
    straight: (h) => [{ len: rng.range(80, 120), turn: 0, drop: rng.range(14, 24), w: 8 - h, ...sides(), ...put(h, 1 + Math.round(h * 3)), ...wave(4), pad: rng.chance(0.6) ? [[0.8, rng.range(-3, 3)]] : [] }],
    curve: (h) => [{ len: rng.range(100, 150), turn: bend(80), drop: rng.range(11, 16), w: 8 - h * 1.2, edge: rng.chance(0.5) ? 'gutter' : 'road', ...sides(), ...wave(5), ...put(h, Math.round(h * 2)) }, { len: 30, turn: 0, edge: 'road' }],
    snake: (h) => { const a = bend(55), out: Seg[] = [{ len: 90, turn: a, drop: 14, w: 8 - h, ...sides(), ...box(0.15) }]; out.push({ len: 100, turn: -a, drop: 15, ...put(h, 1 + Math.round(h * 2)) }); head -= a; return out; },
    pipe: () => [{ len: rng.range(150, 220), turn: bend(60), drop: 15, w: 4, edge: 'pipe', L: 'hill', R: 'hill', pad: [[0.25, 10, 2], [0.5, -10, 2], [0.75, 10, 2]], coin: [[0.2, 0.45, 12, -12], [0.55, 0.8, -12, 12]] }, { len: 40, turn: 0, drop: 14, w: 8, edge: 'road' }],
    tube: () => [{ len: 24, turn: 0, L: 'cliff', R: 'cliff' }, { len: rng.range(140, 200), turn: bend(50), drop: 15, w: 1.5, edge: 'tube', pad: [[0.3, -8, 2.5], [0.65, 8, 2.5]], coin: [[0.1, 0.5, -10, 10], [0.55, 0.9, 10, -10]], show: [['tubeglow', 0.5]] }, { len: 50, turn: 0, drop: 15, w: 8, edge: 'road' }],
    cave: (h) => [{ len: 40, turn: 0, L: 'cliff', R: 'cliff', drop: 15 }, { len: rng.range(140, 190), turn: bend(56), drop: 14, w: 7.5, around: 'cave', ...put(h, 2 + Math.round(h * 2)), ...box(0.5), show: [['lamps', 0.5]] }, { len: 40, turn: 0, around: 'land' }],
    jump: (h) => [{ len: 60, turn: 0, drop: 13, w: 8, L: 'wall', R: 'wall', pad: [[0.5, 0, 3.4]], ...box(0.05) }, { len: 26, drop: -7, ramp: [[0.92, 14.5]], show: [['sign_jump', 0.1]] }, { len: 24 + h * 10, drop: 4, gap: true, show: [[world === 0 || world === 2 ? 'lavariver' : 'chasm', 0.5]] }, { len: 90, drop: 25, ...sides(), ...wave(4) }],
    kick: () => [{ len: 70, turn: 0, drop: 9, w: 8, pad: [[0.45, 0, 3]], ramp: [[0.9, rng.range(12, 16), 0, 5]], ...sides() }, { len: 100, drop: 31, coin: [[0.2, 0.6, 0, 0, 4]] }],
    bridge: (h) => [{ len: 24, turn: 0, drop: 12 }, { len: rng.range(70, 110), turn: 0, drop: 9, w: 6.6, bridge: h > 0.35 ? 'old' : true, L: 'drop', R: 'drop', ...wave(3), show: [['chasm', 0.5]] }, { len: 40, drop: 15, w: 8 }],
    loop: () => [{ len: 60, turn: 0, drop: 14, pad: [[0.6, 0, 3.5]], L: 'drop', R: 'drop' }, { len: 124, turn: 0, drop: 7, w: 5, loop: true, edge: 'gutter', coin: [[0.1, 0.9, 0, 0]], show: [['ringlights', 0.5]] }, { len: 60, drop: 18, w: 8, edge: 'road' }],
    screw: () => [{ len: 50, turn: 0, drop: 14, pad: [[0.6, 0, 3.5]], L: 'drop', R: 'drop' }, { len: 170, turn: 0, drop: 12, w: 5.5, roll: 360 * rng.sign(), edge: 'gutter', coin: [[0.15, 0.85, 0, 0]], show: [['ringlights', 0.5]] }, { len: 60, drop: 18, w: 8, edge: 'road' }],
  };
  const names = Object.keys(make);
  while (at < length) {
    const hard = Math.min(1, at / 6000); let name = rng.pick(names); if (name === last || (name === 'loop' || name === 'screw') && rng.chance(0.4)) name = rng.pick(['curve', 'snake', 'straight', 'kick'].filter((x) => x !== last));
    last = name; const part = make[name](hard);
    if ((worldLeft -= part.reduce((s, x) => s + x.len, 0)) < 0) { world = (world + rng.int(1, 3)) % 4; worldLeft = rng.range(700, 1100); }
    const L = LOOK[world]; part[0] = { ...part[0], zone: L.zone, surf: L.surf as Seg['surf'] };
    if (rng.chance(0.35)) part[0] = { ...part[0], ...box(0.2) };
    for (const s of part) { segs.push({ turn: 0, ...s, len: Math.round(s.len) }); at += s.len; }
  }
  segs.push({ len: 200, turn: 0, drop: 5 });
  return { id: `endless-${seed}`, segs, runout: 100 };
}

const cache = new Map<string, Track>();
export function courseTrack(n: number): Track { const c = COURSES[n - 1]; let t = cache.get(c.id); if (!t) cache.set(c.id, (t = new Track(c.def))); return t; }

/** What is wrong with a track, in words. Empty = fine. Used by the tests, for the three tracks and for every endless seed. */
export function faults(t: Track): string[] {
  const out: string[] = [], bad = (s: string): void => { if (out.length < 12) out.push(s); };
  for (const p of t.paths) for (let i = 1; i < p.n; i++) {
    const o = i * 3, d = Math.hypot(p.P[o] - p.P[o - 3], p.P[o + 1] - p.P[o - 2], p.P[o + 2] - p.P[o - 1]); if (!(d > 0.6 && d < 1.5)) bad(`path ${p.index} breaks at ${i}: step ${d}`);
    if (Math.abs(p.kh[i]) > 1 / 26) bad(`path ${p.index} bends too hard at ${i}: radius ${(1 / Math.abs(p.kh[i])).toFixed(0)}`);
    const turn = p.T[o] * p.T[o - 3] + p.T[o + 1] * p.T[o - 2] + p.T[o + 2] * p.T[o - 1]; if (turn < 0.97) bad(`path ${p.index} has a kink at ${i}`);
    if (p.fl[i] + p.rad[i] * p.al[i] < 4 || p.fr[i] + p.rad[i] * p.ar[i] < 4) bad(`path ${p.index} is too narrow at ${i}`);
  }
  // no two pieces of road through each other
  const CELL = 40, grid = new Map<string, [number, number][]>();
  for (const p of t.paths) for (let i = 0; i < p.n; i += 5) { const k = `${Math.floor(p.P[i * 3] / CELL)},${Math.floor(p.P[i * 3 + 2] / CELL)}`; (grid.get(k) ?? grid.set(k, []).get(k)!).push([p.index, i]); }
  for (const p of t.paths) for (let i = 0; i < p.n; i += 5) {
    const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2], w = p.fl[i] + p.rad[i];
    for (let cx = -1; cx <= 1; cx++) for (let cz = -1; cz <= 1; cz++) for (const [pi, j] of grid.get(`${Math.floor(x / CELL) + cx},${Math.floor(z / CELL) + cz}`) ?? []) {
      if (pi < p.index || (pi === p.index && j - i < 130)) continue; const q = t.paths[pi];
      const h = Math.hypot(q.P[j * 3] - x, q.P[j * 3 + 2] - z), v = Math.abs(q.P[j * 3 + 1] - y), near = pi !== p.index && Math.min(j, q.n - j) < 60; if (!near && h < w + q.fl[j] + q.rad[j] - 3 && v < 11) bad(`path ${p.index} at ${i} meets path ${pi} at ${j}`);
    }
  }
  for (const g of t.gaps) if (!t.ramps.some((r) => r.path === g.path && r.s <= g.a && r.s > g.a - 8)) bad(`gap at ${g.a} has no ramp`);
  return out;
}
export type { Fork };
