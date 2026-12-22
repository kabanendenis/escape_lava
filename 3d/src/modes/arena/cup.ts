// The championship: eight teams, three fights to the trophy. No Three.js here, so the bracket is tested on its own.
// The whole state is small JSON and lives in the save, so leaving the page in the middle loses nothing.
import type { SkillLevel } from '../../core/types';
import { Rng } from '../../core/math';
import type { IconName } from '../../ui/icons';
import type { Text2 } from '../../core/catalog';
import type { ArenaId } from './arenas/base';
import type { Style } from './roster';

export type CupId = 1 | 2 | 3;
export interface Member { name: Text2; skin: string; style: Style; wears?: readonly string[] }
export interface Team { name: Text2; icon: IconName; color: string; /** 0 starts a bracket, 2 waits in the final. */ tier: 0 | 1 | 2; members: Member[] }
const m = (ru: string, en: string, skin: string, style: Style, ...wears: string[]): Member => ({ name: { ru, en }, skin, style, wears });
/** Team 0 is always the player's. */
export const TEAMS: readonly Team[] = [
  { name: { ru: 'Лавобежцы', en: 'Lava Runners' }, icon: 'lava', color: '#ff7a1a', tier: 0, members: [m('Искорка', 'Sparky', 'hero_ranger', 'trickster', 'ember_beanie'), m('Борода', 'Beardo', 'hero_barbarian', 'rusher'), m('Шурупчик', 'Boltie', 'hero_engineer', 'guard')] },
  { name: { ru: 'Костяная дружина', en: 'The Bone Guard' }, icon: 'skull', color: '#d8ccb0', tier: 0, members: [m('Костян', 'Bones', 'hero_skeleton_minion', 'rusher'), m('Мосол', 'Shank', 'hero_skeleton_warrior', 'guard'), m('Рёбрышко', 'Ribs', 'hero_skeleton_minion', 'trickster', 'pumpkin_hat'), m('Позвонок', 'Spiney', 'hero_skeleton_minion', 'thief')] },
  { name: { ru: 'Горячие пирожки', en: 'The Hot Buns' }, icon: 'fire', color: '#e08a3a', tier: 0, members: [m('Пельмень', 'Dumpling', 'hero_barbarian', 'rusher'), m('Ватрушка', 'Muffin', 'hero_mage', 'trickster', 'ember_beanie'), m('Сухарь', 'Crust', 'hero_engineer', 'guard')] },
  { name: { ru: 'Тихие тапки', en: 'Quiet Slippers' }, icon: 'eye', color: '#5a9a86', tier: 1, members: [m('Тапок', 'Slipper', 'hero_rogue_hooded', 'thief'), m('Шорох', 'Rustle', 'hero_rogue', 'trickster'), m('Сквозняк', 'Breeze', 'ninja', 'thief')] },
  { name: { ru: 'Ледяные клыки', en: 'Ice Fangs' }, icon: 'ice', color: '#6fd0ea', tier: 1, members: [m('Клык', 'Fang', 'abyss_champion', 'guard'), m('Буря', 'Storm', 'astro_cat', 'rusher', 'winter_aura')] },
  { name: { ru: 'Базальтовые молоты', en: 'Basalt Hammers' }, icon: 'hammer', color: '#a08a76', tier: 1, members: [m('Гранит', 'Granite', 'basalt_guardian', 'guard'), m('Кирпич', 'Brick', 'hero_barbarian', 'guard', 'frost_hat')] },
  { name: { ru: 'Громовые перья', en: 'Thunder Feathers' }, icon: 'bolt', color: '#f2c53a', tier: 2, members: [m('Комета', 'Comet', 'phoenix', 'trickster', 'solar_aura'), m('Гейзер', 'Geyser', 'lava_surfer', 'rusher'), m('Топтыжка', 'Stomper', 'crater_keeper', 'guard')] },
  { name: { ru: 'Чёрная корона', en: 'The Black Crown' }, icon: 'crown', color: '#c94a3a', tier: 2, members: [m('Обсидиан', 'Obsidian', 'obsidian_monarch', 'rusher', 'phantom_aura'), m('Тень короля', 'King’s Shade', 'crater_phoenix', 'thief')] },
];
/** Rank of the quarter-final, semi-final and final rivals. */
export const CUP_LEVELS: Record<CupId, readonly [SkillLevel, SkillLevel, SkillLevel]> = { 1: [1, 2, 3], 2: [2, 3, 4], 3: [4, 5, 5] };
export const CUP_TROPHY: Record<CupId, string> = { 1: 'axe_obsidian_kb1', 2: 'axe_obsidian_kb2', 3: 'axe_obsidian_kb3' };
export const CUP_COINS: Record<CupId, { fight: number; trophy: number }> = { 1: { fight: 30, trophy: 150 }, 2: { fight: 60, trophy: 400 }, 3: { fight: 110, trophy: 900 } };
const PLACES: Record<CupId, readonly [ArenaId, ArenaId]> = { 1: ['ship', 'frost'], 2: ['gears', 'ship'], 3: ['frost', 'gears'] };

export interface CupState {
  v: 1; cup: CupId; seed: number; players: 1 | 2; allies: number;
  /** Team ids in bracket order; the player is slot 0. */ slots: number[];
  /** rounds[r][k] = score of the k-th fight of stage r, from the upper team's side. */ rounds: [number, number][][];
  /** 0 quarter-final, 1 semi-final, 2 final, 3 over. */ stage: 0 | 1 | 2 | 3;
  retried: boolean; out: boolean; points: number;
}
export function newCup(cup: CupId, seed: number, players: 1 | 2, allies: number): CupState {
  const r = new Rng(seed), by = (t: number): number[] => r.shuffle(TEAMS.map((x, i) => (i > 0 && x.tier === t ? i : -1)).filter((i) => i > 0)), [a, b] = by(0), [c, d, e] = by(1), [f, g] = by(2);
  return { v: 1, cup, seed, players, allies, slots: [0, a, c, d, f, b, e, g], rounds: [], stage: 0, retried: false, out: false, points: 0 };
}
/** Teams that stand in stage r, in order; undefined while a fight is not over. */
export function standing(c: CupState, r: number): (number | undefined)[] {
  let list: (number | undefined)[] = [...c.slots];
  for (let i = 0; i < r; i++) { const res = c.rounds[i]; list = Array.from({ length: list.length / 2 }, (_, k) => (res?.[k] ? (res[k][0] > res[k][1] ? list[k * 2] : list[k * 2 + 1]) : undefined)); }
  return list;
}
export const rival = (c: CupState): number => standing(c, Math.min(2, c.stage))[1]!;
export const cupLevel = (c: CupState): SkillLevel => CUP_LEVELS[c.cup][Math.min(2, c.stage)];
export const cupArena = (c: CupState): ArenaId => (c.stage === 0 || c.stage === 1 ? PLACES[c.cup][c.stage] : 'ring');
/** The player's fight is over. The other fights of this stage are played by the dice. */
export function report(c: CupState, mine: number, theirs: number): 'next' | 'champion' | 'retry' | 'out' {
  c.points += mine * 10 - theirs * 5;
  if (mine < theirs) { if (!c.retried) { c.retried = true; return 'retry'; } c.out = true; }
  const teams = standing(c, c.stage), r = new Rng(c.seed * 7 + c.stage * 131 + 5), res: [number, number][] = [[mine, theirs]];
  for (let k = 1; k < teams.length / 2; k++) { const a = TEAMS[teams[k * 2]!], b = TEAMS[teams[k * 2 + 1]!], first = a.tier !== b.tier ? a.tier > b.tier : r.chance(0.5), l = r.int(0, 2); res.push(first ? [3, l] : [l, 3]); }
  c.rounds[c.stage] = res;
  if (c.out) return 'out';
  c.stage = (c.stage + 1) as CupState['stage']; return c.stage === 3 ? 'champion' : 'next';
}
export function parseCup(raw: unknown): CupState | null {
  if (typeof raw !== 'string') return null;
  try { const c = JSON.parse(raw) as CupState; return c.v === 1 && [1, 2, 3].includes(c.cup) && Array.isArray(c.slots) && c.slots.length === 8 && c.slots.every((i) => Number.isInteger(i) && !!TEAMS[i]) && Array.isArray(c.rounds) && c.stage >= 0 && c.stage <= 3 ? c : null; } catch { return null; }
}
