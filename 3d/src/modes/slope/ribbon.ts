// The mountain itself: road, shoulders, half-pipes and the rock around them, in pieces of 64 m.
// All pieces have the same number of vertices, so an endless track refills a few of them instead of making new ones.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../../core/math';
import * as fxMaterials from '../../fx/materials';
import { AROUND, BRIDGE, HOLE, SURF, Spot, cross, lipL, lipR, plane, type Cross, type Path, type Track, type V3 } from './track';
import { crag, groundTexture, iceTexture, noise3 } from './noise';

export const CHUNK = 64;
const STEP = 2, ROWS = CHUNK / STEP + 1, ARC = 11, FLAT = 8, RC = ARC * 2 + FLAT + 1;
/** Metres out from the lip. */
const OUT = [0, 0.7, 2, 4, 6.5, 10, 16, 26, 41, 62], SC = OUT.length + 1, SHELL = 9, KC = SC * 2 + SHELL;

/** Colours of a zone: road, shoulder, rock, what lies on top of the rock. */
export const ZONES: { road: number; edge: number; rock: number; top: number; lamp: number }[] = [
  { road: 0x7a6d68, edge: 0x453c3a, rock: 0x5a4e4b, top: 0x4c4341, lamp: 0xff7a1e },
  { road: 0xa9764c, edge: 0x6c7a34, rock: 0x6d5f50, top: 0x6f9a34, lamp: 0xffb648 },
  { road: 0xf0cd94, edge: 0xe0b878, rock: 0xa98c6c, top: 0xe6c68e, lamp: 0xffd27a },
  { road: 0xf1f6fd, edge: 0xcfe0f2, rock: 0x74808f, top: 0xf6faff, lamp: 0x58d8ff },
  { road: 0x8cc4e6, edge: 0x4f97cc, rock: 0x4a86b8, top: 0xcfeaff, lamp: 0x7af0ff },
  { road: 0xc08a52, edge: 0x8a5a34, rock: 0xa0633c, top: 0xc9924e, lamp: 0xffc054 },
  { road: 0xdba561, edge: 0xb9783e, rock: 0xc27a47, top: 0xdfa865, lamp: 0xffd05a },
];
const COL = ZONES.map((z) => ({ road: new THREE.Color(z.road), edge: new THREE.Color(z.edge), rock: new THREE.Color(z.rock), top: new THREE.Color(z.top) }));
const pick = (zone: number, k: 'road' | 'edge' | 'rock' | 'top', out: THREE.Color): THREE.Color => { const i = Math.min(COL.length - 1, Math.floor(zone)), f = clamp(zone - i); return out.copy(COL[i][k]).lerp(COL[Math.min(COL.length - 1, i + 1)][k], f); };

const q = new Spot(), c: Cross = { X: 0, Y: 0, a: 0 }, v: V3 = { x: 0, y: 0, z: 0 }, col = new THREE.Color(), col2 = new THREE.Color();

/** Height of the mountainside `d` metres out from the lip; the same numbers place the trees. */
function rise(near: number, far: number, d: number, x: number, z: number): number {
  const base = near * smooth(d / 6.5) + (far - near) * smooth((d - 5) / 56), n = crag(x * 0.055, near * 0.1, z * 0.055), rough = Math.min(1, d / 5) * (0.5 + Math.min(4.5, d * 0.09 + Math.abs(near) * 0.12));
  return base + n * rough;
}
/** A spot on the mountainside. side: -1 left, +1 right; d metres from the lip. Returns false when there is no ground (bridges, caves, loops) or no room. */
export function groundAt(p: Path, s: number, side: number, d: number, out: V3): boolean {
  p.at(s, q); const i = q.i; if (q.around !== AROUND.land || q.flag) return false;
  const ext = side > 0 ? p.extR[i] : p.extL[i]; if (d > ext) return false;
  edge(q, side, out); const near = side > 0 ? p.nearR[i] : p.nearL[i], far = side > 0 ? p.farR[i] : p.farL[i], l = Math.hypot(q.rx, q.rz) || 1; out.x += (q.rx / l) * side * d; out.z += (q.rz / l) * side * d; out.y += rise(near, far, d, out.x, out.z); return true;
}
function edge(s: Spot, side: number, out: V3): void { cross(s, side > 0 ? lipR(s) : -lipL(s), c); plane(s, c.X, c.Y, out); }

export interface RibbonMaterials { ground: THREE.Material; gloss: THREE.Material; rock: THREE.Material }
export function ribbonMaterials(): RibbonMaterials {
  const g = groundTexture(), i = iceTexture();
  const ground = fxMaterials.patchMaterial(new THREE.MeshStandardMaterial({ ...g, vertexColors: true, roughness: 0.88, normalScale: new THREE.Vector2(0.9, 0.9), side: THREE.DoubleSide }));
  const gloss = fxMaterials.patchMaterial(new THREE.MeshStandardMaterial({ ...i, vertexColors: true, roughness: 0.2, metalness: 0.12, normalScale: new THREE.Vector2(0.5, 0.5), side: THREE.DoubleSide }));
  const make = (fxMaterials as unknown as { rockMaterial?: (o: object) => THREE.Material }).rockMaterial;
  const rock = make ? make({ dark: '#8d8580', light: '#ffffff', vertexColors: true, cracks: 0.8, scale: 0.9 })
    : new THREE.MeshStandardMaterial({ map: g.map, normalMap: g.normalMap, vertexColors: true, roughness: 0.95 });
  return { ground, gloss, rock };
}

interface Piece { road: THREE.Mesh; rock: THREE.Mesh; key: number; used: boolean }

export class Ribbon {
  readonly group = new THREE.Group();
  private readonly pieces: Piece[] = []; private readonly at = new Map<number, Piece>();
  private readonly pos = new Float32Array((ROWS + 2) * KC * 3);
  constructor(private readonly track: Track, private readonly mats: RibbonMaterials, slots?: number) {
    let total = 0; for (const p of track.paths) total += Math.ceil(p.len / CHUNK);
    const n = Math.min(total, slots ?? total), ri = grid(ROWS, RC), ki = grid(ROWS, KC, [SC - 1, SC * 2 - 1, KC - 1], SC);
    for (let i = 0; i < n; i++) {
      const road = new THREE.Mesh(blank(ROWS * RC, true, ri), mats.ground), rock = new THREE.Mesh(blank(ROWS * KC, false, ki), mats.rock);
      road.receiveShadow = rock.receiveShadow = rock.castShadow = true; road.matrixAutoUpdate = rock.matrixAutoUpdate = false; road.visible = rock.visible = false;
      this.group.add(road, rock); this.pieces.push({ road, rock, key: -1, used: false });
    }
    if (n === total) for (const p of track.paths) for (let k = 0; k < Math.ceil(p.len / CHUNK); k++) this.need(p.index, k);
  }
  /** Before a frame: begin(), show() for every stretch somebody can see, end(). */
  begin(): void { for (const p of this.pieces) p.used = false; }
  show(path: number, from: number, to: number): void {
    const len = this.track.paths[path].len, a = Math.max(0, Math.floor(from / CHUNK)), b = Math.min(Math.ceil(len / CHUNK) - 1, Math.floor(to / CHUNK)); for (let k = a; k <= b; k++) { const p = this.need(path, k); if (p) p.used = true; }
  }
  end(): void { for (const p of this.pieces) if (p.road.visible !== p.used) p.road.visible = p.rock.visible = p.used; }
  private need(path: number, k: number): Piece | null {
    const key = path * 100000 + k, had = this.at.get(key); if (had) return had;
    const free = this.pieces.find((p) => p.key < 0) ?? this.pieces.find((p) => !p.used); if (!free) return null;
    if (free.key >= 0) this.at.delete(free.key); free.key = key; this.at.set(key, free); this.fill(free, this.track.paths[path], k * CHUNK); return free;
  }

  private fill(pc: Piece, p: Path, from: number): void {
    const g = pc.road.geometry, P = g.attributes.position.array as Float32Array, N = g.attributes.normal.array as Float32Array, C = g.attributes.color.array as Float32Array, UV = g.attributes.uv.array as Float32Array;
    let o = 0, u = 0, gloss = 0;
    for (let r = 0; r < ROWS; r++) {
      const s = Math.min(p.len, from + r * STEP); p.at(s, q); const deck = (q.flag & (HOLE | BRIDGE)) !== 0, sink = deck ? -30 : 0, zone = p.zone[q.i]; if (q.surf === SURF.ice || q.surf === SURF.metal) gloss++;
      const L = lipL(q), R = lipR(q);
      for (let k = 0; k < RC; k++) {
        const x = k < ARC ? -L + (q.rad * q.al * k) / ARC : k <= ARC + FLAT ? lerp(-q.fl, q.fr, (k - ARC) / FLAT) : q.fr + (q.rad * q.ar * (k - ARC - FLAT)) / ARC;
        cross(q, x, c); plane(q, c.X, c.Y, v); const sa = Math.sin(c.a), ca = Math.cos(c.a);
        P[o] = v.x; P[o + 1] = v.y + sink; P[o + 2] = v.z; N[o] = q.ux * ca - q.rx * sa; N[o + 1] = q.uy * ca - q.ry * sa; N[o + 2] = q.uz * ca - q.rz * sa;
        // groomed middle, rough shoulders; big soft patches so that it never looks printed
        const e = smooth((Math.abs(x) - Math.min(q.fl, q.fr) + 1.6) / 3.2) * (q.rad > 8 ? 0.45 : 1), n = noise3(v.x * 0.07, v.y * 0.07, v.z * 0.07), m = 0.8 + n * 0.32;
        pick(zone, 'road', col).lerp(pick(zone, 'edge', col2), e); if (q.surf === SURF.metal) col.lerp(col2.setHex(0x8f9aa6), 0.7); if (deck) col.multiplyScalar(0.25);
        C[o] = col.r * m; C[o + 1] = col.g * m; C[o + 2] = col.b * m; UV[u] = x / 9; UV[u + 1] = (s + sink) / 14; o += 3; u += 2;
      }
    }
    pc.road.material = gloss > ROWS / 2 ? this.mats.gloss : this.mats.ground; done(g);

    // --- rock: one more row on both ends so that the light runs through the seams
    const W = this.pos, g2 = pc.rock.geometry, P2 = g2.attributes.position.array as Float32Array, N2 = g2.attributes.normal.array as Float32Array, C2 = g2.attributes.color.array as Float32Array; let w = 0;
    for (let r = -1; r <= ROWS; r++) { this.profile(p, clamp(from + r * STEP, 0, p.len), W, w); w += KC * 3; }
    o = 0;
    for (let r = 0; r < ROWS; r++) {
      const zone = p.zone[Math.min(p.n - 1, Math.floor(from + r * STEP))]; pick(zone, 'rock', col); pick(zone, 'top', col2);
      for (let k = 0; k < KC; k++) {
        const i = ((r + 1) * KC + k) * 3, first = k === 0 || k === SC || k === SC * 2, last = k === SC - 1 || k === SC * 2 - 1 || k === KC - 1, a = first ? i : i - 3, b = last ? i : i + 3, d = i - KC * 3, e = i + KC * 3;
        const ax = W[b] - W[a], ay = W[b + 1] - W[a + 1], az = W[b + 2] - W[a + 2], bx = W[e] - W[d], by = W[e + 1] - W[d + 1], bz = W[e + 2] - W[d + 2];
        let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const l = Math.hypot(nx, ny, nz), sg = k < SC ? 1 / l : -1 / l;
        if (l > 1e-4) { nx *= sg; ny *= sg; nz *= sg; } else if (k > 0 && !first) { nx = N2[o - 3]; ny = N2[o - 2]; nz = N2[o - 1]; } else { p.at(Math.min(p.len, from + r * STEP), q); nx = -q.tx * 0.8; ny = 0.6; nz = -q.tz * 0.8; } // folded away: the face over a cave mouth looks at whoever comes
        P2[o] = W[i]; P2[o + 1] = W[i + 1]; P2[o + 2] = W[i + 2]; N2[o] = nx; N2[o + 1] = ny; N2[o + 2] = nz;
        const n = noise3(W[i] * 0.11, W[i + 1] * 0.11, W[i + 2] * 0.11), t = smooth((ny - 0.62 + (n - 0.5) * 0.3) / 0.2), m = 0.72 + n * 0.45;
        C2[o] = lerp(col.r, col2.r, t) * m; C2[o + 1] = lerp(col.g, col2.g, t) * m; C2[o + 2] = lerp(col.b, col2.b, t) * m; o += 3;
      }
    }
    done(g2);
  }

  /** One cross-section of the rock: left side from the lip outwards, right side likewise, then the hill over a cave. */
  private profile(p: Path, s: number, W: Float32Array, w: number): void {
    p.at(s, q); const i = q.i, l = Math.hypot(q.rx, q.rz) || 1, hx = q.rx / l, hz = q.rz / l, sink = q.flag & (HOLE | BRIDGE) ? -30 : 0, mouth = p.around[Math.max(0, i - STEP)] === AROUND.cave || p.around[Math.min(p.n - 1, i + STEP)] === AROUND.cave;
    const put = (): void => { W[w++] = v.x; W[w++] = v.y; W[w++] = v.z; };
    for (const side of [-1, 1]) {
      const near = side > 0 ? p.nearR[i] : p.nearL[i], far = side > 0 ? p.farR[i] : p.farL[i], ext = side > 0 ? p.extR[i] : p.extL[i], lip = side > 0 ? lipR(q) : -lipL(q);
      cross(q, lip, c); const X = Math.abs(c.X), Y = c.Y;
      for (let k = 0; k < SC; k++) {
        if (q.around === AROUND.cave) {
          const f = (Math.min(k, SC - 2) / (SC - 2)) * Math.PI * 0.5, H = 10.5, cx = (X + 0.6) * Math.cos(f), cy = Y + (H - Y) * Math.sin(f); plane(q, side * cx, cy, v);
          const n = k ? crag(v.x * 0.16, v.y * 0.16, v.z * 0.16) * 1.3 * Math.min(1, k * 0.5) * (k >= SC - 2 ? 0.7 : 1) : 0; plane(q, side * (cx + n * Math.cos(f)), cy + n * Math.sin(f) - (k === 0 ? 0.3 : 0), v); put(); continue;
        }
        if (q.around === AROUND.air) {
          const D = DECK[k]; plane(q, side * (X * D[0] + D[1]), (k < 4 ? Y : Math.min(Y, 1.4)) + D[2], v); put(); continue;
        }
        const last = k === SC - 1, d0 = OUT[Math.min(k, SC - 2)], d = ext < 62 ? Math.min(d0, ext * Math.pow(d0 / 62, 0.6)) : d0;
        plane(q, side * X, Y, v); v.x += hx * side * d; v.z += hz * side * d; v.y += sink + (k === 0 ? -0.05 : sink ? rise(sink ? 24 : near, 27, d, v.x, v.z) : rise(near, far, d, v.x, v.z)); if (last && !mouth) { v.x += hx * side * 3; v.z += hz * side * 3; v.y -= 95; } put();
      }
    }
    const cave = q.around === AROUND.cave, brink = p.around[Math.max(0, i - STEP)] !== AROUND.cave || p.around[Math.min(p.n - 1, i + STEP)] !== AROUND.cave;
    for (let k = 0; k < SHELL; k++) {
      if (!cave) { plane(q, 0, q.around === AROUND.land ? 10.2 : 0, v); put(); continue; }
      const t = (k / (SHELL - 1)) * 2 - 1, ext = t > 0 ? p.extR[i] : p.extL[i], d = Math.min(ext + 10, Math.abs(t) * 62); plane(q, 0, 0, v); v.x += hx * Math.sign(t) * d; v.z += hz * Math.sign(t) * d; v.y += 15 + 11 * (1 - t * t) + crag(v.x * 0.05, 3, v.z * 0.05) * 5 - (Math.abs(t) > 0.99 && !brink ? 70 : 0); put();
    }
  }
  dispose(): void { for (const p of this.pieces) { p.road.geometry.dispose(); p.rock.geometry.dispose(); } }
}
/** Rim and underside of a free-standing road: [share of the lip's X, metres added, metres up]. */
const DECK: [number, number, number][] = [[1, 0, 0], [1, 0.05, 0.45], [1, 0.6, 0.5], [1, 0.8, -0.5], [0.96, 0, -1.6], [0.7, 0, -2.3], [0.45, 0, -2.7], [0.25, 0, -2.9], [0.1, 0, -3], [0, 0, -3], [0, 0, -3]];

function blank(n: number, uv: boolean, index: THREE.BufferAttribute): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); for (const [k, m] of [['position', 3], ['normal', 3], ['color', 3], ...(uv ? [['uv', 2]] : [])] as [string, number][]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * m), m)); g.setIndex(index); g.boundingSphere = new THREE.Sphere(); return g;
}
function done(g: THREE.BufferGeometry): void { for (const k in g.attributes) g.attributes[k].needsUpdate = true; g.computeBoundingSphere(); }
/** Triangles of a rows × cols net. `cut`: columns with no strip to the next one; the first `turned` columns run to the left. */
function grid(rows: number, cols: number, cut: number[] = [], turned = 0): THREE.BufferAttribute {
  const ix: number[] = []; for (let r = 0; r < rows - 1; r++) for (let k = 0; k < cols - 1; k++) { if (cut.includes(k)) continue; const a = r * cols + k, b = a + 1, d = a + cols, e = d + 1; if (k < turned) ix.push(a, d, b, b, d, e); else ix.push(a, b, d, b, e, d); }
  return new THREE.BufferAttribute(new Uint16Array(ix), 1);
}
