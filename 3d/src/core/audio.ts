// All sound. One small bank with every effect (public/audio/sfx.ogg) and lazily fetched music loops, Web Audio only.
//   audio.sfx('coin');  audio.sfx('explosion', { at: pos });  audio.music('tower');  const wind = audio.loop('wind_loop');
// Nothing here ever throws: without Web Audio, before the first click or with a file missing the game is just quiet.
import type * as THREE from 'three';

/** volume 0..1, priority (higher survives when all voices are busy), pitch jitter, how many may sound at once, reach in units, bus. */
interface Def { v: number; p: number; j?: number; n?: number; far?: number; ui?: true }
const def = (v: number, p: number, o: Omit<Def, 'v' | 'p'> = {}): Def => ({ v, p, ...o });
const SFX = {
  step_stone: def(0.32, 1, { j: 0.08, n: 5, far: 22 }), step_grass: def(0.3, 1, { j: 0.08, n: 5, far: 22 }), step_wood: def(0.34, 1, { j: 0.08, n: 5, far: 22 }), step_snow: def(0.32, 1, { j: 0.08, n: 5, far: 22 }),
  jump: def(0.4, 4, { j: 0.05, n: 4, far: 30 }), double_jump: def(0.45, 4, { j: 0.04, n: 4, far: 30 }), land: def(0.45, 3, { j: 0.07, n: 4, far: 30 }), dash: def(0.5, 4, { j: 0.05, n: 4, far: 30 }), grab_ledge: def(0.45, 3, { j: 0.05, n: 3, far: 26 }),
  coin: def(0.42, 5, { j: 0.02, n: 6, far: 30 }), crystal: def(0.5, 6, { j: 0.02, n: 4 }), gem_big: def(0.6, 8), checkpoint: def(0.6, 8), pad: def(0.55, 5, { j: 0.04, n: 3, far: 36 }),
  crumble: def(0.5, 4, { j: 0.08, n: 4, far: 40 }), break_block: def(0.5, 4, { j: 0.08, n: 5, far: 36 }), place_block: def(0.42, 4, { j: 0.06, n: 4, far: 30 }), dig: def(0.42, 4, { j: 0.08, n: 4, far: 30 }),
  swing_light: def(0.36, 3, { j: 0.08, n: 5, far: 30 }), swing_heavy: def(0.46, 4, { j: 0.06, n: 4, far: 34 }), hit: def(0.55, 6, { j: 0.07, n: 6, far: 40 }), hit_heavy: def(0.7, 7, { j: 0.06, n: 4, far: 50 }), block: def(0.55, 6, { j: 0.06, n: 4, far: 40 }), hurt: def(0.5, 6, { j: 0.06, n: 4, far: 36 }), ko: def(0.75, 9, { n: 3, far: 60 }),
  splash_lava: def(0.75, 8, { j: 0.05, n: 4, far: 60 }), lava_bubble: def(0.35, 1, { j: 0.15, n: 4, far: 30 }), lava_loop: def(0.4, 9), rumble_loop: def(0.5, 9, { far: 80 }), wind_loop: def(0.35, 9), fire_loop: def(0.4, 8, { far: 26 }),
  explosion: def(0.85, 8, { j: 0.06, n: 4, far: 90 }), whoosh: def(0.42, 3, { j: 0.08, n: 4, far: 36 }),
  board_loop: def(0.35, 9, { far: 34 }), board_boost: def(0.6, 7, { j: 0.04, n: 3, far: 44 }), board_land: def(0.5, 5, { j: 0.06, n: 4, far: 36 }), item_pickup: def(0.5, 6, { n: 4, far: 36 }), item_use: def(0.5, 6, { j: 0.03, n: 4, far: 40 }), shield: def(0.5, 6, { n: 3, far: 40 }), freeze: def(0.55, 7, { n: 3, far: 50 }),
  countdown: def(0.6, 10, { ui: true }), go: def(0.7, 10, { ui: true }), win: def(0.7, 10, { ui: true }), lose: def(0.6, 10, { ui: true }),
  ui_move: def(0.22, 5, { j: 0.03, n: 3, ui: true }), ui_click: def(0.4, 7, { n: 3, ui: true }), ui_back: def(0.36, 7, { n: 2, ui: true }), ui_buy: def(0.6, 8, { ui: true }), ui_denied: def(0.42, 7, { n: 2, ui: true }),
  chest: def(0.6, 8, { far: 40 }), portal: def(0.6, 8, { far: 50 }),
  dragon_roar: def(0.95, 10, { j: 0.04, n: 2, far: 160 }), dragon_wing: def(0.6, 5, { j: 0.06, n: 3, far: 90 }), dragon_fire: def(0.75, 8, { j: 0.04, n: 3, far: 100 }), giant_roar: def(1, 10, { j: 0.03, n: 2, far: 220 }), giant_slam: def(0.95, 9, { j: 0.05, n: 3, far: 160 }),
  crowd_cheer: def(0.5, 7, { n: 2, far: 120 }), bell: def(0.5, 7, { j: 0.01, n: 3, far: 90 }), npc_voice: def(0.4, 5, { j: 0.12, n: 2, far: 24 }), giggle: def(0.45, 5, { j: 0.05, n: 2, far: 30 }),
} satisfies Record<string, Def>;
export type SfxName = keyof typeof SFX;
export const SFX_NAMES = Object.keys(SFX) as SfxName[];

export type MusicName = 'hub' | 'tower' | 'race' | 'battle' | 'boss' | 'flood' | 'victory' | 'defeat';
export const MUSIC_NAMES: readonly MusicName[] = ['hub', 'tower', 'race', 'battle', 'boss', 'flood', 'victory', 'defeat'];

export interface SfxOptions { volume?: number; pitch?: number; at?: THREE.Vector3; jitter?: number }
export interface LoopHandle { volume(v: number): void; pitch(p: number): void; move(p: THREE.Vector3): void; stop(fade?: number): void }

/** Written by tools/build-audio.mjs. Times are seconds inside the bank or the music file. */
interface Sheet {
  sfx: Record<string, { at: [number, number][]; loop?: true }>;
  music: Record<string, { files: string[]; loop: [number, number] | null }>;
}
interface Voice { src: AudioBufferSourceNode; gain: GainNode; name: SfxName; score: number; ends: number }
interface Loop { name: SfxName; vol: number; pitch: number; pos: { x: number; y: number; z: number } | null; src: AudioBufferSourceNode | null; gain: GainNode | null; pan: StereoPannerNode | null; dead: boolean }
interface Track { name: MusicName; srcs: AudioBufferSourceNode[]; layers: GainNode[]; out: GainNode }

const BASE = `${import.meta.env.BASE_URL}audio/`;
const MAX_VOICES = 24;
const NEAR = 7;
/** Longest wait (s) for a sound that was asked for while the bank was still decoding. */
const LATE = 0.35;

export class AudioBus {
  private ctx: AudioContext | null = null;
  private sheet: Sheet | null = null;
  private bank: AudioBuffer | null = null;
  private bankJob: Promise<void> | null = null;
  private master!: GainNode; private sfxBus!: GainNode; private loopBus!: GainNode; private uiBus!: GainNode;
  private musicBus!: GainNode; private duckGain!: GainNode; private filter!: BiquadFilterNode;
  private readonly voices: Voice[] = [];
  private readonly loops: Loop[] = [];
  private readonly lastVariant = new Map<SfxName, number>();
  private readonly lastTime = new Map<SfxName, number>();
  private readonly tracks = new Map<MusicName, Promise<AudioBuffer[] | null>>();
  private pending: { name: SfxName; o?: SfxOptions; t: number }[] = [];
  private playing: Track | null = null;
  private wanted: MusicName | null = null;
  private vol = { music: 0.7, sfx: 1 };
  private paused = false;
  private tension = 0;
  private loopClock = 0;
  // Listener: position and right-hand direction on the ground plane.
  private lx = 0; private ly = 0; private lz = 0; private rx = 1; private rz = 0;
  private outGain = 0; private outPan = 0;

  constructor() {
    if (typeof document === 'undefined') return;
    // A hidden tab is silent; coming back resumes exactly where it was.
    document.addEventListener('visibilitychange', () => { const c = this.ctx; if (c) void (document.hidden ? c.suspend() : c.resume()).catch(() => {}); });
  }

  /** Fetch and decode all effects ahead of the first click, so that click already has its sound. Safe to call any time. */
  preload(): Promise<void> {
    return (this.bankJob ??= (async () => {
      const [sheet, data] = await Promise.all([
        fetch(`${BASE}audio.json`).then((r) => r.json() as Promise<Sheet>), fetch(`${BASE}sfx.ogg`).then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }),
      ]);
      this.sheet = sheet;
      this.bank = await decode(data);
      const now = performance.now() / 1000;
      for (const q of this.pending.splice(0)) if (now - q.t < LATE) this.sfx(q.name, q.o);
      for (const l of this.loops) this.startLoop(l);
      if (this.wanted) this.startMusic(this.wanted, 1);
    })().catch((e: unknown) => { console.warn('[audio] no sound effects:', e); this.bankJob = null; }));
  }

  /** Call from every first click, key or touch; cheap and safe to repeat (iOS needs it again after an interruption). */
  unlock(): void {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.build(new AC({ latencyHint: 'interactive' }));
        void this.preload();
        for (const l of this.loops) this.startLoop(l);
        if (this.wanted) this.startMusic(this.wanted, 1);
      }
      if (this.ctx && this.ctx.state !== 'running' && !document.hidden) void this.ctx.resume().catch(() => {});
    } catch (e) { console.warn('[audio] unlock:', e); }
  }
  get unlocked(): boolean { return this.ctx?.state === 'running'; }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const g = (to: AudioNode, v = 1) => { const n = ctx.createGain(); n.gain.value = v; n.connect(to); return n; };
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18;
    comp.connect(ctx.destination);
    this.master = g(comp, 0.75);
    this.sfxBus = g(this.master, this.vol.sfx); this.uiBus = g(this.master, this.vol.sfx); this.loopBus = g(this.sfxBus);
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 20000; this.filter.Q.value = 0.3; this.filter.connect(this.master);
    this.duckGain = g(this.filter); this.musicBus = g(this.duckGain, this.vol.music);
    this.setPaused(this.paused);
  }

  // ---------------------------------------------------------------- effects
  /** Distance and side of a point, left in outGain/outPan (no allocation: this runs for every positioned sound). */
  private place(x: number, y: number, z: number, far: number): void {
    const dx = x - this.lx, dy = y - this.ly, dz = z - this.lz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const near = Math.min(NEAR, far * 0.3), over = Math.max(0, d - near);
    const edge = Math.max(0, 1 - d / far);
    this.outGain = (1 / (1 + over / (near * 1.6))) * Math.min(1, edge * 3);
    this.outPan = d < 0.01 ? 0 : ((dx * this.rx + dz * this.rz) / d) * 0.75 * Math.min(1, d / 5);
  }

  sfx(name: SfxName, o?: SfxOptions): void {
    try {
      const ctx = this.ctx, d: Def | undefined = SFX[name];
      if (!d) { console.warn(`[audio] no sound "${name}"`); return; }
      if (!ctx || ctx.state !== 'running') return;
      if (!this.bank || !this.sheet) { if (this.pending.length < 4) this.pending.push({ name, o, t: performance.now() / 1000 }); return; }
      const entry = this.sheet.sfx[name]; if (!entry) return;
      const now = ctx.currentTime;
      if (now - (this.lastTime.get(name) ?? -1) < 0.025) return; // the same sound twice in one frame only gets louder
      let gain = d.v * (o?.volume ?? 1), pan = 0;
      if (o?.at) { this.place(o.at.x, o.at.y, o.at.z, d.far ?? 60); gain *= this.outGain; pan = this.outPan; }
      if (gain < 0.004) return;
      if (!this.makeRoom(name, d, gain, now)) return;
      this.lastTime.set(name, now);

      // Never the same variant twice in a row.
      const n = entry.at.length, last = this.lastVariant.get(name) ?? -1;
      let i = n > 1 ? Math.floor(Math.random() * (last < 0 ? n : n - 1)) : 0; if (n > 1 && last >= 0 && i >= last) i++;
      this.lastVariant.set(name, i);
      const [start, dur] = entry.at[i], jitter = o?.jitter ?? d.j ?? 0, rate = clampRate((o?.pitch ?? 1) * (1 + (Math.random() * 2 - 1) * jitter));

      const src = ctx.createBufferSource(), amp = ctx.createGain();
      src.buffer = this.bank; src.playbackRate.value = rate; amp.gain.value = gain; src.connect(amp);
      const bus = d.ui ? this.uiBus : this.sfxBus;
      if (pan !== 0) { const p = ctx.createStereoPanner(); p.pan.value = pan; amp.connect(p); p.connect(bus); } else amp.connect(bus);
      src.start(0, start, dur);
      const voice: Voice = { src, gain: amp, name, score: d.p + gain, ends: now + dur / rate };
      this.voices.push(voice);
      src.onended = () => { const k = this.voices.indexOf(voice); if (k >= 0) this.voices.splice(k, 1); };
    } catch (e) { console.warn('[audio] sfx:', e); }
  }

  /** True when a new voice may start; steals the least important one when full. */
  private makeRoom(name: SfxName, d: Def, gain: number, now: number): boolean {
    let same = 0, oldest: Voice | null = null, weakest: Voice | null = null;
    for (const v of this.voices) {
      if (v.name === name) { same++; if (!oldest || v.ends < oldest.ends) oldest = v; }
      if (!weakest || v.score < weakest.score) weakest = v;
    }
    let out: Voice | null = null;
    if (same >= (d.n ?? 2)) out = oldest; else if (this.voices.length >= MAX_VOICES) { if (!weakest || weakest.score > d.p + gain) return false; out = weakest; }
    if (out) {
      out.gain.gain.setTargetAtTime(0, now, 0.012); try { out.src.stop(now + 0.06); } catch { /* already over */ }
      this.voices.splice(this.voices.indexOf(out), 1);
    }
    return true;
  }

  /** An endless sound. Starts by itself once audio is unlocked. Always stop() it in dispose(). */
  loop(name: SfxName, o?: { volume?: number; at?: THREE.Vector3 }): LoopHandle {
    const l: Loop = { name, vol: o?.volume ?? 1, pitch: 1, pos: o?.at ? { x: o.at.x, y: o.at.y, z: o.at.z } : null, src: null, gain: null, pan: null, dead: false };
    this.loops.push(l); this.startLoop(l);
    return {
      volume: (v) => { l.vol = Math.max(0, v); this.mixLoop(l, 0.08); },
      pitch: (p) => { l.pitch = clampRate(p); if (l.src && this.ctx) l.src.playbackRate.setTargetAtTime(l.pitch, this.ctx.currentTime, 0.06); },
      move: (p) => { if (l.pos) { l.pos.x = p.x; l.pos.y = p.y; l.pos.z = p.z; } else { l.pos = { x: p.x, y: p.y, z: p.z }; if (l.src) { this.killLoop(l, 0.05); this.startLoop(l); } } },
      stop: (fade = 0.3) => { if (l.dead) return; l.dead = true; const i = this.loops.indexOf(l); if (i >= 0) this.loops.splice(i, 1); this.killLoop(l, fade); },
    };
  }
  private startLoop(l: Loop): void {
    try {
      const ctx = this.ctx, at = this.sheet?.sfx[l.name]?.at[0];
      if (!ctx || !this.bank || !at || l.src || l.dead) return;
      const src = ctx.createBufferSource(), gain = ctx.createGain(); gain.gain.value = 0;
      src.buffer = this.bank; src.loop = true; src.loopStart = at[0]; src.loopEnd = at[0] + at[1]; src.playbackRate.value = l.pitch; src.connect(gain);
      if (l.pos) { l.pan = ctx.createStereoPanner(); gain.connect(l.pan); l.pan.connect(this.loopBus); } else gain.connect(this.loopBus);
      src.start(0, at[0] + Math.random() * at[1] * 0.9);
      l.src = src; l.gain = gain; this.mixLoop(l, 0.12);
    } catch (e) { console.warn('[audio] loop:', e); }
  }
  private mixLoop(l: Loop, tau: number): void {
    if (!l.gain || !this.ctx) return;
    const d: Def = SFX[l.name]; let g = d.v * l.vol;
    if (l.pos && l.pan) { this.place(l.pos.x, l.pos.y, l.pos.z, d.far ?? 60); g *= this.outGain; l.pan.pan.setTargetAtTime(this.outPan, this.ctx.currentTime, tau); }
    l.gain.gain.setTargetAtTime(g, this.ctx.currentTime, tau);
  }
  private killLoop(l: Loop, fade: number): void {
    if (!l.src || !l.gain || !this.ctx) return;
    const now = this.ctx.currentTime;
    l.gain.gain.cancelScheduledValues(now); l.gain.gain.setTargetAtTime(0, now, Math.max(0.01, fade / 4));
    try { l.src.stop(now + fade + 0.1); } catch { /* not started */ }
    l.src = null; l.gain = null; l.pan = null;
  }

  // ---------------------------------------------------------------- music
  /** Crossfade to another piece (null = silence). 'victory' and 'defeat' play once. Fetched the first time it is needed. */
  music(name: MusicName | null, fade = 1.5): void {
    if (this.wanted === name) return;
    this.wanted = name;
    if (name) { if (this.ctx) this.startMusic(name, fade); } else this.fadeOut(fade);
  }
  /** Fetch a piece early, e.g. 'victory' at the start of a round. */
  preloadMusic(name: MusicName): void { if (this.ctx) void this.track(name); }
  /** 0 calm … 1 tense. Brings in the second layer of pieces that have one ('flood'). */
  intensity(v: number): void {
    v = Math.min(1, Math.max(0, v)); if (Math.abs(v - this.tension) < 0.01) return;
    this.tension = v;
    if (this.playing) this.mixLayers(this.playing, 0.8);
  }
  private mixLayers(t: Track, tau: number): void {
    if (t.layers.length < 2 || !this.ctx) return;
    const a = (this.tension * Math.PI) / 2, now = this.ctx.currentTime;
    t.layers[0].gain.setTargetAtTime(Math.cos(a), now, tau); t.layers[1].gain.setTargetAtTime(Math.sin(a), now, tau);
  }

  private track(name: MusicName): Promise<AudioBuffer[] | null> {
    let job = this.tracks.get(name);
    if (job) { this.tracks.delete(name); this.tracks.set(name, job); return job; } // most recently used last
    job = this.preload().then(async () => {
      const m = this.sheet?.music[name]; if (!m) return null;
      return Promise.all(m.files.map(async (f) => { const r = await fetch(`${BASE}${f}`); if (!r.ok) throw new Error(`${f} ${r.status}`); return decode(await r.arrayBuffer()); }));
    }).catch((e: unknown) => { console.warn(`[audio] no music "${name}":`, e); this.tracks.delete(name); return null; });
    this.tracks.set(name, job);
    // Decoded music is big (about 20 MB a minute): keep the last three, the browser cache has the rest.
    if (this.tracks.size > 3) for (const k of this.tracks.keys()) if (k !== name && k !== this.playing?.name) { this.tracks.delete(k); break; }
    return job;
  }

  private startMusic(name: MusicName, fade: number): void {
    void this.track(name).then((bufs) => {
      const ctx = this.ctx, m = this.sheet?.music[name];
      if (!bufs || !ctx || !m || this.wanted !== name || this.playing?.name === name) return;
      this.fadeOut(m.loop ? fade : Math.min(fade, 0.4));
      const out = ctx.createGain(), now = ctx.currentTime, t: Track = { name, srcs: [], layers: [], out }; out.connect(this.musicBus);
      const rise = m.loop ? fade : 0.02; out.gain.setValueAtTime(0, now); out.gain.setTargetAtTime(1, now, Math.max(0.005, rise / 3));
      bufs.forEach((b, i) => {
        const src = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = i ? 0 : 1;
        src.buffer = b; if (m.loop) { src.loop = true; src.loopStart = m.loop[0]; src.loopEnd = m.loop[1]; }
        src.connect(g); g.connect(out); src.start(now + 0.05, m.loop && m.loop[0] < 0.5 ? m.loop[0] : 0); t.srcs.push(src); t.layers.push(g);
      });
      this.playing = t; this.mixLayers(t, 0.01);
      if (!m.loop) t.srcs[0].onended = () => { if (this.playing === t) { this.playing = null; if (this.wanted === name) this.wanted = null; } };
    }).catch(() => {});
  }
  private fadeOut(fade: number): void {
    const t = this.playing, ctx = this.ctx; this.playing = null;
    if (!t || !ctx) return;
    const now = ctx.currentTime; t.out.gain.cancelScheduledValues(now); t.out.gain.setTargetAtTime(0, now, Math.max(0.01, fade / 4));
    for (const s of t.srcs) try { s.stop(now + fade + 0.1); } catch { /* over */ }
  }

  // ---------------------------------------------------------------- mix
  /** Once per frame with the camera (or the player) position and where it looks. */
  listener(pos: THREE.Vector3, forward: THREE.Vector3): void {
    this.lx = pos.x; this.ly = pos.y; this.lz = pos.z;
    const l = Math.hypot(forward.x, forward.z); if (l > 1e-4) { this.rx = -forward.z / l; this.rz = forward.x / l; }
    if (!this.ctx || !this.loops.length) return;
    const now = this.ctx.currentTime; if (now - this.loopClock < 0.05) return;
    this.loopClock = now;
    for (const o of this.loops) if (o.pos) this.mixLoop(o, 0.05);
  }
  /** 0..1 each, from the settings. */
  setVolumes(v: { music: number; sfx: number }): void {
    this.vol.music = v.music; this.vol.sfx = v.sfx;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(v.music, now, 0.03); this.sfxBus.gain.setTargetAtTime(v.sfx, now, 0.03); this.uiBus.gain.setTargetAtTime(v.sfx, now, 0.03);
  }
  /** Push the music down by `amount` (0..1) for `seconds`, then let it come back. For roars, KOs and speech. */
  duck(amount: number, seconds: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime, g = this.duckGain.gain;
    g.cancelScheduledValues(now); g.setTargetAtTime(1 - Math.min(1, Math.max(0, amount)), now, 0.04); g.setTargetAtTime(1, now + seconds, 0.35);
  }
  /** Pause menu: the music goes behind a door, endless sounds stop, menu sounds stay. */
  setPaused(on: boolean): void {
    this.paused = on; if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(on ? 520 : 20000, now, on ? 0.08 : 0.15); this.loopBus.gain.setTargetAtTime(on ? 0 : 1, now, 0.06);
  }
  /** For checks: what is sounding now. */
  debug(): Record<string, unknown> {
    return { state: this.ctx?.state ?? 'locked', bank: this.bank?.duration ?? 0, voices: this.voices.map((v) => v.name), loops: this.loops.map((l) => l.name), music: this.playing?.name ?? null, wanted: this.wanted, tracks: [...this.tracks.keys()] };
  }
  /** Test hook: the bus everything ends in. */
  tap(): { ctx: AudioContext; node: AudioNode } | null { return this.ctx ? { ctx: this.ctx, node: this.master } : null; }
}

const clampRate = (r: number) => (r > 4 ? 4 : r > 0.25 ? r : 0.25);
let decoder: OfflineAudioContext | null = null;
/** An offline context may decode before the first click, when a real one would complain. */
function decode(data: ArrayBuffer): Promise<AudioBuffer> { return (decoder ??= new OfflineAudioContext(2, 1, 48000)).decodeAudioData(data); }
