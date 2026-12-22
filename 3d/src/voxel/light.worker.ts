import { LightField } from './light';
import type { LightJob, LightReply } from './protocol';

const B4 = 16 * 16 * 16 * 4;
let f: LightField | null = null, last: Uint8Array | null = null, sun: [number, number, number] = [0.5, 0.7, 0.4], sunDirty = 0;
const one = new Uint8Array(B4);
const send = (m: LightReply, t: Transferable[]): void => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, t);
self.onmessage = (e: MessageEvent<LightJob>) => {
  const j = e.data, t0 = performance.now();
  if (j.kind === 'init') {
    const { w, h, d } = j.dims; f = new LightField(j.dims, j.blocks, j.lava); const set = f.all(); sun = j.sun; last = new Uint8Array(set.length * B4);
    const light = new Uint8Array(w * h * d * 4);
    for (const b of set) {
      f.pack(b, last, b * B4); const x = (b % f.bw) * 16, z = (((b / f.bw) | 0) % f.bd) * 16, y = ((b / (f.bw * f.bd)) | 0) * 16;
      for (let Y = 0; Y < 16; Y++) for (let Z = 0; Z < 16; Z++) { const o = b * B4 + (Z + Y * 16) * 64; light.set(last.subarray(o, o + 64), (x + (z + Z) * w + (y + Y) * w * d) * 4); }
    }
    const s = f.sunShadow(...sun).slice(); send({ kind: 'init', light, sun: s, ms: performance.now() - t0 }, [light.buffer, s.buffer]); return;
  }
  if (!f || !last) return;
  for (let k = 0; k < j.idx.length; k++) f.setBlock(j.idx[k], j.id[k]);
  for (let k = 0; k < j.lavaIdx.length; k++) f.setLava(j.lavaIdx[k], j.lavaVal[k]);
  if (j.idx.length) sunDirty = Math.max(sunDirty, 1); if (j.sun) { sun = j.sun; sunDirty = 99; }
  const set = f.update(j.max, ...j.focus), out: number[] = [];
  const data = new Uint8Array(set.length * B4); let n = 0;
  for (const b of set) {
    f.pack(b, one); const o = b * B4; let same = true; for (let i = 0; i < B4; i += 4) if (one[i] !== last[o + i] || one[i + 1] !== last[o + i + 1] || one[i + 2] !== last[o + i + 2] || one[i + 3] !== last[o + i + 3]) { same = false; break; }
    if (same) continue; last.set(one, o); data.set(one, n * B4); out.push(b); n++;
  }
  let s: Uint8Array | null = null; if (sunDirty && (++sunDirty > 6 || !f.dirtyCount)) { sunDirty = 0; s = f.sunShadow(...sun).slice(); }
  const bricks = Int32Array.from(out), cut = n < set.length ? data.slice(0, n * B4) : data;
  send({ kind: 'update', bricks, data: cut, sun: s, more: f.dirtyCount > 0 || sunDirty > 0, ms: performance.now() - t0 }, s ? [bricks.buffer, cut.buffer, s.buffer] : [bricks.buffer, cut.buffer]);
};
