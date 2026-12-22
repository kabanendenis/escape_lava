import type { IconName } from '../../ui/icons';
import type { Rng } from '../../core/math';

export type RuleId = 'none' | 'lowgrav' | 'heads' | 'ice' | 'giant' | 'rain' | 'fast' | 'walls' | 'hammers';
export const RULES: Record<RuleId, { icon: IconName; color: string }> = {
  none: { icon: 'arena', color: '#7d6a58' }, lowgrav: { icon: 'jump', color: '#3f8f9b' }, heads: { icon: 'hero', color: '#d98a2b' }, ice: { icon: 'ice', color: '#4fb4cf' }, giant: { icon: 'flood', color: '#8a4a2c' },
  rain: { icon: 'fire', color: '#cf4a1a' }, fast: { icon: 'bolt', color: '#d9b22b' }, walls: { icon: 'shield', color: '#5d9440' }, hammers: { icon: 'hammer', color: '#a5583a' },
};
export const RULE_IDS = Object.keys(RULES) as RuleId[];
/** One or none; not the same twice, and nothing that makes no sense on this arena. */
export function pickRule(rng: Rng, arena: string, last: RuleId): RuleId {
  return rng.pick(RULE_IDS.filter((r) => r !== last && !(r === 'ice' && arena === 'frost') && !(r === 'walls' && (arena === 'ship' || arena === 'gears'))));
}
