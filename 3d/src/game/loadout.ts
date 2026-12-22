// What the save says the player owns → what combat understands. The catalogue speaks in swings per second and “swords of push”.
import { armourShield, weaponById } from '../core/catalog';
import type { Save } from '../core/save';
import { FISTS, type WeaponStats } from './combat';

export function weaponFor(id: string | null | undefined): WeaponStats {
  const w = weaponById(id);
  if (w.class === 'fists') return { ...FISTS, id: w.id };
  return { id: w.id, model: w.model ?? null, damage: w.damage, speed: Math.pow(w.speed / 1.75, 0.7), reach: w.reach, knock: 2 + 5.5 * w.knockback, twoHanded: w.class === 'hammer', element: w.element === 'fire' || w.element === 'ice' ? w.element : undefined };
}
/** The armour bar on top of health. Endless levels, slowly growing. */
export const shieldFor = (save: Save): number => armourShield(save.data.armour);
