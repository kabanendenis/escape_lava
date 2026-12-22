import type { Spec } from './level';
import { L1 } from './l1-village';
export const LEVELS: readonly Spec[] = [L1];
export const levelSpec = (n: number): Spec => LEVELS.find((l) => l.id === n) ?? LEVELS[0];
