// A player in a fight: hero, hearts, camera, and the rules of getting hurt. Used in the hunt and on Magnus.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { shieldFor, weaponFor } from '../../game/loadout';
import { Hero } from '../../game/hero';
import type { Combat, Fighter } from '../../game/combat';
import type { HeartsWidget } from '../../ui/hud';
import { clamp, lerp } from '../../core/math';
import { BossCam } from './cine';
import { emptyPad, toIntent, type Pad } from './pad';
import type { Prey } from './iskra';

export type ClimberMode = 'play' | 'fling' | 'ride' | 'down' | 'held';
const _v = new THREE.Vector3();
export const P2_SKINS = ['hero_ranger', 'hero_mage', 'hero_rogue'];

export class Climber implements Prey {
  readonly hero: Hero; readonly fighter: Fighter; readonly cam: BossCam; readonly pad: Pad = emptyPad();
  hearts: number; safe = 0; mode: ClimberMode = 'play'; lost = 0; crystal = false; back = 0; /** The last heart went into the lava. */ wet = false;
  private widget: HeartsWidget | null = null; private flingT = 0; private flingDur = 0.9; private readonly from = new THREE.Vector3(); private readonly to = new THREE.Vector3(); private arc = 6;
  /** Middle of the place: a blow never throws a hero far away from it. */ readonly mid = new THREE.Vector3(); edge = 10;
  /** Height of the ground under a point; set by the scene. */
  groundAt: (x: number, z: number) => number = () => 0;
  onHurt: ((left: number) => void) | null = null; onDown: (() => void) | null = null;

  constructor(readonly ctx: Ctx, combat: Combat, readonly id: 0 | 1, readonly max: number, at: THREE.Vector3Like, yaw: number) {
    const e = ctx.save.data.equipped, skin = id === 0 ? e.skin : P2_SKINS.find((k) => k !== e.skin)!;
    this.hero = new Hero(ctx, { at, yaw, skin, view: id, decorations: id === 0 ? [e.hat, e.garland, e.trail, e.aura].filter((x): x is string => !!x) : [] });
    this.fighter = combat.add({ name: ctx.save.data.name, team: 0, motor: this.hero.motor, character: this.hero.character, weapon: weaponFor(e.weapon), human: true }); this.hero.fighter = this.fighter;
    // Armour from the shop is worth up to three more hearts.
    this.max = max + (id === 0 || ctx.save.data.armour > 0 ? Math.min(3, Math.floor(shieldFor(ctx.save) / 25)) : 0); this.hearts = this.max; this.cam = new BossCam(ctx, ctx.physics);
  }
  get motor() { return this.hero.motor; }
  get pos(): THREE.Vector3 { return this.hero.motor.pos; }
  get vel(): THREE.Vector3 { return this.hero.motor.vel; }
  get up(): boolean { return this.mode === 'play'; }
  height(): number { return this.pos.y - this.groundAt(this.pos.x, this.pos.z); }
  hud(): void { this.widget?.remove(); this.widget = this.ctx.ui.hud.hearts({ max: this.max, view: this.id }); this.widget.set(this.hearts); }
  noHud(): void { this.widget?.remove(); this.widget = null; }
  heal(n: number): void { this.hearts = Math.min(this.max, this.hearts + n); this.widget?.set(this.hearts); }

  hurt(from: THREE.Vector3, power: number, kind: 'claw' | 'fire' | 'body'): boolean {
    if (this.mode !== 'play' || this.safe > 0 || this.motor.state === 'dash') return false;
    this.take(kind === 'fire' ? 'fire' : 'hit'); _v.copy(this.pos).sub(from).setY(0); if (_v.lengthSq() < 0.01) _v.set(0, 0, 1); _v.normalize();
    // Knocked back, but towards the middle of the place when the edge is near: a hit must not cost two hearts.
    const rx = this.pos.x - this.mid.x, rz = this.pos.z - this.mid.z, r = Math.hypot(rx, rz), out = (_v.x * rx + _v.z * rz) / (r || 1), k = r > this.edge && out > 0 ? (this.edge < 10 ? 0.12 : 0.35) : 1;
    this.fighter.cancel(); this.motor.knock(_v.x * power * k, 6 + power * 0.2, _v.z * power * k, 0.32); this.motor.yaw = Math.atan2(-_v.x, -_v.z); return true;
  }
  private take(kind: 'fire' | 'hit' | 'lava'): void {
    const { audio, engine, fx } = this.ctx; this.wet = kind === 'lava'; this.hearts = Math.max(0, this.hearts - 1); this.lost++; this.widget?.set(this.hearts); this.safe = 1.7; this.hero.character.flash();
    audio.sfx('hurt', { at: this.pos }); if (kind === 'hit') audio.sfx('hit_heavy', { at: this.pos }); else audio.sfx('dragon_fire', { at: this.pos, volume: 0.5, pitch: 1.8 }); fx.burst(kind === 'hit' ? 'hit_heavy' : 'lava_splash', _v.copy(this.pos).setY(this.pos.y + 1.2), { scale: 0.8 });
    engine.shake(0.6); engine.hitStop(0.07); engine.post.pulse({ vignette: 0.55, chroma: 0.35, color: '#ff3010' }, 0.5);
    if (this.hearts <= 0) this.fall(); this.onHurt?.(this.hearts);
  }
  private fall(): void { this.mode = 'down'; this.fighter.cancel(); this.hero.character.anim.once('Death_A', { hold: 99 }); this.motor.vel.set(0, 0, 0); this.crystal = false; this.back = 7; this.onDown?.(); }
  /** Into the lava: it throws you back up on a slab, with a heart less. */
  lava(refuge: THREE.Vector3): void { if (this.mode === 'fling') return; const was = this.mode; this.take('lava'); this.ctx.audio.sfx('splash_lava', { at: this.pos }); this.fling(refuge, 0.95, 7); if (this.hearts <= 0 || was === 'down') this.mode = 'down'; if (this.mode === 'down') this.motor.teleport(refuge); }
  /** Fell off: a friend with wings brings you back, a heart less. Returns false when that was the last one. */
  slip(): boolean { this.take('hit'); if (this.hearts > 0) { this.mode = 'held'; this.motor.state = 'off'; this.fighter.cancel(); return true; } return false; }
  /** A big arc through the air to a safe place. */
  fling(to: THREE.Vector3, dur = 0.9, arc = 6): void { this.mode = 'fling'; this.flingT = 0; this.flingDur = dur; this.arc = arc; this.from.copy(this.pos); this.to.copy(to); this.motor.state = 'off'; this.fighter.cancel(); this.hero.character.anim.once('Jump_Full_Long', { seconds: dur }); }
  revive(at: THREE.Vector3, hearts = this.max, yaw = this.motor.yaw): void { this.mode = 'play'; this.hearts = Math.min(this.max, hearts); this.widget?.set(this.hearts); this.fighter.revive(at, yaw); this.safe = 2; this.crystal = false; this.hero.character.pose = null; }

  /** Everything a hero does in one step. `fight` false = may walk, not swing. */
  step(dt: number, combat: Combat, fight = true): void {
    const m = this.motor; this.safe = Math.max(0, this.safe - dt); this.fighter.hp = this.fighter.maxHp;
    if (this.mode === 'fling') { this.flingT += dt; const k = clamp(this.flingT / this.flingDur); m.prev.copy(m.pos); m.prevYaw = m.yaw; m.pos.lerpVectors(this.from, this.to, k); m.pos.y += Math.sin(k * Math.PI) * this.arc; if (k >= 1) { m.teleport(this.to); m.pos.copy(this.to); this.mode = 'play'; this.safe = Math.max(this.safe, 1.6); } return; }
    if (this.mode === 'ride' || this.mode === 'held') return;
    toIntent(this.pad, this.cam.yaw, this.hero.intent); if (this.mode === 'down') { const w = this.hero.intent; w.x = w.z = 0; w.jump = w.dash = w.attack = w.attackHeld = false; } if (!fight) this.hero.intent.attack = this.hero.intent.attackHeld = false;
    combat.control(this.fighter, this.hero.intent, dt); m.step(dt, this.hero.intent); m.push.set(0, 0, 0);
  }
  private blink = false;
  draw(dt: number, alpha: number): void { this.hero.draw(dt, alpha, this.cam.camera.position); const on = this.safe > 0 && this.mode === 'play' && Math.sin(this.safe * 26) > 0.2; if (on !== this.blink) { this.blink = on; this.hero.character.ghost = on; } }
  dispose(): void { this.hero.dispose(); }
}
export { lerp };
