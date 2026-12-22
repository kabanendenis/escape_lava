import { B } from './blocks';
import type { Dims } from './grid';
import { P, PADDED, S, meshLava, meshSolid } from './mesher';
import { paintLayers, paintNoise } from './textures';
import type { MeshJob, MeshReply } from './protocol';

const send = (m: MeshReply, t: Transferable[]): void => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, t);
let dims: Dims = { w: 0, h: 0, d: 0 }, blocks: Uint8Array = new Uint8Array(0), lava = blocks, shown = blocks, me = 0, of = 1, fancy = true;
const pb = new Uint8Array(PADDED), pl = new Uint8Array(PADDED), ps = new Uint8Array(PADDED);

/** Copy a section with a one-block border; the world's sides repeat, below is `below`, above is air. */
function pad(src: Uint8Array, X: number, Y: number, Z: number, below: number, out: Uint8Array): Uint8Array {
  const { w, h, d } = dims, sy = w * d, x0 = X - 1; let o = 0;
  for (let y = Y - 1; y <= Y + S; y++) {
    if (y < 0 || y >= h) { out.fill(y < 0 ? below : 0, o, o + P * P); o += P * P; continue; }
    for (let z = Z - 1; z <= Z + S; z++) {
      const zz = z < 0 ? 0 : z >= d ? d - 1 : z, r = zz * w + y * sy; let i = r + x0;
      out[o++] = src[x0 < 0 ? r : i]; i++; for (let k = 0; k < S; k++) out[o++] = src[i++]; out[o++] = src[X + S >= w ? i - 1 : i];
    }
  }
  return out;
}

self.onmessage = (e: MessageEvent<MeshJob>) => {
  const j = e.data, t0 = performance.now();
  if (j.kind === 'edit') { for (let k = 0; k < j.idx.length; k++) blocks[j.idx[k]] = j.id[k]; for (let k = 0; k < j.lavaIdx.length; k++) lava[j.lavaIdx[k]] = j.lavaVal[k]; }
  else if (j.kind === 'solid') {
    const m = meshSolid(pad(blocks, j.x, j.y, j.z, B.bedrock, pb), fancy);
    send({ kind: 'solid', id: j.id, ...m, ms: performance.now() - t0 }, [m.opaque, m.cutout, m.translucent].filter((a) => a.length).map((a) => a.buffer));
  } else if (j.kind === 'lava') {
    const at: number[] = [], data: Uint32Array[] = [], q = j.sections, top = Math.ceil(j.seaShown) - 1;
    for (let k = 0, n = 0; k < q.length; k += 3, n++) if (n % of === me) { at.push(n); data.push(meshLava(pad(blocks, q[k], q[k + 1], q[k + 2], B.bedrock, pb), pad(lava, q[k], q[k + 1], q[k + 2], 0, pl), pad(shown, q[k], q[k + 1], q[k + 2], 0, ps), top - q[k + 1], j.seaShown - top).data); }
    const { w, d } = dims, sy = w * d; for (let k = 0; k < q.length; k += 3) for (let y = q[k + 1]; y < q[k + 1] + S; y++) for (let z = q[k + 2]; z < q[k + 2] + S; z++) { const o = q[k] + z * w + y * sy; for (let i = o; i < o + S; i++) shown[i] = lava[i]; }
    send({ kind: 'lava', id: j.id, at, data, ms: performance.now() - t0 }, data.filter((a) => a.length).map((a) => a.buffer));
  } else if (j.kind === 'world') { dims = j.dims; blocks = j.blocks; lava = j.lava; shown = lava.slice(); me = j.me; of = j.of; fancy = j.fancy; }
  else if (j.kind === 'paint') {
    const p = paintLayers(j.size, j.from, j.to); send({ kind: 'paint', id: j.id, from: j.from, ...p, ms: performance.now() - t0 }, [p.albedo.buffer, p.normal.buffer]);
  } else { const data = paintNoise(j.size); send({ kind: 'noise', id: j.id, data, ms: performance.now() - t0 }, [data.buffer]); }
};
