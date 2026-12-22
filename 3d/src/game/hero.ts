// One playable or bot hero: motor + character + (for people) a camera, with footsteps, dust and jump sounds wired up.
import * as THREE from 'three';
import type { Ctx, MoveIntent } from '../core/types';
import { emptyIntent } from '../core/types';
import type { SfxName } from '../core/audio';
import { Character, type CharacterOptions } from './character';
import { CharacterMotor, type MotorEvent, type MotorTuning } from './motor';
import { FollowCamera } from './camera';
import type { Fighter } from './combat';

export interface HeroOptions extends CharacterOptions { at: THREE.Vector3Like; yaw?: number; tuning?: Partial<MotorTuning>; /** Which half of the screen this person looks at. Omit for bots. */ view?: 0 | 1 }
const STEP: Record<string, SfxName> = { stone: 'step_stone', metal: 'step_stone', ice: 'step_snow', snow: 'step_snow', grass: 'step_grass', sand: 'step_grass', wood: 'step_wood' };

export class Hero {
  readonly motor: CharacterMotor; character: Character; readonly camera: FollowCamera | null;
  readonly intent: MoveIntent = emptyIntent();
  fighter: Fighter | null = null;
  /** Called after the built-in sounds and dust. */
  onMotor: ((e: MotorEvent, power: number) => void) | null = null;
  constructor(private readonly ctx: Ctx, o: HeroOptions) {
    this.motor = new CharacterMotor(ctx.physics, o.at, o.tuning);
    this.motor.yaw = this.motor.prevYaw = o.yaw ?? 0;
    this.character = new Character(ctx, o);
    this.camera = o.view === undefined ? null : new FollowCamera(ctx.engine, ctx.physics);
    const near = o.view !== undefined, vol = near ? 1 : 0.4;
    this.motor.onEvent = (e, p) => {
      const at = this.motor.pos, { audio, fx } = ctx;
      this.character.react(e, p);
      if (e === 'step') audio.sfx(STEP[this.motor.surface] ?? 'step_stone', { at, volume: vol * 0.45, jitter: 0.12 });
      else if (e === 'jump') { audio.sfx('jump', { at, volume: vol * 0.7, jitter: 0.06 }); fx.burst('jump', at, { count: 6 }); }
      else if (e === 'airjump') { audio.sfx('double_jump', { at, volume: vol * 0.8, jitter: 0.06 }); fx.ring(at, { to: 1.3 }); }
      else if (e === 'land' && p > 6) { audio.sfx('land', { at, volume: vol * Math.min(1, p / 22), jitter: 0.08 }); fx.burst('land', at, { count: Math.min(16, Math.round(p * 0.7)) }); if (near && p > 24) ctx.engine.shake(0.25); }
      else if (e === 'dash') { audio.sfx('dash', { at, volume: vol * 0.8, jitter: 0.06 }); fx.burst('dash', at, { dir: this.motor.vel }); }
      else if (e === 'climb') audio.sfx('grab_ledge', { at, volume: vol * 0.7 });
      this.onMotor?.(e, p);
    };
  }
  /** Another skin or hat without leaving the spot. */
  redress(o: CharacterOptions): void {
    const old = this.character; this.character = new Character(this.ctx, o); old.dispose();
    if (this.fighter) { this.fighter.character = this.character; this.fighter.equip(this.fighter.weapon); }
  }
  draw(dt: number, alpha: number, eye?: THREE.Vector3): void { this.character.update(dt, alpha, this.motor, eye); }
  dispose(): void { this.character.dispose(); this.motor.dispose(); }
}
