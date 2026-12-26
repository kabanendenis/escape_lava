// Two animation layers on one skeleton: legs keep running while the arms swing a sword.
import * as THREE from 'three';
import { approach } from '../core/math';

const UPPER = /^(spine|chest|head|upperarm|lowerarm|wrist|hand|handslot)/i;
type Half = 'lower' | 'upper';
const split = new WeakMap<THREE.AnimationClip, Record<Half, THREE.AnimationClip>>();
function halves(clip: THREE.AnimationClip): Record<Half, THREE.AnimationClip> {
  let h = split.get(clip);
  if (!h) {
    const up: THREE.KeyframeTrack[] = [], low: THREE.KeyframeTrack[] = [];
    for (const t of clip.tracks) (UPPER.test(t.name) ? up : low).push(t);
    h = { upper: new THREE.AnimationClip(clip.name + '^', clip.duration, up), lower: new THREE.AnimationClip(clip.name + 'v', clip.duration, low) };
    split.set(clip, h);
  }
  return h;
}

export interface PlayOptions { fade?: number; speed?: number; once?: boolean; from?: number; /** Restart even if it is already playing. */ again?: boolean }
interface Slot { name: string; action: THREE.AnimationAction; w: number; to: number; rate: number }

class Layer {
  current = '';
  private readonly slots = new Map<string, Slot>();
  constructor(private readonly mixer: THREE.AnimationMixer, private readonly clips: Map<string, THREE.AnimationClip>, private readonly half: Half) {}
  play(name: string, o: PlayOptions = {}): void {
    if (name === this.current && !o.again) { const s = this.slots.get(name); if (s) s.action.timeScale = o.speed ?? 1; return; }
    let s = this.slots.get(name);
    if (!s) {
      const clip = this.clips.get(name);
      if (!clip) { console.warn(`animation "${name}" does not exist`); return; }
      s = { name, action: this.mixer.clipAction(halves(clip)[this.half]), w: 0, to: 0, rate: 8 };
      this.slots.set(name, s);
    }
    const rate = 1 / Math.max(0.001, o.fade ?? 0.14);
    for (const other of this.slots.values()) { other.to = 0; other.rate = rate; }
    s.to = 1; s.rate = rate; this.current = name;
    s.action.reset();
    s.action.time = (o.from ?? 0) * s.action.getClip().duration;
    s.action.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    s.action.clampWhenFinished = true; s.action.timeScale = o.speed ?? 1; s.action.enabled = true;
    s.action.setEffectiveWeight(s.w); s.action.play();
  }
  speed(v: number): void { const s = this.slots.get(this.current); if (s) s.action.timeScale = v; }
  phase(): number { const s = this.slots.get(this.current); return s ? s.action.time / s.action.getClip().duration : 0; }
  update(dt: number): void {
    for (const s of this.slots.values()) {
      if (s.w === s.to) { if (s.w === 0 && s.action.isRunning()) s.action.stop(); continue; }
      s.w = approach(s.w, s.to, s.rate * dt);
      // A first frame without any time (dt 0) leaves the weight at 0: that clip is on its way in, not out.
      if (s.w === 0 && s.to === 0) s.action.stop(); else s.action.setEffectiveWeight(s.w);
    }
  }
}

export class Animator {
  readonly mixer: THREE.AnimationMixer;
  private readonly low: Layer; private readonly up: Layer;
  private base = ''; private baseSpeed = 1;
  private full = 0; private arms = 0;
  constructor(root: THREE.Object3D, readonly clips: Map<string, THREE.AnimationClip>) {
    this.mixer = new THREE.AnimationMixer(root);
    this.low = new Layer(this.mixer, clips, 'lower'); this.up = new Layer(this.mixer, clips, 'upper');
  }
  duration(name: string): number { return this.clips.get(name)?.duration ?? 0; }
  /** The looping state underneath everything else: idle, walk, run, fall. */
  loop(name: string, fade = 0.14, speed = 1): void {
    this.base = name; this.baseSpeed = speed;
    if (this.full <= 0) this.low.play(name, { fade, speed });
    if (this.full <= 0 && this.arms <= 0) this.up.play(name, { fade, speed });
  }
  /** One-shot. `arms` leaves the legs to the loop. `seconds` stretches the clip to that length. */
  once(name: string, o: { arms?: boolean; seconds?: number; fade?: number; from?: number; hold?: number } = {}): void {
    const d = this.duration(name) * (1 - (o.from ?? 0)), len = o.seconds ?? d, speed = d / Math.max(0.05, len), p = { once: true, again: true, speed, fade: o.fade ?? 0.07, from: o.from };
    this.up.play(name, p); this.arms = len + (o.hold ?? 0);
    if (!o.arms) { this.low.play(name, p); this.full = len + (o.hold ?? 0); }
  }
  get busy(): boolean { return this.full > 0; }
  get armsBusy(): boolean { return this.arms > 0; }
  /** Cut a one-shot short. */
  release(fade = 0.12): void { if (this.full > 0 || this.arms > 0) { this.full = this.arms = 0; this.back(fade); } }
  private back(fade = 0.16): void {
    if (!this.base) return;
    if (this.full <= 0) this.low.play(this.base, { fade, speed: this.baseSpeed });
    if (this.arms <= 0) this.up.play(this.base, { fade, speed: this.baseSpeed, from: this.full <= 0 ? this.low.phase() : 0 });
  }
  update(dt: number): void {
    const was = this.full > 0, wasArms = this.arms > 0;
    if (was) this.full -= dt;
    if (wasArms) this.arms -= dt;
    if ((was && this.full <= 0) || (wasArms && this.arms <= 0)) this.back();
    this.low.update(dt); this.up.update(dt);
    this.mixer.update(dt);
  }
}
