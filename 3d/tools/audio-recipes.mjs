// What goes into every sound. Layers are balanced by loudness: g = dB against the main layer. Rates below 1 make things deeper and bigger.
import { clip as c, mix, texture, scatter, layer } from './build-audio.mjs';

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const each = (list, f) => list.map(f);
/** A small glass bell at any pitch, made from two Kenney glass sounds (7337 Hz and 1917 Hz as recorded). */
const chime = (midi, at = 0, g = 0, len = 0.9) => mix([
  c('interface/glass_004', { rate: hz(midi) / 7337, max: len, out: len * 0.6 }), c('interface/glass_001', { rate: hz(midi) / 1917, g: -5, max: 0.25 }), c('interface/glass_004', { rate: hz(midi + 19) / 7337, g: -16, max: len * 0.4, out: len * 0.3 }),
], { at }).map((v) => v * 10 ** (g / 20));
const tune = (notes, step, g = 0, len = 0.9) => notes.map((m, i) => at(chime(m, 0, g, len), i * step));
function at(x, t) { x.at0 = t; return x; }
/** A real bell: a small one slowed down. */
const bell = (rate, len, g = 0, t = 0) => c('cc100/bell_01', { rate, max: len, out: len * 0.7, g, at: t });
const swish = (n, rate, o = {}) => c(`swishes/swish-${n}`, { rate, in: 0.006, out: 0.04, ...o });
/** The air in a swing. The swishes alone are so low that a tablet speaker would not play them. */
const air = (n, rate, o = {}) => c(`avalanche/woosh${n}`, { rate, in: 0.004, out: 0.05, ...o });
const HIT = 'sfx100v2_', BR = 'bfh1_';

export const SFX = {
  // ---------------------------------------------------------------- feet
  step_stone: { make: () => each(['L1', 'L2', 'R1', 'R2', 'L3'], (s, i) => mix([c(`fantozzi/Fantozzi-Stone${s}`, { lp: 7000, hp: 150, max: 0.24, out: 0.1 }), c(`rpg50/footstep0${i}`, { g: -6, rate: 1.15 })])) },
  step_grass: { make: () => each(['L1', 'L2', 'R1', 'R3', 'L3'], (s, i) => mix([c(`fantozzi/Fantozzi-Sand${s}`, { lp: 4200, hp: 200, rate: 0.95, max: 0.26, out: 0.12 }), c(`rpg50/footstep0${i + 4}`, { g: -8, rate: 0.9 })])) },
  step_wood: { make: () => each([1, 2, 3, 4], (s, i) => mix([c(`cc100v2/${HIT}footstep_wood_0${s}`, { max: 0.26 }), c(`rpg50/footstep0${i}`, { g: -5 }), c(`metalwood/wood_hit_07`, { g: -13, rate: 0.62 + i * 0.05 })])) },
  step_snow: { make: () => [...each([1, 3, 4], (s) => mix([c(`drysnow/snow_step_dry-0${s}`, { hp: 220, max: 0.32, out: 0.12 }), c(`rpg50/footstep0${s}`, { g: -10, rate: 0.8 })])), ...each([5, 7], (s) => mix([c(`wetsnow/snow_step_wet-0${s}`, { hp: 250, lp: 6500, rate: 0.85, max: 0.3 }), c(`rpg50/footstep0${s}`, { g: -10, rate: 0.8 })]))] },
  jump: { make: () => each([10, 11, 13], (s, i) => mix([swish(s, 0.62 + i * 0.05, { rev: false }), c('rpg50/cloth4', { g: -5, hp: 200, max: 0.18 }), c('kenney3d/jump', { g: -9, rate: 0.8 + i * 0.05 })])) },
  double_jump: { make: () => each([0, 1], (i) => mix([swish(9, 1.05 + i * 0.1), swish(11, 0.75, { at: 0.05 }), c(`cc100v2/${HIT}air_03`, { g: -7, lp: 7000 }), at(chime(86 + i * 2, 0, -10, 0.35), 0.04)], { room: [0.4, -16] })) },
  land: { make: () => each([4, 2, 1], (s, i) => mix([c(`cc100v2/${HIT}footstep_wood_0${s}`, { rate: 0.8 }), c('creature2/stomp_01', { g: -5, rate: 1.3 }), c(`fantozzi/Fantozzi-Stone${['R1', 'L2', 'R3'][i]}`, { g: -7, lp: 5000 }), c('rpg50/cloth1', { g: -10, hp: 200, max: 0.25 })])) },
  dash: { make: () => each([9, 7], (s, i) => mix([swish(s, 0.7, { at: 0.02, g: -3 }), air(0, 0.5 + i * 0.05), air(1, 0.4, { g: -2, at: 0.05 }), c(`cc100v2/${HIT}air_02`, { g: -3, lp: 5200, hp: 300, rate: 0.9 + i * 0.12, max: 0.45, out: 0.3 })], { room: [0.35, -18] })) },
  grab_ledge: { make: () => each([1, 3], (s) => mix([c(`rpg50/bookPlace${s}`, {}), c('rpg50/handleSmallLeather2', { g: -5, lp: 6000 }), c('rpg80/stones_04', { g: -13, rate: 1.1 })])) },

  // ---------------------------------------------------------------- treasure
  coin: { make: () => each([0, 1], (i) => mix([...tune([88, 93], 0.055, 0, 0.45), c(`rpg80/item_coins_0${1 + 2 * i}`, { g: -12, hp: 3000, max: 0.25 })], { room: [0.4, -18], max: 0.7, out: 0.2 })) },
  crystal: { make: () => each([[84, 88, 91], [84, 88, 95]], (n) => mix([...tune(n, 0.06, 0, 0.8), c('cc100/bell_02', { g: -14, rate: 0.8, at: 0.12 })], { room: [0.9, -13], max: 1.3, out: 0.4 })) },
  gem_big: { make: () => [mix([...tune([79, 83, 86, 91, 95], 0.075, 0, 1.1), bell(0.42, 1.6, -7, 0.3), c('ui/chimes', { g: -11, at: 0.2, rate: 0.8 })], { room: [1.4, -11], max: 2.2, out: 0.8 })] },
  checkpoint: { make: () => [mix([at(chime(79, 0, 0, 0.9), 0), at(chime(83, 0, -1, 0.9), 0.11), at(chime(86, 0, 0, 1.2), 0.22), c('jingles/jingles_PIZZA10', { g: -3, rate: 1 }), c('rpg80/spell_fire_07', { g: -10, at: 0.05 })], { room: [1, -13], max: 1.7, out: 0.6 })] },
  chest: { make: () => [mix([c('rpg50/metalLatch', { g: -4 }), c('rpg50/doorOpen_1', { rate: 0.85, at: 0.08 }), c('rpg50/creak1', { g: -8, rate: 0.8, at: 0.1 }), ...tune([79, 84, 88, 91, 96], 0.07, -5, 1).map((x) => at(x, x.at0 + 0.5)), c('ui/chimes', { g: -12, at: 0.75 })], { room: [1.1, -13], max: 2.4, out: 0.8 })] },
  item_pickup: { make: () => [mix([...tune([79, 84, 91], 0.045, 0, 0.5), c('water/bubble_02', { g: -5, rate: 1.7 })], { room: [0.4, -16], max: 0.75, out: 0.25 })] },
  item_use: { make: () => [mix([swish(9, 0.8), c('rpg80/spell_01', { g: -2 }), c('interface/maximize_006', { g: -7, rate: 1.4 })], { room: [0.5, -15], max: 0.9, out: 0.3 })] },
  shield: { make: () => [mix([c('teleport', { g: 0, rate: 1.35, max: 0.9, out: 0.4 }), bell(0.5, 1, -4, 0.06), at(chime(74, 0, -6, 1), 0.08), at(chime(81, 0, -7, 1), 0.14)], { room: [0.9, -12], max: 1.4, out: 0.6 })] },
  freeze: { make: () => [mix([c('freeze', { max: 1.5, out: 0.5 }), c('icespells/coldsnap', { g: -2, max: 0.8, out: 0.3 }), c('iceshatter/LedasLuzta', { g: -6, at: 0.32 }), at(chime(96, 0, -9, 0.8), 0.3)], { room: [0.8, -15], max: 1.8, out: 0.5 })] },
  portal: { make: () => [mix([c('teleport', { rate: 0.8 }), c('spaceportal/1', { from: 2.6, len: 2, g: -3, in: 0.4, out: 0.8, rate: 1.1 }), c('avalanche/spell0', { g: -7, at: 0.2 })], { room: [1.3, -12], max: 2.4, out: 0.9 })] },
  bell: { make: () => [mix([bell(0.17, 3.4), bell(0.34, 2.4, -9), bell(0.085, 3.4, -9), c('metalwood/metal_hit_02', { g: -14, rate: 0.5, max: 0.2 })], { room: [1.8, -16], max: 3.6, out: 1.6 })] },

  // ---------------------------------------------------------------- blocks
  pad: { make: () => each([5, 7], (s, i) => mix([c(`cc100/spring_0${s}`, { rate: 1.1 + i * 0.1 }), swish(9, 0.7, { g: -3, at: 0.03 }), c('interface/maximize_008', { g: -5, rate: 1.1, at: 0.02 })], { room: [0.3, -18], max: 0.7, out: 0.2 })) },
  crumble: { make: () => each([[3, '05'], [2, '07'], [1, '09']], ([s, r], i) => mix([c(`rpg80/stones_0${s}`, { rate: 0.8 }), c('cavein', { from: 0.6 + i, len: 1, g: -3, in: 0.05, out: 0.5 }), c(`breaking/${BR}rock_falling_${r}`, { g: -6, at: 0.12, rate: 0.8 })], { max: 1.2, out: 0.4 })) },
  break_block: { make: () => each([1, 2, 3], (s) => mix([c('rockbreak', { rate: 0.95 + s * 0.05 }), c(`cc100v2/${HIT}stones_0${s}`, { g: -4, at: 0.02 }), c('kenney3d/break', { g: -5 }), c(`breaking/${BR}wood_hit_02`, { g: -4, rate: 0.9 })], { max: 0.7, out: 0.2 })) },
  place_block: { make: () => each([1, 2, 3], (s) => mix([c(`rpg50/bookPlace${s}`, { rate: 0.95 }), c('metalwood/wood_hit_05', { g: -5, rate: 0.8 + s * 0.06 }), c('cc100/plop_02', { g: -10, rate: 0.8 })], { max: 0.35 })) },
  dig: { make: () => each([0, 1, 2], (i) => mix([c('shovel', { lp: 7500, hp: 150, rate: 0.85 + i * 0.08, max: 0.45, out: 0.2 }), c(`fantozzi/Fantozzi-Sand${['L1', 'R1', 'R2'][i]}`, { g: -2, at: 0.06, rate: 0.8 }), c('rpg50/bookPlace2', { g: -5, rate: 0.7 + i * 0.05 })], { max: 0.5, out: 0.2 })) },

  // ---------------------------------------------------------------- fight
  swing_light: { make: () => each([9, 7, 4, 8, 6], (s, i) => mix([air(i % 3, 0.8 + i * 0.06), swish(s, 1, { g: -2 }), c(`cc100v2/${HIT}air_03`, { g: -8, rate: 0.9 + i * 0.05, lp: 6000, max: 0.2, out: 0.1 }), c(`rpg50/knifeSlice${i % 2 ? '2' : ''}`, { g: -14, max: 0.25, out: 0.15, rate: 1.2 })])) },
  swing_heavy: { make: () => each([9, 7, 5], (s, i) => mix([air(i, 0.42), air((i + 1) % 3, 0.33, { g: -2, at: 0.04 }), swish(s, 0.6, { g: -3 }), c(`cc100v2/${HIT}air_02`, { g: -5, lp: 3200, hp: 250, rate: 0.7 + i * 0.08, max: 0.4, out: 0.25 })])) },
  hit: { make: () => each([['01', '08'], ['02', '06'], ['01', '03'], ['02', '08'], ['03', '02']], ([a, b], i) => mix([c(`cc100v2/${HIT}hit_${a === '03' ? '01' : a}`, { rate: 0.95 + i * 0.04 }), c(`breaking/${BR}hit_${b}`, { g: -3 }), c('cc100/hit_03', { g: -5, rate: 1.1 - i * 0.05 }), c('rpg50/chop', { g: -10 })], { max: 0.4, out: 0.15 })) },
  hit_heavy: { make: () => each(['03', '04', '02'], (s, i) => mix([c(`cc100/slam_${s}`, { rate: 0.9 }), c(`breaking/${BR}hit_07`, { g: -2, rate: 0.9 }), c('bang/bang_03', { g: -5, rate: 0.9 + i * 0.1, max: 0.5, out: 0.3 }), c(`cc100v2/${HIT}hit_01`, { g: -3, rate: 0.8 })], { room: [0.5, -17], max: 0.9, out: 0.3 })) },
  block: { make: () => each(['01', '03', '04', '02'], (s, i) => mix([c(`breaking/${BR}metal_hit_0${2 + (i % 4)}`, {}), c(`cc100v2/${HIT}metal_hit_01`, { g: -2, rate: 1 + i * 0.05 }), c(`metalwood/metal_hit_${s}`, { g: -6 }), c('metalwood/wood_hit_08', { g: -4 })], { room: [0.35, -18], max: 0.6, out: 0.25 })) },
  hurt: { make: () => each(['05', '07', '06'], (s) => mix([c(`creature2/human_${s}`, { rate: 1.18, max: 0.5, out: 0.15 }), c('avalanche/hit0', { g: -2, rate: 1.2 }), c('rpg50/dropLeather', { g: -8 })], { max: 0.6, out: 0.15 })) },
  ko: { deep: true, make: () => [mix([c('cc100/slam_03', { rate: 0.75 }), c('bang/bang_03', { g: -1, rate: 0.75 }), c('cc100/gong_02', { g: -4, rate: 0.8 }), c('jingles/jingles_HIT07', { g: -3, rate: 0.84 }), c('levelup/Downer01', { g: -8, at: 0.14 })], { room: [1.3, -13], max: 1.9, out: 0.7 })] },
  explosion: { deep: true, make: () => each([0, 1, 2], (i) => mix([c('chunky', { max: 2.2, out: 1.2, rate: 0.95 + i * 0.12, drive: 2 }), c(`bang/bang_0${[1, 4, 6][i]}`, { g: -2, rate: 0.7, drive: 2 }), c('synthexp', { g: -6, hp: 40 }), c(`rpg80/stones_0${i + 1}`, { g: -12, at: 0.35, rate: 0.7 })], { room: [1.2, -16], max: 2.4, out: 1 })) },
  whoosh: { make: () => each([0, 1, 2], (i) => mix([c(`cc100v2/${HIT}air_02`, { lp: 4500, hp: 250, rate: 0.75 + i * 0.12, max: 0.9 }), air(i, 0.24, { g: -1, at: 0.08, in: 0.05, out: 0.2 }), swish([9, 7, 5][i], 0.5, { g: -5, at: 0.1 })], { swell: 0.35, max: 0.8 })) },
  giggle: { make: () => [c('giggle', { from: 0.35, len: 1.35, in: 0.05, out: 0.3 }), c('giggle', { from: 2.13, len: 1.3, in: 0.05, out: 0.3 }), c('laugh', { from: 0.45, len: 1.25, in: 0.03, out: 0.35 })] },
  npc_voice: { make: () => each([1, 2, 3, 4, 5, 6, 7, 8], (s) => mix([c(`creature1/cute_0${s}`, {})], { room: [0.2, -20] })) },

  // ---------------------------------------------------------------- lava, weather, big things
  splash_lava: { make: () => each([4, 1], (s, i) => mix([c('water/splash_04', { from: 0.17, rate: 0.7 + i * 0.1, in: 0.01 }), c(`water/splash_0${s === 4 ? 1 : 2}`, { g: -2, rate: 0.6, lp: 4000 }), c('rpg80/spell_fire_05', { g: -2, rate: 0.85, at: 0.08 }), c('cc100v2/sfx100v2_air_01', { g: -9, lp: 6500, at: 0.2, max: 1.1, out: 0.9 }), c('water/bubble_01', { g: -5, rate: 0.5, at: 0.45 })], { room: [0.6, -18], max: 1.7, out: 0.6 })) },
  lava_bubble: { make: () => each(['01', '02', '01', '02'], (s, i) => mix([c(`water/bubble_${s}`, { rate: 0.45 + i * 0.09 }), c('cc100/plop_02', { g: -6, rate: 0.42 + i * 0.05, at: 0.05 }), c('rpg80/creature_slime_02', { g: -9, rate: 0.6, lp: 1800 })], { max: 0.9, out: 0.3 })) },
  lava_loop: { loop: () => layer(texture('water/loop_bubbles_1', 7, { rate: 0.4 }), texture('rumblefx', 7, { hp: 60, lp: 420, g: -3 }), texture('fireplace', 7, { hp: 300, g: -13 }), scatter(['water/bubble_01', 'water/bubble_02'], 7, 9, { rate: 0.5, g: -1 }), scatter(['cc100/plop_02'], 7, 5, { rate: 0.4, g: -4, seed: 11 })) },
  rumble_loop: { loop: () => layer(texture('rumblefx', 7, { hp: 40, rate: 1.4 }), texture('cc100v2/sfx100v2_thunder_01', 7, { from: 0.4, to: 4.2, g: -2, lp: 700, fade: 0.8 }), texture('cavein', 7, { rate: 0.5, lp: 500, g: -6, from: 0.4 })) },
  wind_loop: { loop: () => layer(texture('cc100v2/sfx100v2_loop_ambient_01', 9, { hp: 160, lp: 3200, fade: 0.9 }), texture('wind1', 9, { from: 8, g: -1 }), texture('wind1', 9, { from: 28, rate: 0.7, g: -5 }), scatter(['avalanche/gust'], 9, 2, { rate: 0.8, g: 0, seed: 5 })) },
  fire_loop: { loop: () => layer(texture('fireplace', 7, { hp: 420, g: 0 }), texture('fireplace', 7, { hp: 120, lp: 420, g: -9 }), texture('rpg80/spell_fire_03', 7, { from: 0.3, to: 1.4, hp: 300, lp: 5000, g: -8, rate: 0.7, fade: 0.5 })) },
  board_loop: { loop: () => layer(texture('cc100v2/sfx100v2_loop_ambient_03', 5, { fade: 0.8 }), texture('wind1', 5, { from: 20, rate: 1.7, g: -2 }), texture('cc100v2/sfx100v2_air_01', 5, { from: 0.3, to: 2, hp: 700, lp: 4500, g: -9 })) },
  board_boost: { make: () => [mix([c('rpg80/spell_fire_04', { rate: 0.95 }), c('interface/maximize_006', { g: -4, rate: 0.6 }), air(0, 0.28, { g: -2 }), c('bang/shot_02', { g: -7, rate: 0.7 }), c(`cc100v2/${HIT}air_01`, { g: -6, lp: 7000, max: 1, out: 0.8 })], { room: [0.5, -17], max: 1.3, out: 0.5 })] },
  board_land: { make: () => each([1, 2], (s) => mix([c(`cc100v2/${HIT}wood_hit_0${s}`, { rate: 0.85 }), c('cc100/slam_02', { g: -5 }), c('cc100/spring_05', { g: -10, rate: 1.3 }), c(`fantozzi/Fantozzi-Sand${s === 1 ? 'L1' : 'R1'}`, { g: -7, at: 0.03 })], { max: 0.5, out: 0.2 })) },
  dragon_wing: { deep: true, make: () => each([0, 1, 2], (i) => mix([c('dragonflap', { rate: 3.4 + i * 0.4, drive: 3, hp: 60, g: -2 }), air(i, 0.22, { in: 0.05, out: 0.25 }), c('rpg50/cloth1', { g: -1, rate: 0.5, hp: 150, lp: 3500 }), c(`cc100v2/${HIT}air_02`, { g: -5, hp: 250, lp: 2200, rate: 0.5, max: 0.7, out: 0.4 })], { max: 0.85, out: 0.35 })) },
  dragon_fire: { make: () => [mix([c('rpg80/spell_fire_03', { rate: 0.7 }), c('rpg80/spell_fire_06', { g: -2, rate: 0.55, at: 0.2 }), c(`cc100v2/${HIT}air_01`, { g: -4, lp: 5000, rate: 0.9, in: 0.2, out: 1 }), c('gorilla/gorilla_snarl_03', { g: -8, rate: 0.42, drive: 3, lp: 1500, max: 2 }), c('bang/bang_03', { g: -6, rate: 0.6 })], { room: [0.9, -16], max: 2.7, out: 1 })] },
  dragon_roar: { deep: true, make: () => [
    mix([c('gorilla/gorilla_roar', { rate: 0.5, drive: 2.5 }), c('monster_roar', { from: 0.1, len: 3, rate: 1.25, g: -1, hp: 45, drive: 3 }), c('creature1/scream_02', { g: -4, rate: 0.45, lp: 5500, drive: 2 }), c('creature2/roar_06', { g: -4, rate: 0.5, drive: 2 })], { room: [1.8, -12], max: 3.2, out: 1.3 }),
    mix([c('gorilla/gorilla_snarl_03', { rate: 0.46, drive: 3 }), c('troll', { from: 7.12, len: 1.6, g: -2, rate: 0.72, drive: 2, out: 0.3 }), c('creature1/scream_01', { g: -4, rate: 0.42, lp: 5500, drive: 2 }), c('creature2/roar_05', { g: -3, rate: 0.6, drive: 2 })], { room: [1.8, -12], max: 3.2, out: 1.3 })] },
  giant_roar: { deep: true, make: () => [
    mix([c('gorilla/gorilla_roar', { rate: 0.34, drive: 3 }), c('monster_roar', { from: 0.1, len: 4, rate: 1, g: 0, hp: 40, drive: 3.5 }), c('avalanche/big_monster_death', { g: -4, rate: 0.75, max: 3, out: 1, drive: 2 }), c('rpg80/creature_roar_02', { g: -3, rate: 0.45, drive: 3 }), c('creature1/scream_01', { g: -7, rate: 0.27, lp: 4500, drive: 2 }), c('rumblefx', { from: 5, len: 3, g: -8, in: 0.5, out: 1.5 })], { room: [2.6, -10], max: 4.4, out: 1.8 }),
    mix([c('troll', { from: 7.12, len: 1.65, rate: 0.5, drive: 3, out: 0.6 }), c('rpg80/creature_roar_03', { g: -2, rate: 0.5, drive: 3 }), c('gorilla/gorilla_snarl_02', { g: -3, rate: 0.34, drive: 3 }), c('monster_roar', { from: 1.5, len: 3, rate: 0.9, g: -3, hp: 40, drive: 3 }), c('creature1/scream_02', { g: -7, rate: 0.27, lp: 4500, drive: 2 })], { room: [2.6, -10], max: 4.4, out: 1.8 })] },
  giant_slam: { deep: true, make: () => each([0, 1], (i) => mix([c('cc100/slam_03', { rate: 0.5, drive: 3 }), c('chunky', { g: 0, rate: 0.75 + i * 0.1, max: 2.2, out: 1.4, drive: 2.5 }), c('distant', { g: -6, rate: 2, drive: 3 }), c(`rpg80/stones_0${i + 2}`, { g: -8, at: 0.12, rate: 0.6 }), c('cavein', { from: 0.8 + i, len: 1.8, g: -7, at: 0.1, rate: 0.8, in: 0.1, out: 1 })], { room: [1.8, -13], max: 3, out: 1.3 })) },

  // ---------------------------------------------------------------- people and signals
  crowd_cheer: { make: () => each([0, 1], (i) => mix([c('applause', { from: 6 + i * 8, len: 3.4, in: 0.25, out: 1.5 }), c('crowdshout', { from: 5 + i * 9, len: 3.2, g: 0, in: 0.2, out: 1.5, hp: 200, rate: 1.12 }), c('creature1/ooh', { g: -9, rate: 1.3, at: 0.15 })], { room: [1, -16], max: 3.6, out: 1.5 })) },
  countdown: { make: () => [mix([at(chime(79, 0, 0, 0.5), 0), c('metalwood/wood_hit_07', { g: -2, rate: 1.4 }), c('jingles/jingles_HIT08', { g: -6, max: 0.12, out: 0.05 })], { room: [0.4, -18], max: 0.6, out: 0.25 })] },
  go: { make: () => [mix([at(chime(91, 0, 0, 1.2), 0), at(chime(86, 0, -2, 1.2), 0), at(chime(79, 0, -2, 1.2), 0), c('jingles/jingles_HIT07', { g: 0, rate: 1 }), c('cc100/gong_01', { g: -9, rate: 1.2 }), swish(9, 0.4, { g: -6, at: 0.02 })], { room: [1, -14], max: 1.5, out: 0.7 })] },
  win: { make: () => [mix([c('jingles/jingles_STEEL10', {}), c('jingles/jingles_PIZZA10', { g: -1 }), at(chime(79, 0, -3, 1.4), 0.36), at(chime(83, 0, -4, 1.4), 0.36), at(chime(86, 0, -4, 1.4), 0.36), at(chime(91, 0, -4, 1.4), 0.48), c('jingles/jingles_HIT07', { g: -5, at: 0.35 }), c('applause', { from: 10, len: 2, g: -9, at: 0.35, in: 0.2, out: 1.4 })], { room: [1.2, -13], max: 2.5, out: 1 })] },
  lose: { make: () => [mix([c('jingles/jingles_STEEL11', { rate: 0.75 }), c('jingles/jingles_PIZZA11', { g: 0, rate: 0.75 }), c('cc100/gong_02', { g: -10, rate: 0.7, at: 0.5 })], { room: [1.2, -14], max: 2, out: 0.9 })] },
  ui_move: { level: -17, make: () => [mix([c('interface/select_002', { keep: true }), c('metalwood/wood_hit_07', { g: -6, rate: 1.9, max: 0.08 })]), mix([c('interface/select_002', { keep: true, rate: 1.06 }), c('metalwood/wood_hit_07', { g: -6, rate: 2, max: 0.08 })])] },
  ui_click: { make: () => [mix([c('ui/click_3', {}), c('metalwood/wood_hit_07', { g: -4, rate: 1.3, max: 0.15 }), at(chime(86, 0, -12, 0.25), 0.01)], { max: 0.28, out: 0.1 })] },
  ui_back: { make: () => [mix([c('ui/click_3', { rate: 0.72 }), c('rpg50/bookFlip3', { g: -9 })], { max: 0.3, out: 0.1 })] },
  ui_buy: { make: () => [mix([c('rpg50/handleCoins', { g: 0, max: 0.7, out: 0.3 }), ...tune([84, 88, 91], 0.07, -1, 0.9).map((x) => at(x, x.at0 + 0.16)), c('metalwood/wood_hit_07', { g: -6 })], { room: [0.7, -15], max: 1.4, out: 0.5 })] },
  ui_denied: { make: () => [mix([c('interface/drop_002', { rate: 0.45 }), c('interface/drop_002', { rate: 0.38, at: 0.12 }), c('metalwood/wood_hit_09', { g: -4, at: 0 })], { max: 0.45, out: 0.12 })] },
};

const AD = 'adaptive/Juhani Junkala - Adaptive Game Music Demo';
/** loop = seconds of one pass ('whole' = the file is a loop already), lead = where the loop start sits, natural = the recording goes on by itself after the pass. */
export const MUSIC = {
  hub: { loop: 'whole', layers: [{ src: 'wintery-loop', level: -18.5 }] },
  tower: { loop: 112, lead: 4, layers: [{ src: 'tense0', tail: 3.8 }] },
  race: { loop: 'whole', layers: [{ src: 'determined' }] },
  battle: { loop: 117.33333, layers: [{ src: 'qazi', from: 112, natural: true }] },
  boss: { loop: 'whole', layers: [{ src: 'juhani-boss', level: -16.5 }] },
  // Two recordings of the same score, bar for bar: walking and fighting. audio.intensity() blends them.
  flood: { loop: 64, lead: 8, layers: [{ src: `${AD} (part1)`, from: 24, natural: true, level: -18.5 }, { src: `${AD} (part2)`, from: 0, period: 32, level: -17 }] },
  victory: { layers: [{ src: 'victory-cynic', len: 11.4, level: -16 }] },
  defeat: { layers: [{ src: 'defeat-med', from: 21.49, len: 14, in: 0.02, out: 4, level: -18 }] },
};
