// Melee for everyone: the player, bots, skeletons, bosses with a Fighter-like target.
//
// How a blow works: wind-up (the pose is readable) → contact window → recovery. The clip is played on a time map made
// from measured key frames (arena-lab.html, lab.scan()), so the blade passes in front of the hero exactly while it can hit.
// On contact both fighters freeze for a few steps (`lag`), then the victim flies. Knockback grows as health drops.
// Weapon classes: fists juggle · sword is quick and clashes well · axe is wide and splits guards · hammer cannot be
// interrupted by light blows and shakes the floor · spear keeps its distance and is strongest at the tip.
// Defence: hold block; block at the last moment = perfect block, the attacker sees stars; dash through a blow = dodge.
// No blood: sparks, stars and big sounds.
import * as THREE from 'three';
import type { Ctx, MoveIntent } from '../core/types';
import { itemById, type WeaponClass } from '../core/catalog';
import { G } from '../core/physics';
import { clamp, dampAngle, wrapAngle } from '../core/math';
import { shieldModel, weaponModel } from './armoury';
import type { Character } from './character';
import type { CharacterMotor } from './motor';

export type { WeaponClass } from '../core/catalog';
export interface WeaponStats {
  id: string; model: string | null;
  damage: number;
  /** 1 = normal swing time; higher is faster. */
  speed: number;
  reach: number; knock: number; twoHanded?: boolean;
  element?: 'fire' | 'ice';
  /** Which set of blows it uses. Found from the catalogue by id when left out. */
  cls?: WeaponClass;
  /** Size in the hand. */
  scale?: number;
}
export const FISTS: WeaponStats = { id: 'fists', model: null, damage: 7, speed: 1.35, reach: 1.9, knock: 7, cls: 'fists' };

export type SwingKind = 'light' | 'finish' | 'dash' | 'air' | 'smash' | 'charge';
export interface Swing {
  kind: SwingKind; clip: string;
  /** Moments of the clip, 0..1: start, fully wound up, contact begins, contact ends, end of the follow-through. */
  f: readonly [number, number, number, number, number];
  /** Seconds at weapon speed 1. */
  wind: number; active: number; rest: number;
  dmg: number; knock: number; up: number;
  /** Full angle in front, radians. 6.3 = all around. */
  arc: number;
  /** Forward speed at the start. */
  lunge: number;
  /** Multiplies the weapon's reach. */
  reach?: number;
  /** How hard it is on a raised guard. */
  guard?: number;
  /** Light hits do not stop it while it winds up. */
  poise?: boolean;
  /** Strikes the floor: everyone standing within this radius (plus the reach) is thrown up. */
  quake?: number;
  /** Hits again every `active / ticks` seconds. */
  ticks?: number;
  /** Freeze on contact, seconds. */
  lag: number;
}
type Set5 = { combo: Swing[]; dash: Swing; air: Swing; smash: Swing; charge: Swing };

// Key frames measured with lab.scan(): where the blade is wound up, where it crosses the front, where it stops.
const DIAG = [0.04, 0.31, 0.35, 0.46, 0.7] as const, HORIZ = [0.02, 0.13, 0.155, 0.27, 0.52] as const, CHOP1 = [0.16, 0.46, 0.52, 0.58, 0.82] as const, STAB1 = [0.06, 0.19, 0.21, 0.3, 0.55] as const;
const SLICE2 = [0.06, 0.3, 0.33, 0.45, 0.72] as const, CHOP2 = [0.08, 0.39, 0.44, 0.56, 0.74] as const, SPIN2 = [0.09, 0.26, 0.28, 0.6, 0.76] as const, STAB2 = [0.04, 0.19, 0.21, 0.32, 0.66] as const, WHIRL = [0, 0.02, 0.04, 0.98, 1] as const;
const PUNCH = [0.18, 0.29, 0.32, 0.43, 0.62] as const, KICK = [0.06, 0.26, 0.34, 0.48, 0.78] as const, JUMPCHOP = [0.36, 0.47, 0.5, 0.62, 0.86] as const;

const _box = new THREE.Box3();
/** From the grip to the tip. Only while something is being put into the hand. */
const reachOf = (o: THREE.Object3D): number => { const p = o.parent; o.removeFromParent(); o.position.set(0, 0, 0); _box.setFromObject(o); p?.add(o); return Math.max(0.35, _box.max.y / (o.scale.y || 1)); };
const sw = (kind: SwingKind, clip: string, f: Swing['f'], t: [number, number, number], dmg: number, knock: number, up: number, arc: number, lunge: number, lag: number, more: Partial<Swing> = {}): Swing =>
  ({ kind, clip, f, wind: t[0], active: t[1], rest: t[2], dmg, knock, up, arc, lunge, lag, ...more });
const A1 = 'Melee_1H_Attack_', A2 = 'Melee_2H_Attack_', A0 = 'Melee_Unarmed_Attack_';
const SMASH1 = sw('smash', `${A1}Jump_Chop`, JUMPCHOP, [0.12, 0.09, 0.26], 1.8, 1.45, 0.9, 6.3, 0, 0.1, { guard: 1.6, quake: 1.1 });

export const MOVES: Record<WeaponClass, Set5> = {
  sword: {
    combo: [
      sw('light', `${A1}Slice_Diagonal`, DIAG, [0.15, 0.1, 0.17], 1, 0.62, 0.35, 2.3, 5, 0.05),
      sw('light', `${A1}Slice_Horizontal`, HORIZ, [0.14, 0.1, 0.18], 1, 0.7, 0.4, 2.7, 5, 0.055),
      sw('finish', `${A1}Chop`, CHOP1, [0.21, 0.1, 0.3], 1.65, 1.6, 0.62, 2, 7, 0.1, { guard: 1.3 }),
    ],
    dash: sw('dash', `${A1}Stab`, STAB1, [0.09, 0.16, 0.24], 1.3, 1.35, 0.4, 1.7, 17, 0.08),
    air: sw('air', `${A1}Slice_Horizontal`, HORIZ, [0.09, 0.12, 0.16], 1, 0.8, 0.75, 3.4, 3, 0.06),
    smash: SMASH1,
    charge: sw('charge', `${A2}Spinning`, WHIRL, [0.08, 0.34, 0.28], 2, 2, 0.65, 6.3, 9, 0.12, { guard: 2, poise: true, reach: 1.1 }),
  },
  axe: {
    combo: [
      sw('light', `${A2}Slice`, SLICE2, [0.18, 0.11, 0.19], 1, 0.7, 0.38, 3.3, 5, 0.065, { guard: 1.8 }),
      sw('light', `${A1}Slice_Horizontal`, HORIZ, [0.18, 0.11, 0.2], 1.05, 0.78, 0.42, 3.3, 5, 0.07, { guard: 1.8 }),
      sw('finish', `${A2}Chop`, CHOP2, [0.26, 0.1, 0.3], 1.6, 1.55, 0.7, 2.1, 7, 0.12, { guard: 2.6, poise: true }),
    ],
    dash: sw('dash', `${A2}Slice`, SLICE2, [0.11, 0.14, 0.26], 1.3, 1.35, 0.5, 3, 15, 0.09, { guard: 1.8 }),
    air: sw('air', `${A2}Slice`, SLICE2, [0.12, 0.12, 0.18], 1.05, 0.85, 0.75, 3.6, 3, 0.07),
    smash: { ...SMASH1, quake: 1.4, dmg: 1.7 },
    // Whirlwind: three turns, walks while it spins.
    charge: sw('charge', `${A2}Spinning`, WHIRL, [0.1, 0.84, 0.3], 0.85, 1.05, 0.55, 6.3, 7, 0.06, { guard: 1.4, poise: true, ticks: 3, reach: 1.05 }),
  },
  hammer: {
    combo: [
      sw('light', `${A2}Slice`, SLICE2, [0.25, 0.09, 0.21], 0.85, 0.85, 0.42, 3, 6, 0.09, { guard: 1.6, poise: true }),
      sw('finish', `${A2}Chop`, CHOP2, [0.31, 0.08, 0.3], 1.25, 1.25, 0.85, 2.2, 7, 0.14, { guard: 2.2, poise: true, quake: 0.9 }),
    ],
    dash: sw('dash', `${A2}Slice`, SLICE2, [0.14, 0.12, 0.26], 1.05, 1.2, 0.5, 2.6, 13, 0.11, { poise: true }),
    air: sw('air', `${A2}Slice`, SLICE2, [0.14, 0.11, 0.18], 0.9, 0.9, 0.8, 3.2, 3, 0.09),
    smash: { ...SMASH1, quake: 2.2, dmg: 1.35, knock: 1.3, lag: 0.13 },
    // Earthquake.
    charge: sw('charge', `${A2}Chop`, CHOP2, [0.24, 0.08, 0.36], 1.6, 1.6, 1.05, 6.3, 5, 0.15, { guard: 3, poise: true, quake: 3.2 }),
  },
  spear: {
    combo: [
      sw('light', `${A2}Stab`, STAB2, [0.16, 0.1, 0.17], 0.9, 0.75, 0.22, 0.95, 3, 0.055),
      sw('light', `${A2}Stab`, [0.1, 0.19, 0.21, 0.32, 0.6], [0.13, 0.1, 0.18], 0.9, 0.8, 0.25, 0.95, 4, 0.055),
      sw('finish', `${A2}Spin`, SPIN2, [0.2, 0.24, 0.3], 1.35, 1.5, 0.5, 6.3, 3, 0.09, { reach: 0.86, guard: 1.3 }),
    ],
    dash: sw('dash', `${A2}Stab`, STAB2, [0.08, 0.18, 0.26], 1.35, 1.5, 0.35, 1.1, 19, 0.08),
    air: sw('air', `${A2}Stab`, STAB2, [0.1, 0.12, 0.18], 0.95, 0.85, 0.6, 1.7, 5, 0.06),
    smash: { ...SMASH1, dmg: 1.7 },
    // Runs everybody through: a long charge behind the point.
    charge: sw('charge', `${A2}Stab`, STAB2, [0.14, 0.3, 0.32], 1.8, 1.9, 0.5, 1.5, 24, 0.09, { guard: 2, poise: true }),
  },
  fists: {
    combo: [
      sw('light', `${A0}Punch_A`, PUNCH, [0.12, 0.09, 0.12], 0.95, 0.45, 0.4, 1.9, 6, 0.045),
      sw('light', `${A1}Stab`, STAB1, [0.11, 0.09, 0.13], 0.95, 0.5, 0.4, 1.9, 6, 0.045),
      sw('light', `${A0}Punch_A`, PUNCH, [0.11, 0.09, 0.13], 0.95, 0.5, 0.45, 1.9, 6, 0.05),
      // The kick sends them up, so the next blow can catch them in the air.
      sw('finish', `${A0}Kick`, KICK, [0.19, 0.12, 0.28], 1.9, 1.15, 1.35, 2, 7, 0.1, { guard: 1.4 }),
    ],
    dash: sw('dash', `${A0}Kick`, [0.2, 0.3, 0.34, 0.5, 0.78], [0.08, 0.2, 0.24], 1.5, 1.5, 0.6, 2, 18, 0.09),
    air: sw('air', `${A0}Kick`, KICK, [0.1, 0.13, 0.15], 1.2, 0.8, 1.05, 3, 4, 0.06),
    smash: { ...SMASH1, clip: `${A1}Jump_Chop`, dmg: 2 },
    // Rocket punch.
    charge: sw('charge', `${A0}Punch_A`, PUNCH, [0.16, 0.18, 0.34], 2.8, 2.7, 0.6, 2, 22, 0.15, { guard: 3, poise: true }),
  },
};
export const CHARGE_TIME = 0.55;
/** A block raised at most this long before the blow is a perfect one. People get a little more time than bots. */
export const PARRY = 0.17, PARRY_HUMAN = 0.25;

/** Anything that can be hit. Fighter implements it; bosses, crates and dummies may too. */
export interface Target {
  team: number; alive: boolean;
  /** Centre and size used for reach. */
  center(out: THREE.Vector3): THREE.Vector3; radius: number;
  hurt(hit: Hit): boolean;
}
export interface Hit {
  by: Fighter | null; damage: number; knock: THREE.Vector3; at: THREE.Vector3; heavy: boolean; element?: 'fire' | 'ice';
  /** The blow itself, when a fighter swung it. */
  swing?: Swing | null;
  /** Multiplies the drain of a raised guard. */
  guard?: number;
  /** Cannot be blocked or dodged with a dash: quakes, explosions. */
  sweeping?: boolean;
  /** Freeze on contact; default from `heavy`. */
  lag?: number;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _k = new THREE.Vector3();
const DOWN = { x: 0, y: -1, z: 0 };
const _hit: Hit = { by: null, damage: 0, knock: new THREE.Vector3(), at: new THREE.Vector3(), heavy: false };

export interface FighterOptions {
  name: string; team: number; motor: CharacterMotor; character: Character; weapon?: WeaponStats;
  /** Model for the left hand. null = this one cannot block at all; left out = blocks with the weapon. */
  shield?: string | null; maxHp?: number;
  /** Armour points on top of health, from loadout.shieldFor(save). Hits eat them first. */ armour?: number; human?: boolean;
}

/** The part of Fx used here. */
interface FxLike {
  burst(name: string, pos: THREE.Vector3, o?: { count?: number; dir?: THREE.Vector3; color?: THREE.ColorRepresentation; scale?: number }): void;
  ring(pos: THREE.Vector3, o?: { from?: number; to?: number; life?: number; color?: THREE.ColorRepresentation }): void;
  decal(pos: THREE.Vector3, normal: THREE.Vector3, o?: { size?: number; life?: number }): void;
  trail(o?: { color?: THREE.ColorRepresentation; glow?: number; life?: number }): { push(a: THREE.Vector3, b: THREE.Vector3): void; clear(): void };
  emitter(name: string, o?: { position?: THREE.Vector3; rate?: number; scale?: number }): { position?: THREE.Vector3; stop?(): void };
}

let iceGeo: THREE.BufferGeometry | null = null, iceMat: THREE.Material | null = null;

export class Fighter implements Target {
  name: string; team: number; motor: CharacterMotor; character: Character;
  weapon: WeaponStats; maxHp: number; hp: number; cls: WeaponClass = 'fists';
  /** The armour layer over health: drawn as a second bar. While it holds, hits push less. */
  armour: number; maxArmour: number;
  human: boolean;
  alive = true; radius = 0.7;
  /** Shield strength 0..1. Blocking drains it, rest refills it. */
  guard = 1; blocking = false; hasShield: boolean;
  invuln = 0;
  /** Solid in ice, seconds. `chill` 0..1 slows and freezes when full. */
  frozen = 0; chill = 0; burning = 0;
  /** Seeing stars after a perfect block or a broken guard, seconds. */
  dizzy = 0;
  /** After a perfect block or a dodge the next blow hits half again as hard, seconds left. */
  riposte = 0;
  /** Weight, strength and extra arm length: giants. */
  mass = 1; might = 1; reachPlus = 0;
  charge = 0; combo = 0; swing: Swing | null = null; t = 0;
  /** Seconds since the last blow missed everybody (for bots that punish). */
  whiffed = 99;
  lastBy: Fighter | null = null; lastByAt = -99;
  kos = 0; dealt = 0; best = 0; parries = 0;
  onHurt: ((h: Hit, blocked: boolean) => void) | null = null;
  onHitSomeone: ((t: Target, h: Hit) => void) | null = null;
  readonly struck = new Set<Target>();
  queued = false; swingId = 0;
  /** Steps of the hit freeze left, seconds. */
  lag = 0;
  /** Hits taken without touching the ground. */
  juggled = 0;
  blockT = 0; aimAt: Target | null = null;
  /** @internal */ heldState: CharacterMotor['state'] = 'move'; /** @internal */ readonly heldVel = new THREE.Vector3();
  /** @internal */ blockRest = 0; /** @internal */ recoil = 0; /** @internal */ dodge = 0; /** @internal */ dodged = false; /** @internal */ tick = 0; /** @internal */ falling = false; /** @internal */ buffer = 0; /** @internal */ clashAt = -9; /** @internal */ downed = false; /** @internal */ rate = 1;
  private readonly ice: THREE.Mesh; private fire: { position?: THREE.Vector3; stop?(): void } | null = null;
  private readonly trail: { push(a: THREE.Vector3, b: THREE.Vector3): void; clear(): void }; private trailing = false; private tipY = 0.6; private slot: THREE.Object3D;

  constructor(readonly combat: Combat, o: FighterOptions) {
    this.name = o.name; this.team = o.team; this.motor = o.motor; this.character = o.character; this.maxHp = this.hp = o.maxHp ?? 100; this.armour = this.maxArmour = o.armour ?? 0; this.human = !!o.human;
    this.weapon = o.weapon ?? FISTS; this.hasShield = o.shield !== null; this.slot = o.character.bone('handslotr');
    const def = itemById(this.weapon.id);
    this.trail = combat.fx.trail({ color: this.weapon.element === 'fire' ? 0xff7a1a : this.weapon.element === 'ice' ? 0x8fe9ff : (def as { glow?: string } | undefined)?.glow ?? 0xffe9c4, life: 0.16, glow: this.weapon.element ? 2.6 : 1.5 });
    iceGeo ??= Object.assign(new THREE.IcosahedronGeometry(1.35, 1), { userData: { shared: true } });
    iceMat ??= Object.assign(new THREE.MeshStandardMaterial({ color: 0xa8ecff, transparent: true, opacity: 0.62, roughness: 0.08, metalness: 0.1, emissive: 0x2a8ab8, emissiveIntensity: 0.5, flatShading: true, depthWrite: false }), { userData: { shared: true } });
    this.ice = new THREE.Mesh(iceGeo, iceMat); this.ice.position.y = 1.2; this.ice.scale.set(0.95, 1.12, 0.95); this.ice.visible = false; o.character.root.add(this.ice);
    this.equip(this.weapon); if (o.shield) o.character.hold('l', shieldModel(this.combat.ctx.assets, o.shield));
  }
  equip(w: WeaponStats): void {
    this.weapon = w; const def = itemById(w.id);
    this.cls = w.cls ?? (def?.kind === 'weapon' ? def.class : w.model === null ? 'fists' : w.twoHanded ? 'hammer' : 'sword');
    const held = this.character.hold('r', w.model && weaponModel(this.combat.ctx.assets, w.id, w.model), { scale: w.scale });
    const two = this.cls === 'hammer' || this.cls === 'spear' || !!w.twoHanded;
    this.character.idle = two || (this.cls === 'axe' && !this.character.heldItem('l')) ? 'Melee_2H_Idle' : w.model ? 'Idle_A' : 'Melee_Unarmed_Idle';
    this.tipY = held ? reachOf(held) * (w.scale ?? 1) : 0.35; this.combo = 0;
  }
  center(out: THREE.Vector3): THREE.Vector3 { return out.copy(this.motor.pos).setY(this.motor.pos.y + 1.15 * Math.max(1, this.character.root.scale.y * 0.85)); }
  get busy(): boolean { return this.swing !== null; }
  /** 0..1 while winding up, for bots that dodge and for warning marks. */
  get winding(): number { return this.swing && this.t < this.swing.wind / this.weapon.speed ? this.t / (this.swing.wind / this.weapon.speed) : 0; }
  /** Seconds until the blow lands, or -1. */
  get strikesIn(): number { const s = this.swing; if (!s) return -1; const w = s.wind / this.weapon.speed; return this.t < w ? w - this.t : -1; }
  /** Cannot act now: the moment to punish. */
  get helpless(): boolean { return this.dizzy > 0 || this.frozen > 0 || this.motor.state === 'knocked'; }
  get reach(): number { return this.weapon.reach + this.reachPlus; }
  /** Knockback multiplier from missing health: 1 fresh … 2 on the last legs. */
  get lightness(): number { return this.armour > 0 ? 0.8 : 1 + (1 - this.hp / this.maxHp); }

  hurt(h: Hit): boolean {
    if (!this.alive || this.invuln > 0) return false;
    if (this.dodge > 0 && !h.sweeping) { if (!this.dodged && h.by) { this.dodged = true; this.riposte = 1.1; this.combat.dodgedBlow(this, h); } return false; }
    _a.copy(h.at).sub(this.motor.pos); if (h.by) _a.copy(h.by.motor.pos).sub(this.motor.pos);
    const front = Math.cos(wrapAngle(Math.atan2(_a.x, _a.z) - this.motor.yaw)) > 0.05;
    const blocked = this.blocking && front && this.guard > 0 && !h.sweeping;
    if (blocked && this.blockT <= (this.human ? PARRY_HUMAN : PARRY) && h.by) { this.combat.parry(this, h.by, h); return false; }
    this.release();
    const heavy = h.heavy, light = !heavy && !h.sweeping;
    let dmg = h.damage, k = this.lightness;
    if (this.frozen > 0) { this.frozen = 0; k *= 1.35; this.combat.shatter(this); }
    if (blocked) {
      this.guard = Math.max(0, this.guard - (h.damage * (h.guard ?? 1)) / (this.character.heldItem('l') ? 62 : 46)); dmg *= 0.12; k *= 0.35;
      if (this.guard === 0) { this.blocking = false; this.dizzy = 1; this.combat.guardBroken(this); }
    }
    const had = this.armour, eaten = Math.min(this.armour, dmg);
    this.armour -= eaten; this.hp = Math.max(0, this.hp - (dmg - eaten));
    if (this.hp < 0.5) this.hp = 0;
    const last = this.hp <= 0;
    if (h.by) { this.lastBy = h.by; this.lastByAt = this.combat.time; h.by.dealt += dmg; h.by.best = Math.max(h.by.best, dmg); }
    if (h.element === 'fire' && !blocked) this.burning = Math.max(this.burning, heavy ? 3 : 2);
    if (h.element === 'ice' && !blocked) { this.chill += heavy ? 0.55 : 0.36; if (this.chill >= 1) { this.chill = 0; this.frozen = 1.15; } }
    this.invuln = blocked ? 0.08 : h.swing?.ticks ? 0.16 : 0.2;
    // Whoever is winding up something big does not flinch at a light blow.
    const tough = !last && light && (this.mass > 1.4 || (!!this.swing?.poise && this.t < (this.swing.wind + this.swing.active) / this.weapon.speed));
    const n = h.knock.length();
    if (n > 0.1 && !tough) {
      if (!this.motor.grounded) this.juggled++; else this.juggled = 0;
      if (last) k *= 1.45;
      k /= this.mass;
      const stun = blocked ? 0.1 : clamp(n * k * 0.026, 0.2, 0.95) * Math.pow(0.86, this.juggled);
      this.motor.knock(h.knock.x * k, Math.min(26, h.knock.y * (blocked ? 0 : Math.min(k, 1.7))), h.knock.z * k, last ? 1.6 : stun);
      if (!blocked) { this.cancel(); this.motor.yaw = Math.atan2(-h.knock.x, -h.knock.z); }
    }
    this.character.flash();
    this.combat.feedback(this, h, blocked);
    if (had > 0 && this.armour <= 0) this.combat.armourBroken(this);
    this.hold(h.lag ?? (heavy ? 0.1 : 0.05));
    this.onHurt?.(h, blocked);
    if (last) this.combat.ko(this, 'hit');
    return true;
  }
  heal(v: number): void { this.hp = Math.min(this.maxHp, this.hp + v); }
  cancel(): void { if (this.swing) { this.character.anim.release(0.12); this.motor.faceYaw = null; } this.swing = null; this.falling = false; this.queued = false; this.charge = 0; this.rate = 1; this.motor.speedMult = 1; this.aimAt = null; }
  revive(at: THREE.Vector3Like, yaw = 0): void {
    this.alive = true; this.hp = this.maxHp; this.armour = this.maxArmour; this.guard = 1; this.invuln = 2; this.frozen = this.burning = this.dizzy = this.chill = this.riposte = this.recoil = this.lag = this.dodge = this.juggled = 0; this.lastBy = null; this.downed = false; this.cancel(); this.ignite(false); this.ice.visible = false;
    this.motor.faceYaw = null; this.motor.teleport(at, yaw); this.character.visible = true; this.character.anim.release(0); this.character.model.position.x = 0;
  }
  /** Freeze motor and pose for a blink: both sides of a blow feel its weight. */
  hold(seconds: number): void {
    if (this.lag <= 0 || this.motor.state !== 'off') { this.heldState = this.motor.state === 'off' ? 'move' : this.motor.state; this.heldVel.copy(this.motor.vel); }
    this.lag = Math.max(this.lag, seconds); this.motor.state = 'off';
  }
  /** @internal */
  release(): void { if (this.lag <= 0) return; this.lag = 0; if (this.motor.state === 'off') { this.motor.state = this.heldState; this.motor.vel.copy(this.heldVel); } this.character.model.position.x = 0; }

  /** @internal Everything that follows the clock and not the buttons. */
  tickState(dt: number): void {
    const c = this.character;
    if (this.lag > 0) { this.lag -= dt; c.model.position.x = this.swing ? 0 : Math.sin(this.lag * 190) * 0.09; if (this.lag <= 0) { this.lag = 1e-6; this.release(); } }
    c.anim.mixer.timeScale = this.lag > 0 ? 0 : this.frozen > 0 ? 0.02 : this.swing ? this.rate : 1;
    if (this.burning > 0) { if (!this.fire) this.ignite(true); this.fire?.position?.copy(this.motor.pos).setY(this.motor.pos.y + 0.9); } else if (this.fire) this.ignite(false);
    if (this.ice.visible !== this.frozen > 0) this.ice.visible = this.frozen > 0;
    if (!this.alive && !this.downed && this.motor.grounded && this.combat.time - this.lastByAt > 0.15) { this.downed = true; c.anim.once('Death_A', { hold: 99, fade: 0.08 }); }
    if (this.motor.grounded) this.juggled = 0;
    // The ribbon behind the blade.
    const s = this.swing, wind = s ? s.wind / this.weapon.speed : 0, on = !!s && (this.falling || (this.t > wind * 0.72 && this.t < wind + s.active / this.weapon.speed + 0.05));
    if (on) { const m = this.slot.matrixWorld; this.trail.push(_a.set(0, this.tipY * 0.25, 0).applyMatrix4(m), _b.set(0, this.tipY, 0).applyMatrix4(m)); } else if (this.trailing) this.trail.clear();
    this.trailing = on;
  }
  private ignite(on: boolean): void { if (on) this.fire = this.combat.fx.emitter('fire', { position: this.motor.pos, rate: 26, scale: 0.7 }); else { this.fire?.stop?.(); this.fire = null; } }
}

export type KoCause = 'hit' | 'lava' | 'fall';

export class Combat {
  readonly fighters: Fighter[] = [];
  /** Extra things that can be hit: boss parts, crates. */
  readonly targets: Target[] = [];
  time = 0;
  friendlyFire = false;
  onKo: ((f: Fighter, by: Fighter | null, cause: KoCause) => void) | null = null;
  onHit: ((victim: Target, h: Hit, blocked: boolean) => void) | null = null;
  onParry: ((by: Fighter, attacker: Fighter) => void) | null = null;
  onDodge: ((by: Fighter, attacker: Fighter) => void) | null = null;
  onClash: ((a: Fighter, b: Fighter) => void) | null = null;
  onArmourBreak: ((f: Fighter) => void) | null = null;
  /** The floor was struck: `radius` around `at`. Arenas crack here. */
  onQuake: ((by: Fighter, at: THREE.Vector3, radius: number) => void) | null = null;
  /** @internal */ readonly fx: FxLike;
  constructor(readonly ctx: Ctx) { this.fx = ctx.fx as unknown as FxLike; }
  add(o: FighterOptions): Fighter { const f = new Fighter(this, o); this.fighters.push(f); return f; }

  ko(f: Fighter, cause: KoCause): void {
    if (!f.alive) return;
    f.alive = false; f.hp = 0; f.cancel(); f.blocking = false; f.frozen = f.dizzy = f.burning = 0;
    const by = f.lastBy && f.lastBy !== f && this.time - f.lastByAt < 6 ? f.lastBy : null;
    if (by) by.kos++;
    this.onKo?.(f, by, cause);
  }

  /** Before motor.step: turns buttons into swings and blocks, and slows the motor while busy. */
  control(f: Fighter, want: MoveIntent, dt: number): void {
    const m = f.motor;
    f.invuln = Math.max(0, f.invuln - dt); f.riposte = Math.max(0, f.riposte - dt); f.whiffed += dt; f.recoil = Math.max(0, f.recoil - dt); f.blockRest = Math.max(0, f.blockRest - dt);
    if (!f.alive) { want.x = want.z = 0; want.jump = want.dash = want.attack = want.attackHeld = want.block = false; f.blocking = false; return; }
    if (f.burning > 0) { f.burning -= dt; if (f.hp > 1) f.hp = Math.max(1, f.hp - 3 * dt); }
    f.chill = Math.max(0, f.chill - dt * 0.16);
    if (f.lag > 0) { if (want.attack) f.buffer = 0.2; f.queued ||= want.attack && !!f.swing && f.swing.kind !== 'charge'; want.x = want.z = 0; want.jump = want.dash = want.attack = false; return; }
    if (f.frozen > 0 || f.dizzy > 0) {
      f.frozen = Math.max(0, f.frozen - dt); f.dizzy = Math.max(0, f.dizzy - dt);
      want.x = want.z = 0; want.jump = want.dash = want.attack = want.attackHeld = want.block = false; f.blocking = false;
      if (f.swing) f.cancel();
      const still = f.frozen > 0 || f.dizzy > 0;
      if (still && (m.state === 'move' || m.state === 'dash')) { m.state = 'frozen'; if (f.dizzy > 0) f.character.anim.once('Hit_A', { seconds: 0.5, hold: f.dizzy, fade: 0.1 }); } else if (!still && m.state === 'frozen') { m.state = 'move'; f.character.anim.release(0.1); }
      return;
    }
    if (m.state === 'frozen') m.state = 'move';
    // The dash slips through blows, and a little longer than it lasts.
    if (m.state === 'dash') { if (f.dodge <= 0) f.dodged = false; f.dodge = 0.05; } else f.dodge = Math.max(0, f.dodge - dt);

    const down = m.state === 'knocked' || m.state === 'climb';
    const guarding = f.hasShield && want.block && !down && f.guard > 0.05 && (!f.swing || f.t > (f.swing.wind + f.swing.active) / f.weapon.speed);
    if (guarding && f.swing) f.cancel();
    if (guarding && !f.blocking) f.blockT = f.blockRest > 0 ? 1 : 0; else if (guarding) f.blockT += dt;
    if (!guarding && f.blocking) { f.blockRest = 0.3; m.faceYaw = null; }
    f.blocking = guarding;
    f.guard = clamp(f.guard + (f.blocking ? 0 : dt * 0.24));
    if (f.blocking) {
      f.character.anim.once('Melee_Blocking', { arms: true, seconds: 0.25, hold: 0.05, fade: 0.05 }); f.charge = 0;
      // Turns to whoever is close, so the shield is always on the right side.
      const t = this.aim(f, 7, Math.PI); if (t) { t.center(_a).sub(m.pos); m.faceYaw = Math.atan2(_a.x, _a.z); } else m.faceYaw = null;
    }

    if (want.attack) f.buffer = 0.18; else f.buffer = Math.max(0, f.buffer - dt);
    if (f.swing && want.dash && m.dashReady >= 1 && (f.t < (f.swing.wind / f.weapon.speed) * 0.7 || f.t > (f.swing.wind + f.swing.active) / f.weapon.speed) && !f.falling) f.cancel();
    if (f.buffer > 0 && !down && !f.blocking && f.recoil <= 0) {
      if (f.swing) { if (want.attack && f.swing.kind !== 'charge') { f.queued = true; f.buffer = 0; } }
      else { f.buffer = 0; if (Math.hypot(want.x, want.z) > 0.3) m.yaw = Math.atan2(want.x, want.z); this.begin(f, this.choose(f)); }
    }
    // Hold to charge.
    if (want.attackHeld && !f.swing && !down && !f.blocking && m.state !== 'dash') {
      const was = f.charge; f.charge = Math.min(CHARGE_TIME * 1.6, f.charge + dt);
      if (was < 0.12 && f.charge >= 0.12) f.character.anim.once(f.cls === 'fists' ? `${A0}Punch_A` : `${A2}Chop`, { arms: true, from: 0.1, seconds: 2.2, hold: 9, fade: 0.12 });
      if (was < CHARGE_TIME && f.charge >= CHARGE_TIME) { f.center(_a); this.fx.burst('magic', _a, { count: 10, color: f.weapon.element === 'ice' ? 0x8fe9ff : 0xffb040 }); this.ctx.audio.sfx('item_use', { at: m.pos, volume: f.human ? 0.8 : 0.4, pitch: 1.3 }); f.character.flash(); }
      if (f.charge > 0.2) f.character.anim.mixer.timeScale = f.charge > 0.42 ? 0.05 : 1;
    } else if (f.charge > 0) {
      const full = f.charge >= CHARGE_TIME; if (!f.swing) f.character.anim.release(0.08); f.charge = 0;
      if (full && !f.swing && !down) this.begin(f, MOVES[f.cls].charge);
    }

    if (f.swing) this.advance(f, dt);
    m.speedMult = (f.swing ? (f.swing.ticks ? 0.7 : f.swing.kind === 'smash' ? 0.5 : f.swing.kind === 'air' ? 0.8 : 0.36) : f.blocking ? 0.45 : f.charge > 0.2 ? 0.6 : 1) * (1 - f.chill * 0.4);
  }
  /** The button always does the sensible thing: thrust out of a dash, slash at someone in the air, smash when above. */
  private choose(f: Fighter): Swing {
    const set = MOVES[f.cls], m = f.motor;
    if (m.state === 'dash') return set.dash;
    if (m.grounded) return set.combo[f.combo % set.combo.length];
    const t = this.aim(f, f.reach + 1.4, 1.9);
    if (t) { t.center(_a); if (Math.abs(_a.y - 1.15 - m.pos.y) < 1.7 && !(t as Fighter).motor?.grounded) return set.air; }
    // Never plunge into the lava.
    _a.copy(m.pos); _a.y += 0.5; const h = this.ctx.physics.cast(_a, DOWN, 13, G.WORLD);
    return h && h.dist > 1.2 ? set.smash : set.air;
  }
  private begin(f: Fighter, s: Swing): void {
    const m = f.motor, sp = f.weapon.speed;
    f.swing = s; f.t = 0; f.queued = false; f.struck.clear(); f.swingId++; f.charge = 0; f.tick = 0; f.falling = false; f.dodge = 0;
    if (m.state === 'dash') m.state = 'move';
    const total = (s.wind + s.active + s.rest) / sp;
    f.character.anim.once(s.clip, { arms: (s.kind === 'light' && m.pace > 0.3) || (!!s.ticks), seconds: total, from: s.f[0], fade: 0.05, hold: 0.35 });
    // Turn toward the nearest rival in front and close the last metres: small hands need a little help.
    const reach = f.reach * (s.reach ?? 1), range = reach + (s.kind === 'dash' || s.lunge > 15 ? 6 : 3.4), t = this.aim(f, range, s.kind === 'air' ? 1.9 : 1.3);
    f.aimAt = t; let v = s.lunge;
    if (t) { t.center(_a).sub(m.pos); m.yaw = Math.atan2(_a.x, _a.z); const gap = Math.hypot(_a.x, _a.z) - t.radius - reach * 0.6; v = gap > 0 ? Math.min(Math.max(14, s.lunge), s.lunge * 0.5 + gap * (s.lunge > 12 ? 7 : 5)) : 0; }
    m.faceYaw = m.yaw;
    if (s.kind === 'smash') { m.vel.y = Math.max(m.vel.y, 5.5); if (t) { m.vel.x = _a.x * 1.6; m.vel.z = _a.z * 1.6; } }
    else {
      const sx = Math.sin(m.yaw), sz = Math.cos(m.yaw);
      if (v > 0 && m.grounded && !this.floor(m.pos.x + sx * 1.6, m.pos.y, m.pos.z + sz * 1.6)) v = Math.min(v, 2);
      if (v > 0) { m.vel.x = sx * v; m.vel.z = sz * v; }
      if (s.kind === 'air') m.vel.y = Math.max(m.vel.y, 3.5);
    }
    this.ctx.audio.sfx(f.weapon.twoHanded || s.kind !== 'light' ? 'swing_heavy' : 'swing_light', { at: m.pos, jitter: 0.08, volume: f.human ? 1 : 0.6, pitch: f.cls === 'fists' ? 1.25 : f.cls === 'hammer' ? 0.8 : 1 });
  }
  private floor(x: number, y: number, z: number): boolean { _d.set(x, y + 0.6, z); return !!this.ctx.physics.cast(_d, DOWN, 3.2, G.WORLD); }
  /** Nearest enemy within `range` and `halfAngle` of where f looks. */
  aim(f: Fighter, range: number, halfAngle: number): Target | null {
    let best: Target | null = null, score = Infinity;
    for (let i = 0, n = this.fighters.length + this.targets.length; i < n; i++) {
      const t: Target = i < this.fighters.length ? this.fighters[i] : this.targets[i - this.fighters.length];
      if (!t.alive || t === f || (t.team === f.team && !this.friendlyFire)) continue;
      t.center(_b).sub(f.motor.pos);
      if (Math.abs(_b.y - 1.1) > 3) continue;
      const d = Math.hypot(_b.x, _b.z) - t.radius, a = Math.abs(wrapAngle(Math.atan2(_b.x, _b.z) - f.motor.yaw));
      if (d > range || (a > halfAngle && d > 1.2)) continue;
      const s = d + a * 1.5; if (s < score) { score = s; best = t; }
    }
    return best;
  }
  private advance(f: Fighter, dt: number): void {
    const s = f.swing!, sp = f.weapon.speed, wind = s.wind / sp, active = s.active / sp, rest = s.rest / sp, m = f.motor, F = s.f;
    f.t += dt;
    if (s.kind === 'smash') { this.plunge(f, s, wind, dt); return; }
    // Pose on the time map: settle into the wind-up, snap through the contact, ease out.
    const t = f.t, total = wind + active + rest, base = (1 - F[0]) / total, turns = s.ticks ?? 1;
    const r = t < wind * 0.74 ? (F[1] - F[0]) / (wind * 0.74) : t < wind ? (F[2] - F[1]) / (wind * 0.26) : t < wind + active ? ((F[3] - F[2]) * turns) / active : (F[4] - F[3]) / rest;
    f.rate = r / base; f.character.anim.mixer.timeScale = f.rate;
    if (t < wind && f.aimAt?.alive) { f.aimAt.center(_a).sub(m.pos); m.yaw = dampAngle(m.yaw, Math.atan2(_a.x, _a.z), f.human ? 9 : 5, dt); m.faceYaw = m.yaw; }
    if (t >= wind && t < wind + active + dt) {
      if (s.ticks) { const k = Math.min(s.ticks - 1, Math.floor(((t - wind) / active) * s.ticks)); if (k !== f.tick) { f.tick = k; f.struck.clear(); f.character.anim.once(s.clip, { arms: true, seconds: total, from: F[0], fade: 0.02, hold: 0.35 }); this.ctx.audio.sfx('swing_heavy', { at: m.pos, volume: 0.5, pitch: 1 + k * 0.1 }); } }
      if (s.quake && t - dt < wind) this.quake(f, s, f.reach * 0.55 + s.quake);
      if (s.lunge > 15 && t < wind + active * 0.6) { const v = s.lunge * (1 - ((t - wind) / active) * 0.6), sx = Math.sin(m.yaw), sz = Math.cos(m.yaw); if (!m.grounded || this.floor(m.pos.x + sx * 1.5, m.pos.y, m.pos.z + sz * 1.5)) { m.vel.x = sx * v; m.vel.z = sz * v; } else { m.vel.x *= 0.4; m.vel.z *= 0.4; } }
      this.sweep(f, s, f.reach * (s.reach ?? 1));
      if (f.swing !== s) return;
    } else if (t >= wind + active + dt && t < wind + active + 2 * dt + 1e-6 && f.struck.size === 0) f.whiffed = 0;
    const list = MOVES[f.cls].combo, last = f.combo % list.length === list.length - 1;
    if (t >= wind + active && f.queued && s.kind === 'light' && !last) { f.combo++; this.begin(f, m.grounded ? list[f.combo % list.length] : this.choose(f)); return; }
    if (t >= total) { const q = f.queued; f.combo = 0; f.cancel(); if (q) f.buffer = 0.05; }
  }
  /** Falls with the blow and bursts on landing. */
  private plunge(f: Fighter, s: Swing, wind: number, dt: number): void {
    const m = f.motor, sp = f.weapon.speed, base = (1 - s.f[0]) / ((s.wind + s.active + s.rest) / sp);
    if (f.t < 50) {
      f.rate = f.t < wind ? (s.f[1] - s.f[0]) / wind / base : 0;
      if (f.t >= wind && !f.falling) { f.falling = true; m.vel.y = -24; m.vel.x *= 0.5; m.vel.z *= 0.5; }
      if (f.falling) {
        m.vel.y = Math.max(-33, m.vel.y - 40 * dt);
        _a.copy(m.pos); _a.y += 0.5; const h = this.ctx.physics.cast(_a, DOWN, 3.4, G.WORLD); if (h) f.rate = ((s.f[3] - s.f[1]) / 0.1) / base;
      }
      f.character.anim.mixer.timeScale = f.rate;
      if (f.t > 1.4) { f.cancel(); return; }
      if (!m.grounded || f.t < 0.05) return;
      f.t = 100; f.falling = false; f.rate = ((s.f[4] - s.f[3]) * sp) / s.rest / base;
      this.quake(f, s, f.reach * 0.55 + (s.quake ?? 1)); if (f.struck.size === 0) f.whiffed = 0;
      return;
    }
    f.character.anim.mixer.timeScale = f.rate;
    if (f.t > 100 + s.rest / sp) f.cancel();
  }
  /** Shock wave along the floor. */
  private quake(f: Fighter, s: Swing, radius: number): void {
    const { audio, engine } = this.ctx, fx = this.fx, m = f.motor, fwd = s.kind === 'smash' || s.kind === 'charge' ? 0 : f.reach * 0.7;
    _k.set(m.pos.x + Math.sin(m.yaw) * fwd, m.pos.y, m.pos.z + Math.cos(m.yaw) * fwd);
    fx.ring(_k, { to: radius * 1.25, life: 0.4 }); fx.burst('land', _k, { count: 18 }); fx.burst('debris', _k, { count: 8 }); fx.decal(_k, _d.set(0, 1, 0), { size: radius * 0.8 });
    audio.sfx('hit_heavy', { at: _k, pitch: 0.75, volume: f.human ? 1 : 0.7 }); if (f.human) engine.shake(0.3 + radius * 0.06);
    const qx = _k.x, qy = _k.y, qz = _k.z;
    for (let i = 0, n = this.fighters.length + this.targets.length; i < n; i++) {
      const t: Target = i < this.fighters.length ? this.fighters[i] : this.targets[i - this.fighters.length], who = t as Fighter;
      if (!t.alive || t === f || (t.team === f.team && !this.friendlyFire) || f.struck.has(t)) continue;
      t.center(_b); const dx = _b.x - qx, dz = _b.z - qz, d = Math.hypot(dx, dz);
      if (d - t.radius > radius || _b.y - 1.15 - qy > 1.5 || _b.y - 1.15 - qy < -2.6 || (who.motor && !who.motor.grounded && _b.y - 1.15 - qy > 0.8)) continue;
      this.strike(f, s, t, d > 0.05 ? dx / d : Math.sin(m.yaw), d > 0.05 ? dz / d : Math.cos(m.yaw), 1 - 0.4 * clamp((d - t.radius) / radius), true);
    }
    _k.set(qx, qy, qz); this.onQuake?.(f, _k, radius);
  }
  private sweep(f: Fighter, s: Swing, reach: number): void {
    const m = f.motor;
    for (let i = 0, n = this.fighters.length + this.targets.length; i < n; i++) {
      const t: Target = i < this.fighters.length ? this.fighters[i] : this.targets[i - this.fighters.length], who = i < this.fighters.length ? (t as Fighter) : null;
      if (!t.alive || t === f || (t.team === f.team && !this.friendlyFire) || f.struck.has(t)) continue;
      t.center(_b); _c.copy(_b).sub(m.pos);
      if (_c.y - 1.15 > 2.2 + t.radius + f.reachPlus || _c.y - 1.15 < -2.2 - t.radius) continue;
      const d = Math.hypot(_c.x, _c.z);
      if (d - t.radius > reach) continue;
      if (d > 0.9 && Math.abs(wrapAngle(Math.atan2(_c.x, _c.z) - m.yaw)) > s.arc / 2) continue;
      if (who && this.blades(f, s, who, d)) return;
      f.struck.add(t);
      // The point of a spear hurts most.
      const tip = f.cls === 'spear' && s.kind !== 'finish' && d - t.radius > reach * 0.62 ? 1.3 : 1;
      this.strike(f, s, t, d > 0.05 ? _c.x / d : Math.sin(m.yaw), d > 0.05 ? _c.z / d : Math.cos(m.yaw), tip, false);
      if (f.swing !== s) return;
    }
  }
  private strike(f: Fighter, s: Swing, t: Target, nx: number, nz: number, power: number, sweeping: boolean): void {
    // A blow pushes mostly where the attacker looks: that is how one aims a rival at the edge.
    const m = f.motor, all = s.arc > 6 || sweeping, fx = all ? nx : nx * 0.45 + Math.sin(m.yaw) * 0.55, fz = all ? nz : nz * 0.45 + Math.cos(m.yaw) * 0.55, l = Math.hypot(fx, fz) || 1;
    const push = f.weapon.knock * s.knock * f.might * (f.riposte > 0 ? 1.25 : 1) * (0.5 + power * 0.5), bonus = f.riposte > 0 ? 1.5 : 1;
    _hit.by = f; _hit.swing = s; _hit.damage = f.weapon.damage * s.dmg * f.might * power * bonus; _hit.heavy = s.kind !== 'light' && s.kind !== 'air' ? !s.ticks : bonus > 1; _hit.element = f.weapon.element; _hit.guard = s.guard ?? 1; _hit.sweeping = sweeping && s.kind !== 'finish'; _hit.lag = s.lag;
    _hit.knock.set((fx / l) * push, push * s.up + 2, (fz / l) * push);
    t.center(_b); _hit.at.copy(m.pos).lerp(_b, 0.72).setY(_b.y);
    if (t.hurt(_hit)) { f.riposte = 0; m.refresh(); if (f.swing) f.hold(s.lag * 0.85); f.onHitSomeone?.(t, _hit); if (f.human && _hit.heavy) this.ctx.engine.hitStop(0.035); if (s.kind === 'air') m.vel.y = Math.max(m.vel.y, 5); }
  }
  /** Two blades in the same place at the same time: sparks, and both step back. A much bigger blow breaks through. */
  private blades(f: Fighter, s: Swing, t: Fighter, d: number): boolean {
    const o = t.swing; if (!o || t.struck.has(f) || this.time - f.clashAt < 1.4 || this.time - t.clashAt < 1.4 || o.kind === 'smash' || s.kind === 'smash') return false;
    const w = o.wind / t.weapon.speed; if (t.t < w * 0.72 || t.t > w + o.active / t.weapon.speed + 0.02 || d - f.radius > t.reach) return false;
    _a.copy(f.motor.pos).sub(t.motor.pos); if (Math.abs(wrapAngle(Math.atan2(_a.x, _a.z) - t.motor.yaw)) > 0.9) return false;
    const rank = (g: Swing, c: WeaponClass): number => (g.kind === 'charge' ? 4 : g.kind === 'finish' || g.kind === 'dash' ? 2 : 1) + (c === 'hammer' ? 1.5 : c === 'axe' ? 0.5 : 0);
    if (Math.abs(rank(s, f.cls) - rank(o, t.cls)) > 1.6) return false;
    f.clashAt = t.clashAt = this.time; const l = Math.hypot(_a.x, _a.z) || 1, x = _a.x / l, z = _a.z / l;
    for (const g of [f, t]) { const k = g === f ? 1 : -1, c = g.combo; g.cancel(); g.combo = c; g.recoil = 0.2; g.motor.vel.set(x * k * 8, 0, z * k * 8); g.character.anim.once('Melee_Block_Hit', { seconds: 0.32, fade: 0.03 }); g.hold(0.11); }
    _a.copy(f.motor.pos).lerp(t.motor.pos, 0.5); _a.y += 1.35;
    const near = f.human || t.human; this.fx.burst('spark', _a, { count: 14, scale: 1.1 }); this.fx.ring(_a, { to: 2.2, life: 0.25 }); this.ctx.audio.sfx('block', { at: _a, pitch: 1.25, volume: near ? 1 : 0.6 });
    if (near) this.ctx.engine.shake(0.35);
    this.onClash?.(f, t);
    return true;
  }
  /** @internal */
  parry(f: Fighter, by: Fighter, h: Hit): void {
    f.guard = Math.min(1, f.guard + 0.25); f.riposte = 1.3; f.parries++; f.blockT = 0; f.hold(0.09);
    by.release(); by.cancel(); by.charge = 0; by.dizzy = Math.max(by.dizzy, 0.95); by.combo = 0; by.motor.vel.set(-Math.sin(by.motor.yaw) * 7, 0, -Math.cos(by.motor.yaw) * 7); by.hold(0.13);
    const near = f.human || by.human; f.center(_a); _a.x += Math.sin(f.motor.yaw) * 0.8; _a.z += Math.cos(f.motor.yaw) * 0.8;
    this.fx.burst('spark', _a, { count: 16, scale: 1.15 }); this.fx.ring(_a, { to: 3, life: 0.35, color: 0xbff2ff }); by.center(_b); _b.y += 1.4; this.fx.burst('ko_stars', _b, { count: 8 });
    this.ctx.audio.sfx('shield', { at: _a, pitch: 1.2, volume: near ? 1 : 0.6 }); this.ctx.audio.sfx('block', { at: _a, pitch: 1.5, volume: near ? 1 : 0.5 });
    if (near) { this.ctx.engine.hitStop(0.05); this.ctx.engine.shake(0.4); }
    f.character.anim.once('Melee_Block_Hit', { arms: true, seconds: 0.3, fade: 0.02 }); void h;
    this.onParry?.(f, by);
  }
  /** @internal */
  dodgedBlow(f: Fighter, h: Hit): void {
    f.center(_a); this.fx.burst('dash', _a, { dir: f.motor.vel, count: 14 }); this.ctx.audio.sfx('whoosh', { at: _a, pitch: 1.3, volume: f.human ? 1 : 0.5 }); f.motor.refresh();
    if (f.human) this.ctx.engine.slowmo(0.35, 0.28);
    this.onDodge?.(f, h.by!);
  }
  /** @internal */
  guardBroken(f: Fighter): void { f.center(_a); this.fx.burst('ko_stars', _a, { count: 10 }); this.fx.burst('debris', _a, { count: 8 }); this.ctx.audio.sfx('break_block', { at: _a, pitch: 0.85 }); if (f.human) this.ctx.engine.shake(0.6); }
  /** @internal */
  shatter(f: Fighter): void { f.center(_a); this.fx.burst('ice', _a, { count: 26, scale: 1.3 }); this.ctx.audio.sfx('freeze', { at: _a, pitch: 1.4 }); }
  /** @internal The armour layer is gone: one loud crack. */
  armourBroken(f: Fighter): void {
    f.center(_a); this.fx.burst('block_break', _a, { count: 18, color: 0xcfd8e3 }); this.fx.burst('spark', _a, { count: 18 }); this.fx.ring(_a, { to: 2.6, life: 0.3 });
    this.ctx.audio.sfx('break_block', { at: _a, pitch: 1.2 }); this.ctx.audio.sfx('block', { at: _a, pitch: 0.7 }); if (f.human) this.ctx.engine.shake(0.5);
    this.onArmourBreak?.(f);
  }
  feedback(victim: Fighter, h: Hit, blocked: boolean): void {
    const { audio, engine } = this.ctx, fx = this.fx, near = victim.human || !!h.by?.human;
    fx.burst(blocked ? 'spark' : h.heavy ? 'hit_heavy' : 'hit', h.at, { dir: h.knock });
    if (h.element && !blocked) fx.burst(h.element === 'fire' ? 'lava_splash' : 'ice', h.at, { count: 8 });
    audio.sfx(blocked ? 'block' : h.heavy ? 'hit_heavy' : 'hit', { at: h.at, volume: near ? 1 : 0.55, jitter: 0.08, pitch: h.by?.cls === 'hammer' ? 0.82 : h.by?.cls === 'fists' ? 1.12 : 1 });
    if (victim.human) { engine.shake(h.heavy ? 0.6 : 0.35); audio.sfx('hurt', { at: h.at, volume: 0.6 }); } else if (h.by?.human && h.heavy) engine.shake(0.32);
    this.onHit?.(victim, h, blocked);
  }
  step(dt: number): void { this.time += dt; for (const f of this.fighters) f.tickState(dt); }
}
