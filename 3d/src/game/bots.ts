// What makes a bot a Нуб or a Легенда. Skill changes how it thinks, never its health or damage:
// bots run the same motor and swing the same swords as the player.
import { defineStrings } from '../core/i18n';
import type { Rng } from '../core/math';
import type { SkillLevel } from '../core/types';

export interface Skill {
  /** Seconds between noticing something and acting on it. */
  reaction: number;
  /** Fraction of full running speed. Never above 1.03. */
  speed: number;
  /** Chance per decision to do something silly. */
  mistake: number;
  /** Metres by which a jump or landing spot may be off. */
  jumpError: number;
  /** 0..1: how eager to attack, to dodge what it sees coming, to take the risky short way, to work with allies. */
  aggression: number; dodge: number; risk: number; teamwork: number;
  /** Aims where the target will be. */
  predict: number;
  /** How well it uses items and boosts, 0..1. */
  items: number;
}
export const SKILL: Record<SkillLevel, Skill> = {
  1: { reaction: 0.42, speed: 0.86, mistake: 0.16, jumpError: 0.8, aggression: 0.35, dodge: 0.08, risk: 0.05, teamwork: 0, predict: 0, items: 0.2 },
  2: { reaction: 0.3, speed: 0.92, mistake: 0.08, jumpError: 0.5, aggression: 0.5, dodge: 0.25, risk: 0.2, teamwork: 0.2, predict: 0.3, items: 0.45 },
  3: { reaction: 0.2, speed: 0.97, mistake: 0.035, jumpError: 0.3, aggression: 0.68, dodge: 0.5, risk: 0.45, teamwork: 0.5, predict: 0.65, items: 0.7 },
  4: { reaction: 0.13, speed: 1, mistake: 0.012, jumpError: 0.15, aggression: 0.82, dodge: 0.75, risk: 0.75, teamwork: 0.8, predict: 0.9, items: 0.9 },
  5: { reaction: 0.08, speed: 1.02, mistake: 0.003, jumpError: 0.06, aggression: 0.95, dodge: 0.92, risk: 1, teamwork: 1, predict: 1, items: 1 },
};
const s = defineStrings({
  ru: { r1: 'Нубы', r2: 'Бойцы', r3: 'Про', r4: 'Чемпионы', r5: 'Легенды' },
  en: { r1: 'Noobs', r2: 'Fighters', r3: 'Pros', r4: 'Champions', r5: 'Legends' },
});
export const rankName = (l: SkillLevel): string => s(`r${l}`);

export interface BotIdentity { name: string; skin: string }
const NAMES: Record<'ru' | 'en', string[]> = {
  ru: ['Уголёк', 'Гранит', 'Искорка', 'Борода', 'Пятка', 'Вулкан Петрович', 'Магма', 'Сквозняк', 'Кирпич', 'Ракета', 'Пельмень', 'Тапок', 'Гейзер', 'Клык', 'Шурупчик', 'Комета', 'Базальт', 'Чипс', 'Буря', 'Топтыжка'],
  en: ['Ember', 'Granite', 'Sparky', 'Beardo', 'Heels', 'Mr Volcano', 'Magma', 'Breeze', 'Brick', 'Rocket', 'Dumpling', 'Slipper', 'Geyser', 'Fang', 'Boltie', 'Comet', 'Basalt', 'Chips', 'Storm', 'Stomper'],
};
const SKINS = ['hero_barbarian', 'hero_mage', 'hero_rogue', 'hero_ranger', 'hero_engineer', 'hero_druid', 'hero_rogue_hooded', 'magma', 'ninja', 'astro_cat', 'skeleton', 'phoenix', 'basslava', 'basalt_guardian', 'lava_surfer', 'obsidian_monarch', 'crater_keeper', 'crater_phoenix', 'abyss_champion'];
/** Different names and looks for `n` bots. Better bots wear rarer skins. */
export function botCast(rng: Rng, n: number, level: SkillLevel, lang: 'ru' | 'en', not: string[] = []): BotIdentity[] {
  const names = rng.shuffle([...NAMES[lang]]), cut = level <= 2 ? SKINS.slice(0, 10) : level === 3 ? SKINS.slice(3, 15) : SKINS.slice(9);
  const skins = rng.shuffle(cut.filter((x) => !not.includes(x)));
  return Array.from({ length: n }, (_, i) => ({ name: names[i % names.length], skin: skins[i % skins.length] }));
}
