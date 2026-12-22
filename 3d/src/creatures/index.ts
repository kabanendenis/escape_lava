// The two creatures as guests in other scenes: a few lines to use, no work while nobody sees them.
//   await loadDragon(); const iskra = iskraCameo({ scene, audio, nest, tame: () => !!save.data.flags.dragon, centre, radius: 90, height: 60 });
//   await loadMagnus(); const magnus = magnusCameo({ scene, audio, at: craterLake, yaw, scale: 0.4 });
//   every frame: iskra.update(dt, camera, hero.motor.pos); magnus.update(dt, camera, hero.motor.pos);   at the end: dispose()
import * as THREE from 'three';
import type { AudioBus } from '../core/audio';
import { clamp, damp, smooth } from '../core/math';
import { createDragon, loadDragon, type Dragon } from './dragon';
import { boulderGeometry, createMagnus, loadMagnus, MAGNUS_TIMING, type Magnus, type MagnusState } from './magnus';

export { boulderGeometry, createDragon, createMagnus, loadDragon, loadMagnus, type Dragon, type Magnus };

const _m = new THREE.Matrix4(), _f = new THREE.Frustum(), _s = new THREE.Sphere(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
function seen(camera: THREE.Camera, at: THREE.Vector3, r: number): boolean { _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); _s.center.copy(at); _s.radius = r; return _f.intersectsSphere(_s); }
type Ears = Pick<AudioBus, 'sfx'>;

export interface IskraCameoOptions {
  scene: THREE.Object3D; audio?: Ears;
  /** Where she sleeps once she is a friend, and the way she looks. */
  nest: THREE.Vector3; yaw?: number; scale?: number;
  /** Asked now and then: true after the hunt was won. */
  tame: () => boolean;
  /** Her circle while she is wild. */
  centre?: THREE.Vector3; radius?: number; height?: number;
  patch?: (m: THREE.Material) => void;
}
export interface IskraCameo { readonly dragon: Dragon; /** True while the hero stands close enough to climb on. */ readonly near: boolean; update(dt: number, camera: THREE.Camera, hero?: THREE.Vector3): void; dispose(): void }

export function iskraCameo(o: IskraCameoOptions): IskraCameo {
  const size = o.scale ?? 1.4, centre = o.centre ?? o.nest, R = o.radius ?? 90, H = o.height ?? 60; let t = 0, tame = o.tame(), awake = 0, joy = 1, ask = 0, call = 6, near = false; const at = new THREE.Vector3(), dir = new THREE.Vector3(0, 0, 1), face = new THREE.Vector3();
  const d = createDragon({ look: tame ? 1 : 0, patch: o.patch, onEvent: (e, p) => { if (e === 'roar') o.audio?.sfx('dragon_roar', { at: p, volume: 0.7 }); else if (e === 'wing') o.audio?.sfx('dragon_wing', { at: p, volume: 0.3 }); else if (e === 'chirp') o.audio?.sfx('npc_voice', { at: p, pitch: 1.7 }); } });
  d.root.scale.setScalar(size); o.scene.add(d.root);
  const settle = (): void => { if (tame) { d.play('sleep'); d.root.position.copy(o.nest); d.root.rotation.set(0, o.yaw ?? 0, 0); } else d.play('glide'); }; settle(); d.update(1 / 60);
  return {
    dragon: d, get near() { return near; },
    update(dt, camera, hero) {
      t += dt; if ((ask -= dt) < 0) { ask = 1; const now = o.tame(); if (now !== tame) { tame = now; d.setLook(tame ? 1 : 0); settle(); } }
      if (!tame) { const a = (t * 17) / R; at.set(centre.x + Math.sin(a) * R, centre.y + H + Math.sin(t * 0.23) * 8, centre.z + Math.cos(a) * R); near = false; if (!(d.root.visible = seen(camera, at, 13 * size))) return; dir.set(Math.cos(a), Math.cos(t * 0.23) * 0.1, -Math.sin(a)).normalize(); d.play(Math.sin(t * 0.4) > 0.2 ? 'fly' : 'glide'); if ((call -= dt) < 0) { call = 22; d.play('roar'); } d.moveTo(at, dir, 17); d.lookAt(null); d.update(dt); return; }
      const q = hero ? hero.distanceTo(o.nest) : 99; near = q < 7.5 * size; if (!(d.root.visible = seen(camera, o.nest, 10 * size))) return;
      if (q < 13 * size) { if (awake <= 0) { d.play('stand'); joy = 1.1; } awake = 5; } else awake -= dt; if (awake <= 0) d.play('sleep'); else if ((joy -= dt) < 0) { joy = 6.5; d.play('happy'); } d.lookAt(awake > 0 && hero ? face.copy(hero).setY(hero.y + 1.5) : null); d.update(dt);
    },
    dispose() { d.root.removeFromParent(); d.dispose(); },
  };
}

export interface MagnusCameoOptions {
  scene: THREE.Object3D; audio?: Ears;
  /** Middle of the lava in the crater, the way he looks, his size (1 = 66 units from the lava to the crown). */
  at: THREE.Vector3; yaw?: number; scale?: number;
  /** How far he comes up when he only peeks: 0 = nothing, 1 = all of him. Default 0.55. */
  peek?: number; /** Seconds between two visits. Default 24. */ every?: number;
  /** True after the finale: he sleeps, and snores. */ asleep?: () => boolean;
  patch?: (m: THREE.Material) => void;
}
export interface MagnusCameo {
  readonly giant: Magnus; readonly up: number;
  /** He climbs out, takes a stone and throws it. `release` gets the place of the stone in his hand when it leaves it. */
  throwAt(target: THREE.Vector3, release: (from: THREE.Vector3, to: THREE.Vector3) => void): boolean;
  /** Stay up (flood mode) or go back to peeking. */
  stay(on: boolean): void; act(what: MagnusState): void;
  update(dt: number, camera: THREE.Camera, hero?: THREE.Vector3): void; dispose(): void;
}

export function magnusCameo(o: MagnusCameoOptions): MagnusCameo {
  const k = o.scale ?? 0.4, tall = 72 * k, peek = o.peek ?? 0.55, every = o.every ?? 24, eye = new THREE.Vector3().copy(o.at).setY(o.at.y + tall * 0.5), target = new THREE.Vector3(); let up = 0, want = 0, wait = every * 0.4, show = 0, stay = false, busy = 0, asked = 0, sleeps = o.asleep?.() ?? false, release: ((from: THREE.Vector3, to: THREE.Vector3) => void) | null = null, delay = -1;
  const g = createMagnus({ mood: 0.4, patch: o.patch, onEvent: (e, p) => {
    if (e === 'throw') { const r = release; release = null; r?.(_b.copy(p), target); o.audio?.sfx('whoosh', { at: p, pitch: 0.6 }); } else if (e === 'scoop') o.audio?.sfx('splash_lava', { at: p, pitch: 0.8 }); else if (e === 'roar') o.audio?.sfx('giant_roar', { at: p }); else if (e === 'laugh') o.audio?.sfx('giant_roar', { at: p, pitch: 1.45, volume: 0.5 }); else if (e === 'snore') o.audio?.sfx('giant_roar', { at: p, pitch: 0.6, volume: 0.2 }); else if (e === 'sneeze') o.audio?.sfx('explosion', { at: p, pitch: 0.8, volume: 0.6 }); } });
  g.root.scale.setScalar(k); g.root.position.copy(o.at); g.root.rotation.y = o.yaw ?? 0; g.root.visible = false; o.scene.add(g.root); if (sleeps) g.play('sleep'); g.update(1 / 60);
  return {
    giant: g, get up() { return up; },
    throwAt(to, cb) { if (busy > 0) return false; target.copy(to); release = cb; delay = up < 0.9 ? 1.2 : 0; busy = MAGNUS_TIMING.throw.total + delay; return true; },
    stay(on) { stay = on; }, act(what) { g.play(what); },
    update(dt, camera, hero) {
      if ((asked -= dt) < 0) { asked = 1; const now = o.asleep?.() ?? false; if (now !== sleeps) { sleeps = now; g.play(sleeps ? 'sleep' : 'idle'); } }
      if (busy > 0) { busy -= dt; if (delay >= 0 && (delay -= dt) < 0) g.play('throw', { side: Math.random() < 0.5 ? 1 : -1 }); }
      if (sleeps) want = 1; else if (stay || busy > 0) want = 1; else if (show > 0) { show -= dt; want = show > 0 ? peek : 0; } else if ((wait -= dt) < 0) { wait = every; show = 7; if (Math.random() < 0.35) g.play(Math.random() < 0.5 ? 'laugh' : 'sneeze'); }
      up = damp(up, want, want > up ? 2.4 : 1.6, dt); const out = up > 0.02; g.root.visible = out && seen(camera, eye, tall * 0.75);
      // A throw must happen even when nobody looks.
      if (!g.root.visible && !release) return; g.root.position.y = o.at.y - (1 - smooth(clamp(up))) * tall * 1.05; g.lookAt(hero ? _a.copy(hero) : null); g.update(dt);
    },
    dispose() { g.root.removeFromParent(); g.dispose(); },
  };
}
