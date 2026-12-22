// Builds public/audio from downloaded CC0 recordings:  AUDIO_SRC=<folder> KAYKIT_SRC=<folder> node tools/build-audio.mjs [sfx|music] [--wav <dir>] [--only name,name]
//   sfx.ogg     every effect in one mono file (Ogg Opus), audio.json says where each one is
//   music/*.ogg one file per piece, loop points in audio.json
//   CREDITS.md  source, author and licence of everything that was really used
// AUDIO_SRC holds the downloads of tools/audio-sources.mjs: sfx/<id>.<ext> for single files, sfx/x/<id>/ for unpacked archives, mus/ for music.
// --wav writes each finished effect as its own wav for listening and measuring. Needs ffmpeg with libopus.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync, rmSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES } from './audio-sources.mjs';
import { SFX, MUSIC } from './audio-recipes.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), OUT = join(ROOT, 'public/audio');
const SRC = process.env.AUDIO_SRC, KAY = process.env.KAYKIT_SRC;
if (!SRC || !KAY) { console.error('Set AUDIO_SRC (downloads, see tools/audio-sources.mjs) and KAYKIT_SRC.'); process.exit(1); }
const args = process.argv.slice(2), flag = (n) => { const i = args.indexOf(n); return i < 0 ? null : args.splice(i, 2)[1]; };
const wavDir = flag('--wav'), only = flag('--only')?.split(','), part = args[0];
const SR = 48000;

// ------------------------------------------------------------------ files
const used = new Set(), found = new Map();
const EXT = ['.flac', '.wav', '.aif', '.ogg', '.mp3'];
function walk(dir) { return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name.startsWith('__') || e.name.startsWith('.') ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])); }
/** 'pack/name' or 'single' -> path. The best quality wins when a pack holds several formats. */
function locate(ref) {
  if (found.has(ref)) return found.get(ref);
  const [id, name] = ref.includes('/') ? [ref.slice(0, ref.indexOf('/')), ref.slice(ref.indexOf('/') + 1)] : [ref, ref];
  const s = SOURCES[id]; if (!s) throw new Error(`unknown source "${id}"`);
  const dir = s.kaykit ? join(KAY, s.kaykit) : s.music ? join(SRC, 'mus', ...(ref.includes('/') ? ['x', id] : [])) : ref.includes('/') ? join(SRC, 'sfx/x', id) : join(SRC, 'sfx');
  const all = (ref.includes('/') || s.kaykit ? walk(dir) : readdirSync(dir).map((f) => join(dir, f))).filter((f) => EXT.includes(extname(f)) && basename(f, extname(f)) === name);
  all.sort((a, b) => EXT.indexOf(extname(a)) - EXT.indexOf(extname(b)));
  if (!all[0]) throw new Error(`no file "${name}" in ${dir}`);
  found.set(ref, all[0]); used.add(id); return all[0];
}
const raw = new Map();
function decode(ref, ch = 1) {
  const key = `${ref}|${ch}`; let x = raw.get(key);
  if (!x) {
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', locate(ref), '-ac', `${ch}`, '-ar', `${SR}`, '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
    x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length & ~3))); raw.set(key, x);
  }
  return x;
}

// ------------------------------------------------------------------ small signal toolbox (all on mono Float32Array)
const db = (d) => 10 ** (d / 20), sec = (t) => Math.round(t * SR);
function biquad(x, [b0, b1, b2, a1, a2]) { const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o; } return y; }
function pass(kind, f, q = 0.707) { const w = (2 * Math.PI * Math.min(f, SR * 0.49)) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al, k = kind === 'lp' ? (1 - c) / 2 : (1 + c) / 2; return [k / a0, (kind === 'lp' ? 2 * k : -2 * k) / a0, k / a0, (-2 * c) / a0, (1 - al) / a0]; }
const lp = (x, f) => biquad(biquad(x, pass('lp', f, 0.54)), pass('lp', f, 1.31)), hp = (x, f) => biquad(biquad(x, pass('hp', f, 0.54)), pass('hp', f, 1.31));
function resample(x, rate) {
  if (Math.abs(rate - 1) < 1e-4) return x;
  if (rate > 1.02) x = lp(x, 21000 / rate);
  const n = Math.floor((x.length - 3) / rate), y = new Float32Array(Math.max(0, n));
  for (let i = 0; i < n; i++) { const p = i * rate, k = Math.floor(p), t = p - k, a = x[k - 1] ?? 0, b = x[k], c = x[k + 1] ?? 0, d = x[k + 2] ?? 0; y[i] = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }
  return y;
}
function peak(x) { let p = 0; for (const v of x) { const a = v < 0 ? -v : v; if (a > p) p = a; } return p; }
function fade(x, a, b) { const n = sec(a), m = sec(b), y = Float32Array.from(x); for (let i = 0; i < n && i < y.length; i++) y[i] *= Math.sin((i / n) * Math.PI / 2); for (let i = 0; i < m && i < y.length; i++) { const k = i / m; y[y.length - 1 - i] *= k * k * (3 - 2 * k); } return y; }
/** Freeverb-like room. t = decay in seconds. */
function room(x, t, damp = 0.35) {
  const n = x.length + sec(t), out = new Float32Array(n), inp = new Float32Array(n); inp.set(x);
  for (const d0 of [1214, 1293, 1390, 1476, 1548, 1623, 1695, 1760]) { const d = Math.round(d0 * (1 + Math.min(t, 3) * 0.25)), g = 10 ** ((-3 * d) / (SR * t)), buf = new Float32Array(d); let s = 0; for (let i = 0; i < n; i++) { const k = i % d, o = buf[k]; s = o * (1 - damp) + s * damp; buf[k] = inp[i] + s * g; out[i] += o * 0.125; } }
  let y = out; for (const d of [605, 480, 371, 245]) { const buf = new Float32Array(d), z = new Float32Array(n); for (let i = 0; i < n; i++) { const k = i % d, o = buf[k]; z[i] = o - y[i] * 0.5; buf[k] = y[i] + o * 0.5; } y = z; }
  return hp(y, 120);
}
/** K-weighting of the loudness standard: how loud it is for an ear, not for a meter. */
const K1 = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], K2 = [1, -2, 1, -1.99004745483398, 0.99007225036621];
const kw = (x) => biquad(biquad(x, K1), K2);
/** Loudest `win` seconds in LUFS-like dB. */
function loudest(x, win = 0.12) { const y = kw(x), w = Math.min(sec(win), y.length); let s = 0, m = 0; for (let i = 0; i < y.length; i++) { s += y[i] * y[i]; if (i >= w) s -= y[i - w] * y[i - w]; if (s > m) m = s; } return -0.691 + 10 * Math.log10(m / sec(win) + 1e-12); }
/** Integrated loudness with gating (stereo interleaved or mono). */
function integrated(chs) { const ys = chs.map(kw), w = sec(0.4), h = sec(0.1), l = []; for (let i = 0; i + w <= ys[0].length; i += h) { let s = 0; for (const y of ys) for (let k = i; k < i + w; k += 2) s += y[k] * y[k] * 2; l.push(s / w); } const mean = (a) => a.reduce((p, q) => p + q, 0) / Math.max(1, a.length), L = (p) => -0.691 + 10 * Math.log10(p + 1e-12); const g1 = l.filter((p) => L(p) > -70), r = L(mean(g1)) - 10; return L(mean(g1.filter((p) => L(p) > r))); }
/** Look-ahead limiter: no clipping, no crackle. Same gain on all channels. */
function limit(chs, ceil = 0.84) {
  const n = chs[0].length, a = sec(0.004), g = new Float32Array(n).fill(1); let any = false;
  for (let i = 0; i < n; i++) { let p = 0; for (const c of chs) p = Math.max(p, Math.abs(c[i])); if (p > ceil) { any = true; const q = ceil / p; for (let k = Math.max(0, i - a); k <= Math.min(n - 1, i + a); k++) if (g[k] > q) g[k] = q; } }
  if (!any) return chs;
  const rel = Math.exp(-1 / sec(0.06)); let e = 1; for (let i = 0; i < n; i++) { e = g[i] < e ? g[i] : 1 - (1 - e) * rel; if (e > g[i]) e = g[i]; g[i] = e; }
  // Averaging over the look-ahead turns the drop into a short ramp and still arrives in time.
  const s = new Float32Array(n), h = a >> 1; let sum = 0; for (let i = -h; i < n; i++) { sum += g[Math.min(n - 1, i + h)]; if (i > h) sum -= g[i - h - 1]; if (i >= 0) s[i] = Math.min(1, sum / Math.min(2 * h + 1, i + h + 1)); }
  return chs.map((c) => c.map((v, i) => Math.max(-ceil * 1.05, Math.min(ceil * 1.05, v * s[i]))));
}

/** One slice of a recording. from/len in seconds of the source, rate = speed and pitch together, g in dB, at = where it starts. */
export function clip(ref, o = {}) {
  let x = typeof ref === 'string' ? decode(ref) : ref;
  if (o.from != null || o.len != null) x = x.slice(sec(o.from ?? 0), o.len != null ? sec((o.from ?? 0) + o.len) : undefined);
  if (o.from == null && !o.keep) { const t = peak(x) * 0.03; let i = 0; while (i < x.length && Math.abs(x[i]) < t) i++; x = x.slice(Math.max(0, i - 48)); }
  const p = peak(x) || 1; x = x.map((v) => v / p);
  if (o.rev) x = x.reverse();
  x = resample(x, o.rate ?? 1);
  if (o.max) x = x.slice(0, sec(o.max));
  if (o.hp) x = hp(x, o.hp); if (o.lp) x = lp(x, o.lp);
  if (o.drive) { const q = peak(x) || 1; x = x.map((v) => Math.tanh((v / q) * o.drive)); }
  // Same peak is not same loudness: layers are balanced by ear-weighted level.
  const l = loudest(x); x = x.map((v) => v * db(-20 - l + (o.g ?? 0)));
  x = fade(x, o.in ?? 0.0015, Math.min(o.out ?? 0.03, x.length / SR));
  x.at0 = o.at ?? 0; return x;
}
/** Lay clips over each other. room: [seconds, dB]; max = total length; sweep = [Hz at start, Hz at end] of a low-pass. */
export function mix(clips, o = {}) {
  const n = Math.max(...clips.map((c) => sec(c.at0 ?? 0) + c.length)); let y = new Float32Array(n);
  for (const c of clips) { const k = sec(c.at0 ?? 0); for (let i = 0; i < c.length; i++) y[k + i] += c[i]; }
  if (o.room) { const w = room(y, o.room[0], o.room[2]), g = db(o.room[1]); for (let i = 0; i < y.length; i++) w[i] = w[i] * g * 2.5 + y[i]; y = w; }
  if (o.sweep) { const [a, b] = o.sweep; let s = 0, t = 0; y = y.map((v, i) => { const f = a * (b / a) ** (i / y.length), k = 1 - Math.exp((-2 * Math.PI * f) / SR); s += k * (v - s); t += k * (s - t); return t; }); }
  if (o.swell) { const p = o.swell * y.length; y = y.map((v, i) => v * (i < p ? Math.sin((i / p) * Math.PI / 2) ** 2 : Math.cos(((i - p) / (y.length - p)) * Math.PI / 2))); }
  if (o.max) y = y.slice(0, sec(o.max));
  y = fade(y, 0, Math.min(o.out ?? 0.04, y.length / SR)); y.at0 = o.at ?? 0; return y;
}
/** Endless texture of `len` seconds: grains of the recording laid round a circle, so there is no seam. */
export function texture(ref, len, o = {}) {
  let x = decode(ref); x = x.slice(sec(o.from ?? 0), o.to ? sec(o.to) : undefined); x = resample(x, o.rate ?? 1); if (o.hp) x = hp(x, o.hp); if (o.lp) x = lp(x, o.lp);
  const n = sec(len), y = new Float32Array(n), X = sec(o.fade ?? 0.6), whole = x.length >= n + X;
  if (whole) { const s = Math.floor((x.length - n - X) / 2); for (let i = 0; i < n + X; i++) { const w = i < X ? Math.sin((i / X) * Math.PI / 2) : i >= n ? Math.cos(((i - n) / X) * Math.PI / 2) : 1; y[i % n] += x[s + i] * w; } }
  else { // tile grains, each starting somewhere else in the recording
    const g = Math.min(x.length, n) - 1, hop = g - X, count = Math.ceil(n / hop), step = n / count; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const G = Math.floor(step) + X; for (let k = 0; k < count; k++) { const s = Math.floor(rnd() * Math.max(0, x.length - G)); for (let i = 0; i < G && s + i < x.length; i++) { const w = i < X ? Math.sin((i / X) * Math.PI / 2) : i >= G - X ? Math.cos(((i - (G - X)) / X) * Math.PI / 2) : 1; y[(Math.floor(k * step) + i) % n] += x[s + i] * w; } }
  }
  const p = loudest(y, 1), g = db(-20 - p + (o.g ?? 0)); return y.map((v) => v * g);
}
/** Single events scattered round an endless loop, e.g. bubbles. */
export function scatter(refs, len, count, o = {}) {
  const n = sec(len), y = new Float32Array(n); let seed = o.seed ?? 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < count; k++) { const c = clip(refs[Math.floor(rnd() * refs.length)], { ...o, rate: (o.rate ?? 1) * (0.75 + rnd() * 0.5), g: (o.g ?? 0) - rnd() * 8 }), s = Math.floor(((k + rnd()) / count) * n); for (let i = 0; i < c.length; i++) y[(s + i) % n] += c[i]; }
  return y;
}
export const layer = (...ls) => { const y = Float32Array.from(ls[0]); for (const l of ls.slice(1)) for (let i = 0; i < y.length; i++) y[i] += l[i]; return y; };

// ------------------------------------------------------------------ writing
const pcm = (chs) => { const k = chs.length, x = new Float32Array(chs[0].length * k); for (let c = 0; c < k; c++) for (let i = 0; i < chs[c].length; i++) x[i * k + c] = chs[c][i]; return Buffer.from(x.buffer); };
function encode(chs, file, kbps) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', `${SR}`, '-ac', `${chs.length}`, '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', ...(file.endsWith('.wav') ? ['-c:a', 'pcm_s16le'] : ['-c:a', 'libopus', '-b:a', `${kbps}k`, '-vbr', 'on', '-application', 'audio', '-frame_duration', '20', '-compression_level', '10']), file], { input: pcm(chs), maxBuffer: 1 << 30 });
  if (r.status) throw new Error(`${file}: ${r.stderr}`);
}
mkdirSync(join(OUT, 'music'), { recursive: true }); if (wavDir) mkdirSync(wavDir, { recursive: true });
const sheetFile = join(OUT, 'audio.json'), sheet = existsSync(sheetFile) ? JSON.parse(readFileSync(sheetFile, 'utf8')) : {}; sheet.sfx ??= {}; sheet.music ??= {};
const T0 = Date.now();

if (part !== 'music') {
  const GAP = 0.06, bank = [new Float32Array(sec(0.1))]; let pos = 0.1; const out = {};
  const push = (x) => { bank.push(x); pos += x.length / SR; };
  for (const [name, r] of Object.entries(SFX)) {
    if (only && !only.includes(name)) continue;
    const loop = !!r.loop, made = loop ? [r.loop()] : r.make(), at = [];
    made.forEach((x, i) => {
      // One level for everything; how loud a sound is in the game is decided in core/audio.ts.
      x = loop ? x : hp(x, r.deep ? 30 : 45);
      const l = loop ? loudest(x, 1) : loudest(x); const want = loop ? -20 : r.level ?? -14;
      x = x.map((v) => v * db(want - l));
      // A tick with a needle of a peak cannot reach its level by gain alone: round the needle off, then set the level again.
      if (!loop && peak(x) > 1.3) { x = x.map((v) => 0.9 * Math.tanh(v / 0.9)); const g = db(Math.min(6, want - loudest(x))); x = x.map((v) => v * g); }
      if (loop) x = x.map((v) => 0.84 * Math.tanh(v / 0.84)); // no memory, so the seam stays invisible
      else [x] = limit([x]);
      if (loop) { const e = sec(0.08), y = new Float32Array(x.length + 2 * e); y.set(x.slice(-e), 0); y.set(x, e); y.set(x.slice(0, e), e + x.length); push(y); at.push([pos - x.length / SR - 0.08, x.length / SR]); }
      else { let end = x.length; const q = peak(x) * 0.004; while (end > 1 && Math.abs(x[end - 1]) < q) end--; x = fade(x.slice(0, end), 0, Math.min(0.02, end / SR)); push(x); at.push([pos - x.length / SR, x.length / SR]); }
      if (wavDir) encode([x], join(wavDir, `${name}${made.length > 1 ? `-${i + 1}` : ''}.wav`));
      push(new Float32Array(sec(GAP)));
    });
    out[name] = { at: at.map((a) => a.map((v) => Math.round(v * 1e5) / 1e5)), ...(loop ? { loop: true } : {}) };
  }
  if (!only) {
    const n = bank.reduce((a, b) => a + b.length, 0), all = new Float32Array(n); let k = 0; for (const b of bank) { all.set(b, k); k += b.length; }
    encode([all], join(OUT, 'sfx.ogg'), 80); sheet.sfx = out;
    console.log(`sfx.ogg  ${Object.keys(out).length} names, ${Object.values(out).reduce((a, b) => a + b.at.length, 0)} sounds, ${pos.toFixed(1)} s, ${(statSync(join(OUT, 'sfx.ogg')).size / 1024).toFixed(0)} KB`);
  }
}

if (part !== 'sfx') {
  for (const [name, m] of Object.entries(MUSIC)) {
    if (only && !only.includes(name)) continue;
    const files = []; let loop = null;
    m.layers.forEach((s, li) => {
      const st = decode(s.src, 2), n = st.length >> 1, chs = [new Float32Array(n), new Float32Array(n)]; for (let i = 0; i < n; i++) { chs[0][i] = st[2 * i]; chs[1][i] = st[2 * i + 1]; }
      let out;
      if (m.loop) {
        // File = one whole pass, then the first `lead` seconds again. The loop jumps back inside that repeated part, so the join never falls on the edge of the file.
        const L = m.loop === 'whole' ? n : sec(m.loop), lead = sec(m.lead ?? 1), a = sec(s.from ?? 0), P = s.period ? sec(s.period) : L, X = sec(s.join ?? 0.03), ring = sec(s.tail ?? 0);
        const up = (k, w) => Math.sin((k / w) * Math.PI / 2), down = (k, w) => Math.cos((k / w) * Math.PI / 2);
        // A short bar group repeated to fill the length, joined with a tiny crossfade.
        const body = (c, i) => { const k = i % P; return i >= P && k < X ? c[a + k] * up(k, X) + (c[a + P + k] ?? 0) * down(k, X) : c[a + k] ?? 0; };
        out = chs.map((c) => { const y = new Float32Array(L + lead + sec(0.25)); for (let i = 0; i < y.length; i++) { const k = i - L; y[i] = k < 0 ? body(c, i) : s.natural ? c[a + i] ?? 0 : P < L ? body(c, i) : body(c, k) + (k < ring ? (c[a + L + k] ?? 0) * down(k, ring) : 0); } return y; });
        loop = [lead / SR, (lead + L) / SR].map((v) => Math.round(v * 1e5) / 1e5);
      } else out = chs.map((c) => fade(c.slice(sec(s.from ?? 0), sec((s.from ?? 0) + s.len)), s.in ?? 0.005, s.out ?? 1.5));
      const g = db((s.level ?? -17) - integrated(out)); out = limit(out.map((c) => c.map((v) => v * g)));
      const f = `music/${name}${li ? '-tense' : ''}.ogg`; encode(out, join(OUT, f), 96); files.push(f);
      if (wavDir) encode(out, join(wavDir, `music-${name}${li ? '-tense' : ''}.wav`));
      console.log(`${f}  ${(out[0].length / SR).toFixed(1)} s  loop ${JSON.stringify(loop)}  ${integrated(out).toFixed(1)} LUFS  peak ${(20 * Math.log10(Math.max(peak(out[0]), peak(out[1])))).toFixed(1)} dB  ${(statSync(join(OUT, f)).size / 1024).toFixed(0)} KB`);
    });
    raw.clear(); sheet.music[name] = { files, loop };
  }
}

// Stale files go one by one: a running dev server loses sight of a folder that is deleted and made again.
if (!only && part !== 'sfx') { const keep = new Set(Object.values(sheet.music).flatMap((m) => m.files)); for (const f of readdirSync(join(OUT, 'music'))) if (!keep.has(`music/${f}`)) rmSync(join(OUT, 'music', f)); }
writeFileSync(sheetFile, `${JSON.stringify(sheet)}\n`);
if (!only && !part) {
  const rows = [...used].map((id) => [id, SOURCES[id]]), row = ([id, s]) => { const files = [...found].filter(([r]) => r.split('/')[0] === id).map(([, p]) => basename(p)).sort(); return `- **${s.title}** by ${s.author}. ${s.url ?? 'Kenney Starter Kit'}\n  Files used: ${files.join(', ')}`; };
  writeFileSync(join(OUT, 'CREDITS.md'), `# Sound and music\n\nEverything here is in the public domain under **CC0 1.0** (https://creativecommons.org/publicdomain/zero/1.0/). No credit is required; these people get it anyway, with thanks.\nThe licence was read on the page of each source on 22 December 2026. The recordings were cut, layered, filtered and levelled by \`tools/build-audio.mjs\`; \`tools/audio-recipes.mjs\` shows what went into which sound.\n\n## Music\n\n${Object.entries(MUSIC).map(([n, m]) => `- \`${n}\`: ${[...new Set(m.layers.map((l) => { const s = SOURCES[l.src.split('/')[0]]; return `"${s.title}" by ${s.author}, ${s.url}`; }))].join('; ')}`).join('\n')}\n\n## Sound effects (sfx.ogg)\n\n${rows.filter(([, s]) => !s.music).map(row).join('\n')}\n`);
}
let total = 0; for (const f of walk(OUT)) total += statSync(f).size;
console.log(`public/audio ${(total / 1048576).toFixed(2)} MB, ${((Date.now() - T0) / 1000).toFixed(0)} s`);
