// What a player presses, in one plain object: from the keyboard, a gamepad, a thumb, or the bot that checks the mode.
import type { Ctx, MoveIntent } from '../../core/types';
import { s } from './strings';

export interface Pad { x: number; y: number; jump: boolean; jumpHeld: boolean; attack: boolean; attackHeld: boolean; use: boolean; dash: boolean; hold: boolean; /** The bot thinks in world directions. */ world: boolean }
export const emptyPad = (): Pad => ({ x: 0, y: 0, jump: false, jumpHeld: false, attack: false, attackHeld: false, use: false, dash: false, hold: false, world: false });

export function readPad(ctx: Ctx, i: 0 | 1, out: Pad): Pad {
  const p = ctx.input.player(i); out.world = false; out.x = p.move.x; out.y = p.move.y; out.jump = p.pressed('jump'); out.jumpHeld = p.held('jump'); out.attack = p.pressed('attack'); out.attackHeld = p.held('attack'); out.use = p.pressed('use'); out.dash = p.pressed('dash'); out.hold = p.held('jump') || p.held('block') || p.held('use');
  return out;
}
export function toIntent(p: Pad, yaw: number, out: MoveIntent): MoveIntent {
  if (p.world) { out.x = p.x; out.z = p.y; } else { const sn = Math.sin(yaw), c = Math.cos(yaw); out.x = p.y * sn - p.x * c; out.z = p.y * c + p.x * sn; }
  out.jump = p.jump; out.jumpHeld = p.jumpHeld; out.attack = p.attack; out.attackHeld = p.attackHeld; out.use = p.use; out.dash = p.dash; out.block = false; return out;
}
/** A phone or a tablet, until a key is pressed there. */
const FINGERS = matchMedia('(pointer: coarse)').matches;
/** The name of a button on whatever this player holds. */
export function key(ctx: Ctx, i: 0 | 1, a: 'attack' | 'jump' | 'use' | 'dash'): string {
  const d = ctx.input.player(i).device; if (d === 'touch' || (i === 0 && d === 'keys' && FINGERS)) return s(({ attack: 'tAttack', jump: 'tJump', use: 'tUse', dash: 'tDash' } as const)[a]);
  if (d === 'pad') return { attack: 'X', jump: 'A', use: 'Y', dash: 'B' }[a];
  if (ctx.input.count === 2 && i === 1) return { attack: s('enter'), jump: 'M', use: 'O', dash: 'Shift' }[a];
  return { attack: ctx.input.count === 2 ? 'F' : s('mouse'), jump: s('jumpKey'), use: 'E', dash: 'Shift' }[a];
}
