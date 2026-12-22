// What stands on the key cap in a hint: the right name for this person's half of the keyboard, gamepad or finger.
import { getLang } from '../core/i18n';
import type { PlayerInput } from '../core/input';

export type KeyFor = 'jump' | 'dash' | 'attack' | 'block' | 'use';
const PAD: Record<KeyFor, string> = { jump: 'A', dash: 'B', attack: 'X', block: 'LB', use: 'Y' }, SECOND: Record<KeyFor, string> = { jump: 'M', dash: 'Shift', attack: 'Enter', block: '/', use: 'O' };
/** On touch screens the cap turns into a hand by itself (ui.prompt), so the keyboard's name is fine there. */
export function keyCap(p: PlayerInput, view: 0 | 1, two: boolean, a: KeyFor): string {
  if (p.device === 'pad') return PAD[a]; if (view === 1) return SECOND[a]; const ru = getLang() === 'ru';
  return a === 'jump' ? (ru ? 'Пробел' : 'Space') : a === 'dash' ? 'Shift' : a === 'attack' ? (two ? 'F' : ru ? 'Мышь' : 'Mouse') : a === 'block' ? 'Q' : 'E';
}
