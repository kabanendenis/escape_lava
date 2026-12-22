// The six hoverboards. makeBoard('board_wave') gives an object about 3.2 long, nose towards +Z, the deck's top at y = 0,
// hover glow underneath. One draw call each: every colour, glowing or not, comes from one small palette texture.
//
// `Paint` builds such one-draw models from simple shapes; the slope uses it for its lamps, carts, gates and crystals too.
import * as THREE from 'three';
import { boardById } from '../core/catalog';
import { patchMaterial } from '../fx/materials';

const CELLS = 256, albedo = new Uint8Array(CELLS * 4), light = new Uint8Array(CELLS * 4), cells = new Map<string, number>();
const strip = (d: Uint8Array<ArrayBuffer>): THREE.DataTexture => { const t = new THREE.DataTexture(d, CELLS, 1); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
const albedoMap = strip(albedo), lightMap = strip(light);
/** Place of a colour in the palette. */
function cell(color: string | number, glow: boolean): number {
  const c = new THREE.Color(color), key = `${c.getHexString()}${glow ? '!' : ''}`; let i = cells.get(key);
  if (i === undefined) {
    i = cells.size % CELLS; cells.set(key, i); const h = c.getHex(THREE.SRGBColorSpace), k = glow ? 0.25 : 1;
    albedo.set([(h >> 16) * k, ((h >> 8) & 255) * k, (h & 255) * k, 255], i * 4); light.set(glow ? [h >> 16, (h >> 8) & 255, h & 255, 255] : [0, 0, 0, 255], i * 4); albedoMap.needsUpdate = lightMap.needsUpdate = true;
  }
  return (i + 0.5) / CELLS;
}
const mats: (THREE.MeshStandardMaterial | undefined)[] = [];
/** The material of everything made with Paint. */
/** `snowy`: gets a cap of snow in a snowy world. For things that stand about, not for things in use. */
export function paintMaterial(snowy = false): THREE.MeshStandardMaterial {
  const i = snowy ? 1 : 0; if (!mats[i]) { const m = (mats[i] = patchMaterial(new THREE.MeshStandardMaterial({ map: albedoMap, emissiveMap: lightMap, emissive: 0xffffff, emissiveIntensity: 2.6, roughness: 0.52, metalness: 0.08 }), { snow: snowy })); m.name = snowy ? 'paint-snowy' : 'paint'; m.userData.shared = true; }
  return mats[i]!;
}

export interface Put { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; glow?: boolean; flat?: boolean }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Matrix3(), _v = new THREE.Vector3();
export class Paint {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private ix: number[] = [];
  add(g: THREE.BufferGeometry, color: string | number, o: Put = {}): this {
    let src = g; if (o.flat) { src = g.index ? g.toNonIndexed() : g; src.computeVertexNormals(); }
    _m.compose(_p.set(o.x ?? 0, o.y ?? 0, o.z ?? 0), _q.setFromEuler(_e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0)), _s.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1)); _n.getNormalMatrix(_m);
    const P = src.attributes.position, N = src.attributes.normal, at = this.pos.length / 3, u = cell(color, !!o.glow), I = src.index, turn = _m.determinant() < 0;
    for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i).applyMatrix4(_m); this.pos.push(_v.x, _v.y, _v.z); _v.fromBufferAttribute(N, i).applyMatrix3(_n).normalize(); this.nor.push(_v.x, _v.y, _v.z); this.uv.push(u, 0.5); }
    const n = I ? I.count : P.count; for (let i = 0; i < n; i += 3) { const a = at + (I ? I.getX(i) : i), b = at + (I ? I.getX(i + 1) : i + 1), c = at + (I ? I.getX(i + 2) : i + 2); if (turn) this.ix.push(a, c, b); else this.ix.push(a, b, c); }
    if (src !== g) src.dispose(); g.dispose(); return this;
  }
  box(w: number, h: number, d: number, color: string | number, o?: Put): this { return this.add(new THREE.BoxGeometry(w, h, d), color, o); }
  rod(top: number, bottom: number, h: number, sides: number, color: string | number, o?: Put): this { return this.add(new THREE.CylinderGeometry(top, bottom, h, sides), color, o); }
  ball(r: number, detail: number, color: string | number, o?: Put): this { return this.add(new THREE.IcosahedronGeometry(r, detail), color, o); }
  /** An outline in x (across) and z (along), pushed up by `h`, with a soft edge and the ends curled up. */
  deck(outline: [number, number][], h: number, color: string | number, o: Put & { curl?: number; bevel?: number } = {}): this {
    const fine: [number, number][] = []; outline.forEach(([x, z], i) => { const [x1, z1] = outline[(i + 1) % outline.length], n = Math.max(1, Math.ceil(Math.abs(z1 - z) / 0.22)); for (let k = 0; k < n; k++) fine.push([x + ((x1 - x) * k) / n, z + ((z1 - z) * k) / n]); });
    const sh = new THREE.Shape(); fine.forEach(([x, z], i) => (i ? sh.lineTo(x, z) : sh.moveTo(x, z)));
    const b = o.bevel ?? 0.05, g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.001, h - b * 2), bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 6 }); g.rotateX(Math.PI / 2); g.translate(0, -b, 0);
    const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const z = P.getZ(i), k = Math.max(0, Math.abs(z) - 0.75); P.setY(i, P.getY(i) + k * k * (o.curl ?? 0.22)); }
    g.computeVertexNormals(); return this.add(g, color, o);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.ix); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

/** Half an outline (x ≥ 0, nose to tail) mirrored into a whole one. */
const mirror = (half: [number, number][]): [number, number][] => [...half, ...half.slice().reverse().filter(([x]) => x > 0.001).map(([x, z]): [number, number] => [-x, z])];
/** A round outline from a width function. */
const round = (len: number, w: (t: number) => number, n = 18): [number, number][] => mirror(Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [w(t), len * (0.5 - t)] as [number, number]; }));
const oct = (r: number): THREE.BufferGeometry => new THREE.OctahedronGeometry(r, 0);

type Maker = (p: Paint, a: string, b: string, g: string) => void;
const jets = (p: Paint, g: string, dark: string, x: number, z: number, r = 0.24): void => { for (const s of [-1, 1]) { p.rod(r, r * 0.8, 0.12, 14, dark, { x: x * s, y: -0.27, z }); p.rod(r * 0.78, r * 0.6, 0.05, 14, g, { x: x * s, y: -0.345, z, glow: true }); } };
const MAKE: Record<string, Maker> = {
  // A broken slab of stone with fire in the cracks.
  board_basalt: (p, a, b, g) => {
    const o = mirror([[0.2, 1.6], [0.5, 1.32], [0.6, 0.6], [0.66, -0.5], [0.52, -1.32], [0.26, -1.56]]);
    p.deck(o, 0.2, a, { bevel: 0.07 }); p.deck(o.map(([x, z]) => [x * 0.84, z * 0.88]), 0.12, b, { y: -0.2 });
    for (const [x, z, w, r] of [[0.16, 0.85, 0.5, 0.5], [-0.14, 0.55, 0.46, -0.6], [0.05, -0.62, 0.62, 0.35], [-0.2, -0.95, 0.42, -0.4], [0.24, -1.05, 0.3, 0.9]]) p.box(w, 0.03, 0.05, g, { x, y: 0.012 + Math.max(0, Math.abs(z) - 0.75) ** 2 * 0.22, z, ry: r, glow: true });
    for (const [x, z, s] of [[0.56, 0.95, 0.17], [-0.58, 0.2, 0.15], [0.62, -0.72, 0.19], [-0.52, -1.1, 0.16]]) p.ball(s, 0, b, { x, z, y: 0, ry: x * 9, flat: true });
    p.box(0.5, 0.05, 2.1, g, { y: -0.33, glow: true }); jets(p, g, b, 0.4, -0.95); jets(p, g, b, 0.36, 0.85, 0.2);
  },
  // A surfboard with a curling crest and a fin.
  board_wave: (p, a, b, g) => {
    const w = (t: number): number => 0.62 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.93 + 0.02)), 0.62) * (1 - t * 0.1);
    p.deck(round(3.5, w, 22), 0.15, a, { bevel: 0.065, curl: 0.3 }); p.deck(round(3.1, (t) => w(t) * 0.2 + 0.015, 14), 0.03, '#f4fffb', { y: 0.026, curl: 0.3, bevel: 0.01 }); p.deck(round(2.7, (t) => w(t) * 0.78, 14), 0.07, b, { y: -0.16, curl: 0.24 });
    for (let i = 0; i < 6; i++) { const f = i / 5, an = f * 2.1; p.rod(0.09 - f * 0.05, 0.11 - f * 0.05, 0.36, 7, i < 4 ? a : '#f4fffb', { y: 0.42 + Math.sin(an) * 0.34 * (1 - f * 0.25), z: 1.62 + Math.cos(an) * -0.3 + 0.18, rx: an * 0.8 - 0.4, sx: 2.6 - f }); }
    for (const x of [-0.3, 0, 0.3]) p.add(oct(0.2), x ? b : a, { x, y: -0.3, z: x ? -1.05 : -1.3, sx: 0.24, sy: 1.5, sz: 1.3 });
    for (const s of [-1, 1]) p.box(0.055, 0.045, 1.9, g, { x: 0.44 * s, y: -0.2, z: -0.05, glow: true }); p.box(0.18, 0.05, 1.6, g, { y: -0.25, glow: true });
  },
  // A swallowtail with flames for fins and two rockets.
  board_ember: (p, a, b, g) => {
    const o = mirror([[0.02, 1.75], [0.34, 1.3], [0.56, 0.6], [0.5, -0.4], [0.72, -1.1], [0.62, -1.75], [0.28, -1.3], [0, -1.05]]); p.deck(o, 0.17, a, { bevel: 0.055 }); p.deck(o.map(([x, z]) => [x * 0.55, z * 0.8 + 0.1]), 0.04, '#ffc94a', { y: 0.03, bevel: 0.012 }); p.deck(o.map(([x, z]) => [x * 0.8, z * 0.86]), 0.1, b, { y: -0.17 });
    for (const s of [-1, 1]) {
      p.rod(0.15, 0.19, 0.95, 12, b, { x: 0.5 * s, y: 0.02, z: -1.15, rx: Math.PI / 2 }).rod(0.2, 0.15, 0.14, 12, '#ffc94a', { x: 0.5 * s, y: 0.02, z: -1.64, rx: Math.PI / 2 }).rod(0.13, 0.04, 0.3, 10, g, { x: 0.5 * s, y: 0.02, z: -1.8, rx: Math.PI / 2, glow: true });
      for (let i = 0; i < 3; i++) p.add(oct(0.22), i === 1 ? '#ffc94a' : a, { x: (0.66 + i * 0.03) * s, y: 0.17 + i * 0.05, z: -0.45 - i * 0.34, sx: 0.22, sy: 1.5 - i * 0.2, sz: 1.2, rx: -0.6, rz: -0.35 * s });
      p.box(0.05, 0.05, 1.7, g, { x: 0.36 * s, y: -0.27, z: 0.25, ry: 0.06 * s, glow: true });
    }
    p.box(0.22, 0.05, 1.3, g, { y: -0.28, z: 0.2, glow: true });
  },
  // A wheel of rock with bronze bands: short, wide, nobody moves it.
  board_boulder: (p, a, b, g) => {
    const o = round(2.9, (t) => 0.86 * Math.pow(Math.sin(Math.PI * t), 0.42), 14); p.deck(o, 0.3, a, { bevel: 0.1, curl: 0.12 }); p.deck(o.map(([x, z]) => [x * 0.8, z * 0.82]), 0.14, b, { y: -0.3, curl: 0.1 });
    for (const z of [-0.8, 0.8]) p.box(1.5, 0.08, 0.2, '#c98a3a', { y: 0.025, z }).box(0.1, 0.36, 0.2, '#c98a3a', { x: 0.76, y: -0.14, z }).box(0.1, 0.36, 0.2, '#c98a3a', { x: -0.76, y: -0.14, z });
    for (const z of [-0.8, 0.8]) for (const x of [-0.55, 0, 0.55]) p.ball(0.07, 0, '#ffe0a0', { x, y: 0.07, z });
    for (const [x, z, s] of [[0.78, 0.25, 0.27], [-0.8, 0, 0.29], [0.74, -0.35, 0.22], [-0.7, 0.45, 0.2], [0.18, 1.42, 0.27], [-0.24, 1.36, 0.2], [0.1, -1.4, 0.25]]) p.ball(s, 0, z > 1 ? b : a, { x, z, y: -0.06, ry: z * 7, flat: true });
    p.add(new THREE.TorusGeometry(0.5, 0.06, 6, 22), g, { y: -0.44, rx: Math.PI / 2, glow: true }).rod(0.2, 0.2, 0.06, 14, g, { y: -0.44, glow: true });
  },
  // One long shard, smaller ones growing at the tail.
  board_frost: (p, a, b, g) => {
    const o = mirror([[0.02, 1.95], [0.26, 1.2], [0.5, 0.25], [0.44, -0.75], [0.2, -1.55], [0.02, -1.7]]); p.deck(o, 0.14, a, { bevel: 0.05, curl: 0.16 }); p.deck(o.map(([x, z]) => [x * 0.42, z * 0.82]), 0.03, '#ffffff', { y: 0.03, bevel: 0.01, curl: 0.16 }); p.deck(o.map(([x, z]) => [x * 0.75, z * 0.84]), 0.1, b, { y: -0.14, curl: 0.14 });
    for (const [x, z, h, rx, rz] of [[0.36, -1.1, 0.62, -0.5, -0.5], [-0.36, -1.12, 0.62, -0.5, 0.5], [0.16, -1.42, 0.8, -0.75, -0.2], [-0.18, -1.38, 0.7, -0.75, 0.24], [0, -1.2, 0.5, -0.3, 0], [0.5, -0.5, 0.36, -0.5, -0.9], [-0.5, -0.5, 0.36, -0.5, 0.9]]) p.add(oct(0.3), h > 0.6 ? '#e8fbff' : a, { x, z, y: 0.1, sx: 0.3, sy: h * 1.9, sz: 0.3, rx, rz, flat: true });
    p.deck(o.map(([x, z]) => [x * 0.35, z * 0.72]), 0.04, g, { y: -0.25, bevel: 0.01, curl: 0.1, glow: true }); for (const s of [-1, 1]) p.box(0.04, 0.05, 1.3, g, { x: 0.36 * s, y: -0.2, z: -0.1, ry: 0.1 * s, glow: true });
  },
  // A star with swept wings and a burning tail.
  board_comet: (p, a, b, g) => {
    const o = mirror([[0.02, 1.9], [0.24, 1.05], [0.42, 0.5], [0.5, -0.1], [1.02, -1.05], [0.94, -1.3], [0.42, -0.95], [0.26, -1.5], [0.02, -1.3]]); p.deck(o, 0.16, a, { bevel: 0.05, curl: 0.18 }); p.deck(o.map(([x, z]) => [x * 0.6, z * 0.74 + 0.05]), 0.04, b, { y: 0.03, bevel: 0.012, curl: 0.16 }); p.deck(o.map(([x, z]) => [x * 0.72, z * 0.84]), 0.1, b, { y: -0.16, curl: 0.16 });
    const star: [number, number][] = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 0.11 : 0.27, t = (i / 10) * Math.PI * 2; return [Math.sin(t) * r, Math.cos(t) * r]; }); p.deck(star, 0.05, g, { y: 0.075, z: 0.55, bevel: 0.01, curl: 0, glow: true });
    p.add(new THREE.TorusGeometry(0.32, 0.055, 7, 20), a, { y: 0.04, z: -1.42 }).add(new THREE.TorusGeometry(0.24, 0.04, 6, 18), g, { y: 0.04, z: -1.46, glow: true }).ball(0.13, 1, g, { y: 0.04, z: -1.44, glow: true });
    for (const s of [-1, 1]) p.box(0.06, 0.05, 1.15, g, { x: 0.62 * s, y: -0.12, z: -0.62, ry: 0.5 * s, glow: true }).add(oct(0.16), a, { x: 0.98 * s, y: 0.12, z: -1.2, sx: 0.3, sy: 1.6, sz: 1.3, rx: -0.4 });
    p.box(0.26, 0.05, 1.7, g, { y: -0.27, z: 0.1, glow: true });
  },
};
const geos = new Map<string, THREE.BufferGeometry>();
/** Shared geometry of a board; unknown ids give the first one. */
export function boardGeometry(id: string): THREE.BufferGeometry {
  const d = boardById(id); let g = geos.get(d.id);
  if (!g) { const p = new Paint(); (MAKE[d.id] ?? MAKE.board_basalt)(p, d.primary, d.secondary, d.glow); g = p.build(); g.userData.shared = true; geos.set(d.id, g); }
  return g;
}
export function makeBoard(id: string): THREE.Object3D { const m = new THREE.Mesh(boardGeometry(id), paintMaterial()); m.castShadow = m.receiveShadow = true; m.name = boardById(id).id; return m; }
