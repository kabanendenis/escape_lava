// Runs the real mode without a browser: the three kinds of worker answer at once and in place, everything that draws
// or sounds is a stand-in, and the lava is the real simulation. Used by flood.test.ts and by hand.
import type { Ctx, ModeSetup } from '../../../core/types';
import type { SimJob, SimReply, MeshJob, LightJob } from '../../../voxel/protocol';
import { nothing } from '../body';

const handlers: Record<string, (e: { data: unknown }) => void> = {};
let inbox: ((m: unknown) => void) | null = null;
/** The simulation worker's own file is loaded with a fake `self`. */
export async function installWorkers(): Promise<void> {
  const G = globalThis as unknown as Record<string, unknown>; if (G.__flood) return; G.__flood = true;
  const self = { postMessage: (m: unknown) => inbox?.(m), onmessage: null as null | ((e: { data: unknown }) => void) }; G.self = self; await import('../../../voxel/sim.worker'); handlers.sim = self.onmessage as (e: { data: unknown }) => void;
  G.navigator ??= { hardwareConcurrency: 4 };
  G.Worker = class {
    onmessage: ((e: { data: unknown }) => void) | null = null; private kind: string;
    constructor(url: URL) { this.kind = /sim/.test(String(url)) ? 'sim' : /light/.test(String(url)) ? 'light' : 'mesh'; }
    postMessage(j: unknown): void {
      const post = (m: unknown): void => { this.onmessage?.({ data: m }); };
      if (this.kind === 'sim') { inbox = post; const k = (j as SimJob).kind; if (k === 'generate' || k === 'load') queueMicrotask(() => { inbox = post; handlers.sim({ data: j }); }); else handlers.sim({ data: j }); return; }
      const none = new Uint32Array(0), m = j as MeshJob | LightJob;
      if (m.kind === 'init') queueMicrotask(() => post({ kind: 'init', light: new Uint8Array(m.dims.w * m.dims.h * m.dims.d * 4), sun: new Uint8Array(m.dims.w * m.dims.d), ms: 0 }));
      else if (m.kind === 'update') queueMicrotask(() => post({ kind: 'update', bricks: new Int32Array(0), data: new Uint8Array(0), sun: null, more: false, ms: 0 }));
      else if (m.kind === 'solid') queueMicrotask(() => post({ kind: 'solid', id: m.id, opaque: none, cutout: none, translucent: none, ms: 0 }));
      else if (m.kind === 'lava') queueMicrotask(() => post({ kind: 'lava', id: m.id, at: [], data: [], ms: 0 }));
      else if (m.kind === 'paint') queueMicrotask(() => post({ kind: 'paint', id: m.id, from: m.from, albedo: new Uint8Array(m.size * m.size * 4 * (m.to - m.from)), normal: new Uint8Array(m.size * m.size * 4 * (m.to - m.from)), ms: 0 }));
      else if (m.kind === 'noise') queueMicrotask(() => post({ kind: 'noise', id: m.id, data: new Uint8Array(m.size * m.size * 4), ms: 0 }));
    }
    terminate(): void { this.onmessage = null; }
  };
}
export type Reply = SimReply;
export interface Outcome { won: boolean; coins: number; stars?: number; rows?: { label: string; value: string }[]; subtitle?: string }

export function fakeCtx(done: (r: Outcome) => void): Ctx {
  const save = { data: { equipped: { skin: 'hero_knight', weapon: 'iron', board: '', hat: null, garland: null, trail: null, aura: null }, name: 'Test', stars: {}, records: {}, flags: {}, settings: { lang: 'ru' }, setups: {} } };
  const any = nothing<Ctx>(), player = { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, device: 'keys', held: () => false, pressed: () => false, peek: () => false };
  const engine = new Proxy({}, { get: (_t, k) => (k === 'renderer' ? { initTexture() {}, capabilities: { getMaxAnisotropy: () => 1 }, getContext: () => ({}) } : k === 'shakeAmount' ? 0 : k === 'quality' ? QUALITY : (nothing<Record<string | symbol, unknown>>())[k as string]) });
  return new Proxy({}, { get: (_t, k) => (k === 'save' ? save : k === 'finish' ? done : k === 'quality' ? QUALITY : k === 'engine' ? engine : k === 'input' ? { player: () => player, count: 1, enabled: true } : k === 'scene' ? { add() {}, remove() {} } : (any as unknown as Record<string | symbol, unknown>)[k as string]) }) as Ctx;
}
const QUALITY = { tier: 'low', shadows: false, shadowMapSize: 512, bloom: false, particles: 0, detail: 0, maxPixelRatio: 1, msaa: 0 };
export interface Run { mode: import('../../../core/types').GameMode & { g: import('../game').Game; pilot: ((g: import('../game').Game, dt: number) => void) | null }; result: () => Outcome | null; step(seconds: number): Promise<void>; end(): void }
export async function play(setup: ModeSetup): Promise<Run> {
  await installWorkers(); let r: Outcome | null = null; const { create } = await import('../index'), mode = create() as Run['mode']; await mode.init(fakeCtx((x) => { r = x; }), setup, () => {}); mode.start(); let n = 0;
  return { mode, result: () => r, end: () => mode.dispose(), step: async (seconds) => { for (let k = 0; k < seconds * 60 && !r; k++) { mode.fixedUpdate(1 / 60); if (++n % 2 === 0) { mode.update(1 / 30, 1); await Promise.resolve(); } } } };
}
