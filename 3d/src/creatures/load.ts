// Loads the compact creature files made by tools/creatures/pack.mjs.
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type V3 = [number, number, number];
export interface BoneDef { name: string; parent: number; pos: V3 }
interface AttrDef { kind: 'u8' | 's8' | 'u16'; n: number; comps: number; at: [number, number]; min?: number[]; ext?: number[] }
interface MeshDef { count: number; indices: number; index: [number, number]; attrs: Record<string, AttrDef> }
export interface CreatureFile {
  bones: BoneDef[];
  /** The `rig` object written by the model script: sockets, eye frame… */
  rig: Record<string, never> & { sockets: Record<string, V3> };
  geometry: Record<string, THREE.BufferGeometry>;
}

const url = (f: string): string => `${import.meta.env.BASE_URL}creatures/${f}`;

/** Names three.js expects; the rest become custom attributes under their own name. */
const RENAME: Record<string, string> = { joints: 'skinIndex', weights: 'skinWeight', color: 'rockTone', dir: 'drift' };

export async function loadCreatureFile(name: string): Promise<CreatureFile> {
  const [res] = await Promise.all([fetch(url(`${name}.elc`)), MeshoptDecoder.ready]);
  if (!res.ok) throw new Error(`creature ${name}: HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const hl = new DataView(buf.buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(buf.subarray(4, 4 + hl))) as { rig: CreatureFile['rig'] & { bones: BoneDef[] }; meshes: Record<string, MeshDef> };
  const base = 4 + hl;
  const geometry: Record<string, THREE.BufferGeometry> = {};
  for (const [mname, m] of Object.entries(head.meshes)) {
    const g = new THREE.BufferGeometry();
    const raw = new Uint8Array(m.indices * 4);
    MeshoptDecoder.decodeGltfBuffer(raw, m.indices, 4, buf.subarray(base + m.index[0], base + m.index[0] + m.index[1]), 'TRIANGLES');
    const idx = new Uint32Array(raw.buffer);
    g.setIndex(new THREE.BufferAttribute(m.count < 65536 ? new Uint16Array(idx) : idx, 1));
    for (const [an, a] of Object.entries(m.attrs)) {
      const size = a.comps * (a.kind === 'u16' ? 2 : 1);
      const bytes = new Uint8Array(m.count * size);
      MeshoptDecoder.decodeGltfBuffer(bytes, m.count, size, buf.subarray(base + a.at[0], base + a.at[0] + a.at[1]), 'ATTRIBUTES');
      let attr: THREE.BufferAttribute;
      if (a.kind === 'u16') {
        const q = new Uint16Array(bytes.buffer), out = new Float32Array(m.count * a.n);
        for (let i = 0; i < m.count; i++) for (let c = 0; c < a.n; c++) out[i * a.n + c] = a.min![c] + (q[i * a.comps + c] / 65535) * a.ext![c];
        attr = new THREE.BufferAttribute(out, a.n);
      } else if (a.kind === 's8') attr = new THREE.BufferAttribute(new Int8Array(bytes.buffer), 4, true);
      else attr = new THREE.BufferAttribute(bytes, 4, an !== 'joints');
      g.setAttribute(RENAME[an] ?? an, attr);
    }
    geometry[mname] = g;
  }
  return { bones: head.rig.bones, rig: head.rig, geometry };
}

const texLoader = new THREE.TextureLoader();
export async function loadTexture(file: string, srgb: boolean, repeat = false): Promise<THREE.Texture> {
  const t = await texLoader.loadAsync(url(file));
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
