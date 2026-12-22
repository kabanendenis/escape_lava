// A hero on screen: model, skin, animation, held items, squash and lean, and the shadow that shows where they will land.
import * as THREE from 'three';
import type { Assets, HeroId } from '../core/assets';
import type { Ctx } from '../core/types';
import { G, type Physics } from '../core/physics';
import { clamp, damp, wrapAngle } from '../core/math';
import { Animator } from './anim';
import type { CharacterMotor, MotorEvent } from './motor';
import { dress, type Outfit } from './cosmetics';

export type BoneName = 'head' | 'chest' | 'hips' | 'handslotr' | 'handslotl';
const LARGE: ReadonlySet<string> = new Set(['barbarian_large', 'golem']);
const DOWN = { x: 0, y: -1, z: 0 };
const _p = new THREE.Vector3();

let shadowMap: THREE.Texture | null = null;
function blobTexture(): THREE.Texture {
  if (shadowMap) return shadowMap;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 6, 32, 32, 31);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.65, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return (shadowMap = new THREE.CanvasTexture(c));
}
let blobGeo: THREE.BufferGeometry | null = null;

export interface CharacterOptions { hero?: HeroId; skin?: string; decorations?: string[]; /** Armour level: plates over the skin. */ armour?: number; /** Show the landing shadow. Default true. */ marker?: boolean; scale?: number }

export class Character {
  readonly root = new THREE.Group();
  /** Leans, flips and squashes; the model hangs below it. */
  readonly body = new THREE.Group();
  readonly model: THREE.Object3D;
  readonly anim: Animator;
  readonly outfit: Outfit;
  /** Idle loop, e.g. 'Melee_2H_Idle' while a fight is on. */
  idle = 'Idle_A';
  run = 'Running_A';
  /** Set by board riding, sitting and cutscenes: the character stops choosing animations itself. */
  pose: string | null = null;
  private readonly assets: Assets; private readonly physics: Physics; private readonly scene: THREE.Scene;
  private readonly marker: THREE.Mesh | null = null;
  private readonly held: Partial<Record<'r' | 'l', THREE.Object3D>> = {};
  private squash = 0; private squashV = 0; private lean = 0; private pitch = 0; private flip = 0; private tumble = 0; private lift = 0; private airborne = 0; private blink = 0;
  private lod = 0; private skipped = 0;

  constructor(ctx: Pick<Ctx, 'assets' | 'physics' | 'scene'> & Partial<Pick<Ctx, 'fx'>>, o: CharacterOptions = {}) {
    this.assets = ctx.assets; this.physics = ctx.physics; this.scene = ctx.scene;
    this.outfit = dress(ctx.assets, { skin: o.skin, hero: o.hero, decorations: o.decorations, armour: o.armour, fx: ctx.fx });
    this.model = this.outfit.model;
    this.anim = new Animator(this.model, ctx.assets.clips(LARGE.has(this.outfit.hero) ? 'large' : 'medium'));
    this.body.add(this.model); this.root.add(this.body); this.root.scale.setScalar(o.scale ?? 1);
    ctx.scene.add(this.root);
    if (o.marker !== false) {
      blobGeo ??= new THREE.CircleGeometry(0.72, 20).rotateX(-Math.PI / 2);
      this.marker = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: blobTexture(), color: 0x0b0705, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      this.marker.renderOrder = 2; ctx.scene.add(this.marker);
    }
    this.anim.loop(this.idle, 0);
  }
  bone(name: BoneName): THREE.Object3D {
    const b = this.model.getObjectByName(name);
    if (!b) throw new Error(`hero has no bone ${name}`);
    return b;
  }
  /** Put a model into a hand, or empty it with null. */
  hold(hand: 'r' | 'l', model: string | THREE.Object3D | null, o: { scale?: number; rotation?: THREE.Euler } = {}): THREE.Object3D | null {
    this.held[hand]?.removeFromParent(); delete this.held[hand];
    if (!model) return null;
    const obj = typeof model === 'string' ? this.assets.model(model) : model;
    if (o.scale) obj.scale.setScalar(o.scale);
    if (o.rotation) obj.rotation.copy(o.rotation);
    this.bone(hand === 'r' ? 'handslotr' : 'handslotl').add(obj); this.held[hand] = obj;
    return obj;
  }
  heldItem(hand: 'r' | 'l'): THREE.Object3D | undefined { return this.held[hand]; }

  /** Wire this to motor.onEvent (or call it from your own handler) for squash, flips and landings. */
  react(e: MotorEvent, power: number): void {
    if (e === 'jump') { this.squashV = 7; this.anim.once('Jump_Start', { seconds: 0.22, fade: 0.04 }); }
    else if (e === 'airjump') { this.squashV = 5; this.flip = 1; }
    else if (e === 'bounce') { this.squashV = 11; this.flip = power > 20 ? 1 : 0; }
    else if (e === 'land') { this.squashV = -clamp(power / 3.2, 1.5, 9); this.tumble = 0; if (power > 17 && !this.anim.busy) this.anim.once('Jump_Land', { seconds: 0.3, from: 0.1 }); }
    else if (e === 'dash') { this.squashV = 4; this.anim.once('Dodge_Forward', { seconds: 0.3, fade: 0.03 }); }
    else if (e === 'climb') this.anim.once('PickUp', { seconds: 0.3, from: 0.45, fade: 0.05 });
    else if (e === 'knock') { this.anim.once('Hit_B', { seconds: 0.45, fade: 0.03 }); if (power > 13) this.tumble = 1; }
  }
  /** White flash after a hit. */
  flash(): void { this.outfit.flash(1); this.blink = 1; }
  /** Half-transparent flicker while untouchable. */
  set ghost(on: boolean) { this.outfit.ghost(on); }

  update(dt: number, alpha: number, motor: CharacterMotor, camera?: THREE.Vector3): void {
    motor.at(alpha, this.root.position);
    if (motor.stepLift) { this.lift += motor.stepLift; motor.stepLift = 0; }
    this.lift = damp(this.lift, 0, 16, dt);
    this.root.position.y -= this.lift + 0.04;
    const yaw = motor.prevYaw + wrapAngle(motor.yaw - motor.prevYaw) * alpha;
    this.root.rotation.y = yaw;

    if (!this.pose) this.choose(motor);
    else this.anim.loop(this.pose);

    // Springs: squash and stretch, leaning into turns and speed.
    this.squashV += (-this.squash * 260 - this.squashV * 17) * dt; this.squash = clamp(this.squash + this.squashV * dt, -0.42, 0.42);
    const turn = dt > 0 ? wrapAngle(motor.yaw - motor.prevYaw) * 60 : 0;
    this.lean = damp(this.lean, clamp(-turn * 0.045, -0.3, 0.3) * clamp(motor.pace), 9, dt);
    this.pitch = damp(this.pitch, motor.state === 'dash' ? 0.5 : motor.grounded ? clamp(motor.pace) * 0.09 : 0, 12, dt);
    this.flip = Math.max(0, this.flip - dt / 0.42);
    if (this.tumble > 0) this.tumble += dt * 11;
    const f = this.flip > 0 ? (1 - this.flip) * Math.PI * 2 : 0, spin = this.tumble > 0 ? this.tumble : 0;
    this.body.position.y = f || spin ? 1.1 : 0; this.model.position.y = f || spin ? -1.1 : 0;
    this.body.rotation.set(this.pitch + f - spin, 0, this.lean);
    const s = this.squash; this.body.scale.set(1 - s * 0.55, 1 + s, 1 - s * 0.55);
    if (this.blink > 0) { this.blink = Math.max(0, this.blink - dt * 7); this.outfit.flash(this.blink); }

    // Far heroes are animated every second or third frame; nobody can tell.
    const d2 = camera ? camera.distanceToSquared(this.root.position) : 0;
    this.lod = d2 > 6400 ? 3 : d2 > 1600 ? 1 : 0;
    if (this.skipped < this.lod) this.skipped++;
    else { this.anim.update(dt * (this.skipped + 1)); this.skipped = 0; }
    this.outfit.update(dt);
    if (this.marker) this.placeMarker(motor);
  }
  private choose(m: CharacterMotor): void {
    const a = this.anim;
    if (m.grounded || m.state === 'climb') {
      this.airborne = 0;
      if (m.pace < 0.06) a.loop(this.idle, 0.18);
      else if (m.pace < 0.5) a.loop('Walking_A', 0.14, 0.6 + m.pace * 1.8);
      else a.loop(this.run, 0.12, 0.55 + m.pace * 0.75);
    } else if (++this.airborne > 4) a.loop('Jump_Idle', 0.15);
  }
  private placeMarker(m: CharacterMotor): void {
    const mk = this.marker!;
    _p.copy(this.root.position); _p.y += 0.8;
    const h = this.physics.cast(_p, DOWN, 40, G.WORLD);
    mk.visible = !!h && this.root.visible;
    if (!h) return;
    const drop = Math.max(0, h.dist - 0.8);
    mk.position.copy(h.point); mk.position.y += 0.05;
    mk.scale.setScalar(this.root.scale.x * (m.grounded ? 1 : clamp(1.15 - drop * 0.02, 0.6, 1.15)));
    (mk.material as THREE.MeshBasicMaterial).opacity = m.grounded ? 0.32 : 0.62;
  }
  set visible(v: boolean) { this.root.visible = v; if (this.marker && !v) this.marker.visible = false; }
  dispose(): void { this.root.removeFromParent(); this.marker?.removeFromParent(); (this.marker?.material as THREE.Material | undefined)?.dispose(); this.outfit.dispose(); this.anim.mixer.stopAllAction(); void this.scene; }
}
