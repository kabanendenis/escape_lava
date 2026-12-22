// One Fx per scene: sky, lava, particles and the clock they share.
import * as THREE from 'three';
import type { QualitySettings } from '../core/types';
import { GlowField, type GlowOptions, type Glows } from './glows';
import { Lava, Lavafall, type LavaOptions, type LavafallOptions } from './lava';
import { Particles, type BurstName, type BurstOptions, type DecalOptions, type Emitter, type EmitterName, type EmitterOptions, type RingOptions, type Trail, type TrailOptions } from './particles';
import { env, lavaUniforms, resetShared, setRenderer } from './shared';
import { Sky, type EnvOptions, type EnvPreset, type WeatherName } from './sky';

export type { GlowOptions, Glows } from './glows';
export type { Lava, Lavafall, LavaOptions, LavafallOptions } from './lava';
export type { BurstName, BurstOptions, DecalOptions, Emitter, EmitterName, EmitterOptions, RingOptions, Trail, TrailOptions } from './particles';
export type { EnvOptions, EnvPreset, WeatherName } from './sky';
export { canDissolve, hitState, instanceHits, patchMaterial, rockMaterial, lavaUniforms, type HitState, type RockOptions } from './materials';

export class Fx {
  readonly sky: Sky; readonly particles: Particles;
  private readonly glowField: GlowField;
  private readonly lavas: Lava[] = []; private readonly falls: { fall: Lavafall; foot: Emitter | null }[] = [];
  /** renderer is only needed when no Post was made before. */
  constructor(readonly scene: THREE.Scene, readonly quality: QualitySettings, renderer?: THREE.WebGLRenderer) {
    if (renderer) setRenderer(renderer);
    resetShared(); this.sky = new Sky(scene, quality); this.particles = new Particles(scene, quality); this.glowField = new GlowField(scene);
  }
  get sun(): THREE.DirectionalLight { return this.sky.sun; }
  /** Seconds this scene has run; stops with the game when dt is 0. */
  get time(): number { return env.time.value; }
  environment(preset: EnvPreset, o?: EnvOptions): void { this.sky.set(preset, o); this.particles.setWeather(this.sky.weather, this.sky.weatherAmount); }
  followShadow(target: THREE.Vector3, range?: number): void { this.sky.followShadow(target, range); }
  weather(name: WeatherName, amount = 1): void { this.particles.setWeather(name, amount); }

  createLava(o: LavaOptions = {}): Lava {
    const l = new Lava(this.scene, { ...o, light: o.light ?? !this.lavas.some((x) => x.light) }, this.quality);
    l.onSplash = this.splash; this.lavas.push(l);
    if (l.light) { lavaUniforms.level.value = l.level; lavaUniforms.strength.value = l.lightStrength; }
    return l;
  }
  /** `foot: false` leaves out the spray at the bottom. */
  createLavafall(o: LavafallOptions & { foot?: boolean }): Lavafall {
    const f = new Lavafall(this.scene, o); this.falls.push({ fall: f, foot: o.foot === false ? null : this.emitter('lava_foot', { position: f.foot, scale: Math.min(1.8, 0.6 + o.width * 0.12), area: Math.max(1, o.width * 0.4) }) }); return f;
  }
  removeLava(l: Lava): void { const i = this.lavas.indexOf(l); if (i >= 0) { this.lavas.splice(i, 1); l.dispose(); if (l.light) lavaUniforms.strength.value = 0; } }
  removeLavafall(f: Lavafall): void { const i = this.falls.findIndex((x) => x.fall === f); if (i >= 0) { this.falls[i].foot?.stop(); this.falls.splice(i, 1); f.dispose(); } }
  private readonly splash = (pos: THREE.Vector3, power: number, small: boolean): void => {
    if (small) this.particles.burst('lava_pop', pos, SMALL(power)); else this.particles.burst('lava_splash', pos, SMALL(0.45 + power * 0.55));
  };

  burst(name: BurstName, pos: THREE.Vector3, o?: BurstOptions): void { this.particles.burst(name, pos, o); }
  emitter(name: EmitterName, o?: EmitterOptions): Emitter { return this.particles.emitter(name, o); }
  ring(pos: THREE.Vector3, o?: RingOptions): void { this.particles.ring(pos, o); }
  decal(pos: THREE.Vector3, normal: THREE.Vector3, o?: DecalOptions): void { this.particles.decal(pos, normal, o); }
  trail(o?: TrailOptions): Trail { return this.particles.trail(o); }
  /** Soft light spots (lanterns, fairy lights, torches). One draw call for all groups. `size` is the radius; several colours take turns. */
  glows(points: readonly THREE.Vector3[], color: THREE.ColorRepresentation | readonly THREE.ColorRepresentation[] = '#ffb45a', size = 0.8, o?: GlowOptions): Glows { return this.glowField.add(points, color, size, o); }

  update(dt: number, camera: THREE.Camera): void {
    env.time.value += dt; this.sky.update(camera);
    for (let i = 0; i < this.lavas.length; i++) this.lavas[i].update(dt, camera);
    for (let i = 0; i < this.falls.length; i++) this.falls[i].fall.update();
    this.particles.update(dt, camera);
  }
  dispose(): void {
    for (const l of this.lavas) l.dispose(); for (const f of this.falls) f.fall.dispose(); this.lavas.length = this.falls.length = 0;
    this.glowField.dispose(); this.particles.dispose(); this.sky.dispose();
  }
}
const small: BurstOptions = {}; const SMALL = (scale: number): BurstOptions => { small.scale = scale; return small; };
