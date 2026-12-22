// What the save says the player owns → what combat and the motor understand.
import { armourShield, weaponById } from '../core/catalog';
import type { Save } from '../core/save';
import { FISTS, type WeaponStats } from './combat';

export function weaponFor(id: string | null | undefined): WeaponStats {
  const w = weaponById(id);
  if (w.class === 'fists') return { ...FISTS, id: w.id };
  return { id: w.id, model: w.model ?? null, damage: w.damage, speed: w.speed, reach: w.reach, knock: w.knockback, twoHanded: w.class === 'hammer', element: w.element === 'fire' || w.element === 'ice' ? w.element : undefined };
}
/** The armour bar on top of health. Endless levels, slowly growing. */
export const shieldFor = (save: Save): number => armourShield(save.data.armour);
