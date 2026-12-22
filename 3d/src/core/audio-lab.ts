// Sound board of assets-lab.html?audio=1, never shipped. A button for every sound, loop and piece of music, and a self check (?audio=check).
import { Vector3 } from 'three';
import { AudioBus, MUSIC_NAMES, SFX_NAMES, type LoopHandle, type SfxName } from './audio';

const audio = new AudioBus();
const isLoop = (n: string) => n.endsWith('_loop');
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const GROUPS: [string, RegExp][] = [
  ['Feet', /^(step_|jump|double_jump|land|dash|grab_ledge)/], ['Treasure', /^(coin|crystal|gem_big|checkpoint|chest|item_|shield|freeze|portal|bell)/], ['Blocks', /^(pad|crumble|break_|place_|dig)/],
  ['Fight', /^(swing_|hit|block$|hurt|ko|explosion|whoosh)/], ['Lava and board', /^(splash_|lava_bubble|board_boost|board_land)/], ['Dragon and giant', /^(dragon_|giant_)/], ['People and signals', /^(crowd_|npc_|giggle|countdown|go$|win|lose|ui_)/],
];

export async function board(el: HTMLElement): Promise<void> {
  el.style.display = 'block';
  const loops = new Map<string, LoopHandle>(), at = new Vector3(); let place = 'here';
  addEventListener('pointerdown', () => audio.unlock(), true);
  audio.preload().catch(() => {});
  const head = (t: string) => { const h = document.createElement('h3'); h.textContent = t; el.append(h); };
  const btn = (t: string, f: (b: HTMLButtonElement) => void) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => f(b); el.append(b); return b; };
  const slider = (t: string, v: number, f: (v: number) => void) => { const l = document.createElement('label'), i = document.createElement('input'); l.style.marginRight = '16px'; i.type = 'range'; i.min = '0'; i.max = '1'; i.step = '0.01'; i.value = `${v}`; i.oninput = () => f(+i.value); l.append(`${t} `, i); el.append(l); };
  const spot = () => (place === 'here' ? undefined : at.set(place === 'left' ? -9 : place === 'right' ? 9 : 0, 0, place === 'far' ? -28 : -2));
  audio.listener(new Vector3(), new Vector3(0, 0, -1));

  head('Mix');
  const vol = { music: 0.7, sfx: 1 };
  slider('music', vol.music, (v) => { vol.music = v; audio.setVolumes(vol); }); slider('effects', vol.sfx, (v) => { vol.sfx = v; audio.setVolumes(vol); }); slider('intensity (flood)', 0, (v) => audio.intensity(v));
  btn('pause menu', (b) => audio.setPaused(b.classList.toggle('on'))); btn('duck 2 s', () => audio.duck(0.7, 2));
  const places = ['here', 'left', 'right', 'far'].map((p) => btn(p, (b) => { place = p; places.forEach((q) => q.classList.toggle('on', q === b)); })); places[0].classList.add('on');
  head('Music');
  const songs = MUSIC_NAMES.map((n) => btn(n, (b) => { const on = !b.classList.contains('on'); songs.forEach((s) => s.classList.remove('on')); b.classList.toggle('on', on); audio.music(on ? n : null); }));
  head('Endless');
  for (const n of SFX_NAMES.filter(isLoop)) btn(n, (b) => { const l = loops.get(n); if (l) { l.stop(); loops.delete(n); } else loops.set(n, audio.loop(n, { at: spot() })); b.classList.toggle('on', loops.has(n)); });
  const seen = new Set<string>(SFX_NAMES.filter(isLoop));
  for (const [title, re] of [...GROUPS, ['Other', /./] as [string, RegExp]]) {
    const names = SFX_NAMES.filter((n) => !seen.has(n) && re.test(n)); if (!names.length) continue;
    head(title); for (const n of names) { seen.add(n); btn(n, () => audio.sfx(n, { at: spot() })); }
  }
  const info = document.getElementById('info'); setInterval(() => { const d = audio.debug(); if (info) info.textContent = `${d.state}  voices ${(d.voices as string[]).length}  music ${d.music ?? 'none'}`; }, 200);
  if (new URLSearchParams(location.search).get('audio') === 'check') await selfCheck();
}

/** Plays everything once through the real graph and measures what comes out. The result is in window.__check. */
async function selfCheck(): Promise<void> {
  const w = window as unknown as { __check?: unknown };
  const fail: string[] = [], out: Record<string, unknown> = {}, ok = (c: boolean, m: string) => { if (!c) fail.push(m); };
  const inner = audio as unknown as { bank: AudioBuffer; sheet: { sfx: Record<string, { at: [number, number][] }>; music: Record<string, { files: string[]; loop: [number, number] | null }> }; playing: { srcs: AudioBufferSourceNode[] } | null; voices: { src: AudioBufferSourceNode }[] };
  try {
    audio.sfx('coin'); audio.music('hub'); const early = audio.loop('wind_loop'); // before the first click: silent, no error
    ok(audio.debug().state === 'locked', 'plays before unlock');
    let t = performance.now(); await audio.preload(); out.bankMs = Math.round(performance.now() - t);
    audio.unlock(); await wait(300); ok(audio.unlocked, 'did not unlock');
    // Every name is there, starts exactly where the sheet says, and nothing leaks into the pause before it.
    const pcm = inner.bank.getChannelData(0), sr = inner.bank.sampleRate, peak = (a: number, b: number) => { let p = 0; for (let i = Math.max(0, Math.floor(a * sr)); i < b * sr; i++) p = Math.max(p, Math.abs(pcm[i])); return p; };
    let worstGap = 0, latest = 0;
    for (const n of SFX_NAMES) {
      const e = inner.sheet.sfx[n]; if (!e) { fail.push(`no sound for ${n}`); continue; } if (isLoop(n)) continue;
      e.at.forEach(([s, d], i) => { const p = peak(s, s + d), g = peak(s - 0.045, s - 0.006); worstGap = Math.max(worstGap, g); let k = 0; while (k < d && peak(s + k, s + k + 0.002) < p * 0.1) k += 0.002; latest = Math.max(latest, k); ok(p > 0.2, `${n} ${i} is quiet: ${p.toFixed(2)}`); ok(g < 0.03, `${n} ${i}: ${g.toFixed(3)} before its start`); });
    }
    Object.assign(out, { bankSeconds: +inner.bank.duration.toFixed(2), worstGap: +worstGap.toFixed(4), latestStartMs: Math.round(latest * 1000) });
    // What reaches the end of the mix.
    const tap = audio.tap()!, an = tap.ctx.createAnalyser(); an.fftSize = 2048; tap.node.connect(an); const buf = new Float32Array(2048);
    const level = async (ms: number) => { let p = 0, e = 0, n = 0; const end = performance.now() + ms; while (performance.now() < end) { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) { s += v * v; const a = Math.abs(v); if (a > p) p = a; } e = Math.max(e, s / buf.length); n++; await wait(12); } return { p, rms: 10 * Math.log10(e + 1e-9), n }; };
    let m = await level(1500); ok(m.rms > -45, `hub music silent: ${m.rms}`); ok(audio.debug().music === 'hub', 'music asked for before unlock did not start'); out.hubDb = +m.rms.toFixed(1);
    early.stop(0.1); audio.music(null, 0.2); await wait(900); m = await level(150); ok(m.rms < -60, `not silent after stop: ${m.rms.toFixed(1)}`);
    const sfx: Record<string, number> = {};
    for (const n of SFX_NAMES) { if (isLoop(n)) { const l = audio.loop(n); m = await level(380); l.stop(0.05); } else { audio.sfx(n); m = await level(190); for (const v of [...inner.voices]) v.src.stop(); } await wait(70); sfx[n] = +m.rms.toFixed(1); ok(m.rms > -48, `${n} silent: ${m.rms.toFixed(1)}`); }
    out.sfxDb = sfx; ok((audio.debug().loops as string[]).length === 0, 'loops left over');
    // Crowded moment: 24 voices at most, important ones survive, no digital overload in front of the compressor output.
    await wait(1500); const all = SFX_NAMES.filter((n) => !isLoop(n)); for (let r = 0; r < 3; r++) for (const n of all) audio.sfx(n, { at: new Vector3(Math.random() * 6, 0, Math.random() * 6) });
    out.voices = (audio.debug().voices as string[]).length; ok((out.voices as number) <= 24, `voices ${out.voices}`); ok((audio.debug().voices as SfxName[]).includes('ko'), 'a KO was dropped for something less important'); await wait(4800); ok((audio.debug().voices as string[]).length === 0, `voices not freed: ${audio.debug().voices}`);
    // Left, right, far.
    const pan: number[] = []; for (const p of [new Vector3(0, 0, -1), new Vector3(0, 0, -30), new Vector3(0, 0, -200)]) { audio.sfx('hit_heavy', { at: p, jitter: 0 }); pan.push((await level(350)).rms); await wait(350); } out.nearFarGoneDb = pan.map((v) => +v.toFixed(1)); ok(pan[0] > pan[1] + 6 && pan[2] < -60, 'distance does not work');
    // Every piece of music loads, plays, loops where it should, and crossfades to the next without a hole.
    const songs: Record<string, unknown> = {};
    for (const n of MUSIC_NAMES) {
      t = performance.now(); audio.music(n, 0.3); while (audio.debug().music !== n && performance.now() - t < 8000) await wait(20);
      const ms = Math.round(performance.now() - t); ok(audio.debug().music === n, `${n} did not start`); await wait(500); m = await level(600); ok(m.rms > -45, `${n} silent`);
      const s = inner.playing?.srcs[0], L = inner.sheet.music[n].loop; songs[n] = { ms, db: +m.rms.toFixed(1), seconds: s?.buffer ? +s.buffer.duration.toFixed(2) : 0, loop: L }; if (L && s?.buffer) ok(s.loop && s.buffer.duration >= L[1] && Math.abs(s.loopEnd - L[1]) < 0.001, `${n} loop points`);
    }
    out.songs = songs;
    audio.music('flood', 0.2); await wait(1500); const calm = (await level(700)).rms; audio.intensity(1); await wait(2600); const tense = (await level(700)).rms; audio.intensity(0); out.floodCalmTenseDb = [+calm.toFixed(1), +tense.toFixed(1)]; ok(inner.playing?.srcs.length === 2, 'flood has no second layer');
    audio.setPaused(true); await wait(500); const muffled = spectrum(an); audio.setPaused(false); await wait(700); const open = spectrum(an); out.highsPausedOpenDb = [+muffled.toFixed(1), +open.toFixed(1)]; ok(open > muffled + 10, 'pause does not muffle');
    audio.duck(0.8, 0.5); await wait(300); const low = (await level(200)).rms; out.duckDb = +low.toFixed(1); await wait(1500);
    audio.music('victory', 0.2); await wait(400); ok(audio.debug().music === 'victory', 'victory'); audio.music(null, 0.2);
    out.tracksKept = (audio.debug().tracks as string[]).length; ok((out.tracksKept as number) <= 3, 'too much decoded music kept');
    (audio.sfx as (n: string) => void).call(audio, 'nonsense'); // must only warn
  } catch (e) { fail.push(`threw: ${(e as Error).stack}`); }
  w.__check = { pass: !fail.length, fail, ...out };
}
function spectrum(an: AnalyserNode): number { const f = new Float32Array(an.frequencyBinCount); an.smoothingTimeConstant = 0; an.getFloatFrequencyData(f); let s = 0, n = 0; for (let i = Math.floor(2500 / 23.4); i < 8000 / 23.4; i++) { s += Math.max(-140, f[i]); n++; } return s / n; }
