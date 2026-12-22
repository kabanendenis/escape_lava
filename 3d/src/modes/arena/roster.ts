// Who fights and with what. Weapons from the shop differ sixfold in damage; on the arena the difference is squeezed,
// so a better sword helps, but the hand that holds it decides.
import type { SkillLevel } from '../../core/types';
import type { Rng } from '../../core/math';
import type { WeaponStats } from '../../game/combat';
import { weaponFor } from '../../game/loadout';
import { botCast } from '../../game/bots';

/** rusher never lets go · guard waits behind a shield and answers · trickster dances, baits and spins · thief keeps his
 *  distance and lives off the edge */
export type Style = 'rusher' | 'guard' | 'trickster' | 'thief';
export const STYLES: readonly Style[] = ['rusher', 'guard', 'trickster', 'thief'];
export interface Spec {
  name: string; skin: string; level: SkillLevel; style: Style; weapon: WeaponStats;
  /** Shield model for the left hand; undefined = blocks with the weapon. */ shield?: string;
  armour: number; /** Armour level that is seen on the body. */ plates?: number; human?: 0 | 1; decorations?: string[];
}
export function arenaWeapon(w: WeaponStats): WeaponStats {
  return { ...w, damage: 7.4 * Math.pow(w.damage / 14, 0.5), knock: 7.8 * Math.pow(w.knock / 7.8, 0.65), speed: Math.pow(w.speed, 0.8) };
}
/** The save's armour grows without end. Here every next plate adds a little less. */
export const arenaArmour = (points: number): number => Math.round(points <= 40 ? points : 40 + 90 * (1 - Math.exp(-(points - 40) / 220)));
/** Rivals come in armour that grows with their rank. */
export const RIVAL_ARMOUR: Record<SkillLevel, number> = { 1: 0, 2: 12, 3: 26, 4: 42, 5: 58 };

const ARMS: Record<Style, readonly [string, string, string, string, string]> = {
  rusher: ['copper', 'iron', 'mithril', 'obsidian', 'sword_flame'],
  guard: ['copper', 'hammer_basalt', 'sword_ice', 'hammer_basalt', 'obsidian'],
  trickster: ['axe_copper', 'axe_iron', 'axe_mithril', 'axe_mithril', 'axe_obsidian'],
  thief: ['none', 'spear_scout', 'spear_scout', 'trident_deep', 'trident_deep'],
};
const SHIELDS = ['shield_oak', 'shield_oak', 'shield_iron', 'shield_frost', 'shield_champion'];
/** What the rank looks like: bare, paper, copper, iron, obsidian. */
export const RIVAL_PLATES: Record<SkillLevel, number> = { 1: 0, 2: 1, 3: 3, 4: 6, 5: 15 };
const HATS = ['ember_beanie', 'frost_hat', 'pumpkin_hat', 'beach_hat'];
export function armsOf(style: Style, level: SkillLevel): Pick<Spec, 'weapon' | 'shield'> {
  const w = arenaWeapon(weaponFor(ARMS[style][level - 1]));
  return { weapon: w, shield: style === 'guard' && !w.twoHanded ? SHIELDS[level - 1] : undefined };
}
export const HAMMER = (): WeaponStats => arenaWeapon(weaponFor('hammer_basalt'));

export function bots(rng: Rng, n: number, level: SkillLevel, lang: 'ru' | 'en', armour: number, not: string[]): Spec[] {
  const styles = rng.shuffle([...STYLES]), hats = rng.shuffle([...HATS]);
  return botCast(rng, n, level, lang, not).map((c, i) => ({ ...c, level, style: styles[i % 4], armour, plates: armour ? RIVAL_PLATES[level] : 0, decorations: rng.chance(0.3) ? [hats[i % hats.length]] : [], ...armsOf(styles[i % 4], level) }));
}
