// Turns the raw output of dragon.py / magnus.py into the small files the game loads.
//   mise exec -- node tools/creatures/pack.mjs dragon|magnus
// <name>.elc = u32 header length, JSON header, then meshopt-compressed buffers (see src/creatures/load.ts).
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const IN = process.env.CREATURE_TMP ?? '/tmp/el3d-creatures';
const OUT = new URL('../../public/creatures/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready;

const TYPES = { float32: Float32Array, uint8: Uint8Array, uint32: Uint32Array, int32: Int32Array };

function pack(name) {
  const buf = readFileSync(`${IN}/${name}.raw`);
  const hl = buf.readUInt32LE(0);
  const head = JSON.parse(buf.subarray(4, 4 + hl).toString());
  const base = 4 + hl;
  const arr = (k) => { const a = head.arrays[k]; const c = buf.buffer.slice(buf.byteOffset + base + a.offset, buf.byteOffset + base + a.offset + a.bytes); return { data: new TYPES[a.dtype](c), n: a.shape[1] ?? 1, count: a.shape[0] }; };
  const meshes = {}, chunks = []; let off = 0;
  const push = (bytes) => { const at = off; chunks.push(bytes); off += bytes.length; return [at, bytes.length]; };
  for (const m of [...new Set(Object.keys(head.arrays).map((k) => k.split('_')[0]))]) {
    const index = Uint32Array.from(arr(`${m}_index`).data);
    const [remap, unique] = MeshoptEncoder.reorderMesh(index, true, true);
    const mesh = { count: unique, indices: index.length, attrs: {} };
    mesh.index = push(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(index.buffer), index.length, 4, 'TRIANGLES'));
    for (const k of Object.keys(head.arrays).filter((k) => k.startsWith(`${m}_`) && k !== `${m}_index`)) {
      const a = arr(k), at = k.slice(m.length + 1);
      // position, uv…: 16-bit in the bounding box; normals, dir: signed bytes; joints, weights, colours: bytes as they are
      const kind = a.data instanceof Uint8Array ? 'u8' : /normal|dir/.test(at) ? 's8' : 'u16';
      const comps = kind === 'u16' ? (a.n <= 2 ? 2 : 4) : 4;
      const T = kind === 'u16' ? Uint16Array : kind === 's8' ? Int8Array : Uint8Array;
      const out = new T(unique * comps), min = [], ext = [];
      for (let c = 0; c < a.n; c++) { let lo = Infinity, hi = -Infinity; if (kind === 'u16') for (let i = 0; i < a.count; i++) { const v = a.data[i * a.n + c]; if (v < lo) lo = v; if (v > hi) hi = v; } min.push(lo); ext.push(hi - lo || 1); }
      if (kind === 'u16' && at === 'position') { const e = Math.max(...ext); ext.fill(e); }
      for (let i = 0; i < a.count; i++) {
        const j = remap[i]; if (j === 0xffffffff) continue;
        for (let c = 0; c < a.n; c++) { const v = a.data[i * a.n + c]; out[j * comps + c] = kind === 'u8' ? v : kind === 's8' ? Math.round(v * 127) : Math.round(((v - min[c]) / ext[c]) * 65535); }
      }
      const stride = comps * T.BYTES_PER_ELEMENT;
      mesh.attrs[at] = { kind, n: a.n, comps, at: push(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(out.buffer), unique, stride, 'ATTRIBUTES')), ...(kind === 'u16' ? { min, ext } : {}) };
    }
    meshes[m] = mesh;
  }
  const { arrays, ...rest } = head;
  const h = Buffer.from(JSON.stringify({ ...rest, meshes }));
  const len = Buffer.alloc(4); len.writeUInt32LE(h.length);
  const file = Buffer.concat([len, h, ...chunks]);
  writeFileSync(`${OUT}${name}.elc`, file);
  console.log(`${name}.elc`, (file.length / 1024).toFixed(0), 'KB (gzip', (gzipSync(file).length / 1024).toFixed(0), 'KB)');
}

const IMAGES = {
  dragon: { dragon_wild: 82, dragon_tame: 84, dragon_normal: 86, dragon_mask: 78, dragon_wing: 78 },
  magnus: { magnus_rock: 84, magnus_lava: 82 },
};
const which = process.argv.slice(2).length ? process.argv.slice(2) : ['dragon', 'magnus'];
for (const w of which) {
  pack(w); if (w === 'magnus') pack('hand');
  for (const [n, q] of Object.entries(IMAGES[w])) {
    if (!existsSync(`${IN}/${n}.png`)) { console.log('missing', n); continue; }
    const o = `${OUT}${n}.webp`;
    await sharp(`${IN}/${n}.png`).webp({ quality: q, smartSubsample: true, effort: 6 }).toFile(o);
    console.log(`${n}.webp`, (statSync(o).size / 1024).toFixed(0), 'KB');
  }
}
