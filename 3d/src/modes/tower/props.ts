// Shapes KayKit does not have: gears, a clock face, a fan, a curtain of lava, the giant's hand, a rocket and a balloon.
// Geometry and materials are made once and shared.
import * as THREE from 'three';
import { patchMaterial } from '../../fx/materials';

const cache = new Map<string, THREE.Material>();
export type MatName = 'iron' | 'brass' | 'dark' | 'wood' | 'white' | 'red' | 'ice' | 'glow' | 'lava' | 'basalt' | 'ink' | 'cloth' | 'cloth2' | 'air' | 'warm' | 'frost' | 'mushroom' | 'dots' | 'gem' | 'crust';
export function mat(n: MatName): THREE.Material {
  let m = cache.get(n); if (m) return m;
  const std = (color: number, roughness: number, metalness: number, o: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.Material => patchMaterial(new THREE.MeshStandardMaterial({ color, roughness, metalness, ...o }));
  switch (n) {
    case 'iron': m = std(0x6c747d, 0.42, 0.75); break;
    case 'brass': m = std(0xc98a2e, 0.36, 0.8); break;
    case 'dark': m = std(0x25282e, 0.6, 0.55); break;
    case 'wood': m = std(0x8a4f2b, 0.85, 0); break;
    case 'white': m = std(0xe9e2d2, 0.7, 0); break;
    case 'red': m = std(0xd3382b, 0.5, 0.1); break;
    case 'ink': m = std(0x1c2430, 0.6, 0.2); break;
    case 'cloth': m = std(0xe2452f, 0.8, 0, { side: THREE.DoubleSide }); break;
    case 'cloth2': m = std(0xf6e3b4, 0.8, 0, { side: THREE.DoubleSide }); break;
    case 'ice': m = std(0x9fd8f2, 0.08, 0.05, { transparent: true, opacity: 0.82 }); break;
    case 'frost': m = std(0xbfe6f6, 0.16, 0); break;
    case 'mushroom': m = std(0xd8472f, 0.6, 0); break;
    case 'dots': m = std(0xfff3dc, 0.7, 0); break;
    case 'basalt': m = std(0x2b2523, 0.92, 0, { flatShading: true }); break;
    case 'gem': m = std(0x45dcff, 0.12, 0.1, { emissive: 0x16a7e0, emissiveIntensity: 1.1 }); break;
    case 'crust': m = std(0x2a2422, 0.95, 0, { emissive: 0x2a0a02, emissiveIntensity: 0.5 }); break;
    case 'warm': m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.8, 0.28) }); break;
    case 'glow': m = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.05, 0.2) }); break;
    case 'lava': m = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.85, 0.12), transparent: true, opacity: 0.94, side: THREE.DoubleSide }); break;
    case 'air': m = new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }); break;
  }
  m!.name = `tower-${n}`; m!.userData.shared = true; cache.set(n, m!); return m!;
}
const geo = new Map<string, THREE.BufferGeometry>();
export function shared(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry { let g = geo.get(key); if (!g) { g = make(); g.userData.shared = true; geo.set(key, g); } return g; }
export function mesh(g: THREE.BufferGeometry, m: MatName, x = 0, y = 0, z = 0): THREE.Mesh { const o = new THREE.Mesh(g, mat(m)); o.position.set(x, y, z); o.castShadow = o.receiveShadow = !['glow', 'lava', 'air', 'warm'].includes(m); return o; }
const cyl = (r0: number, r1: number, h: number, n = 16): THREE.BufferGeometry => shared(`c${r0},${r1},${h},${n}`, () => new THREE.CylinderGeometry(r0, r1, h, n));
const box = (x: number, y: number, z: number): THREE.BufferGeometry => shared(`b${x},${y},${z}`, () => new THREE.BoxGeometry(x, y, z));
const ball = (r: number, a = 18, b = 14): THREE.BufferGeometry => shared(`s${r},${a}`, () => new THREE.SphereGeometry(r, a, b));

/** Lying cog wheel with its top at y = 0. */
export function gear(r: number, h: number, metal: MatName = 'brass'): THREE.Object3D {
  const g = shared(`gear${r},${h}`, () => {
    const n = Math.round(r * 4.4), s = new THREE.Shape(), step = (Math.PI * 2) / n;
    for (let i = 0; i < n; i++) for (const [k, q] of [[0, 1], [0.24, 1], [0.36, 1.13], [0.64, 1.13], [0.76, 1]] as const) { const a = (i + k) * step, x = Math.cos(a) * r * q, y = Math.sin(a) * r * q; if (i || k) s.lineTo(x, y); else s.moveTo(x, y); }
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2, p = new THREE.Path(); p.absellipse(Math.cos(a) * r * 0.64, Math.sin(a) * r * 0.64, r * 0.075, r * 0.075, 0, Math.PI * 2, true); s.holes.push(p); }
    return new THREE.ExtrudeGeometry(s, { depth: h - 0.24, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 1, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, -h + 0.12, 0);
  });
  const o = new THREE.Group(); o.add(mesh(g, metal), mesh(cyl(r * 0.24, r * 0.3, h + 0.16, 12), 'dark', 0, -h / 2 + 0.03)); return o;
}
export function clockFace(r: number): THREE.Object3D {
  const o = new THREE.Group(), face = mesh(cyl(r, r, 0.4, 48), 'white'); o.add(face, mesh(shared(`ring${r}`, () => new THREE.TorusGeometry(r, 0.42, 10, 56).rotateX(Math.PI / 2)), 'brass', 0, 0.1));
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, big = i % 3 === 0, t = mesh(box(big ? 0.55 : 0.3, 0.1, big ? 1.7 : 1), 'ink', Math.sin(a) * r * 0.84, 0.24, Math.cos(a) * r * 0.84); t.rotation.y = a; o.add(t); }
  return o;
}
export function fan(r: number): { object: THREE.Object3D; blades: THREE.Object3D } {
  const o = new THREE.Group(), b = new THREE.Group();
  o.add(mesh(shared(`fanring${r}`, () => new THREE.TorusGeometry(r, 0.3, 8, 32).rotateX(Math.PI / 2)), 'iron'), mesh(box(r * 2, 0.24, 0.3), 'dark', 0, -0.35), mesh(box(0.3, 0.24, r * 2), 'dark', 0, -0.35));
  for (let i = 0; i < 5; i++) { const w = mesh(box(r * 0.9, 0.08, r * 0.42), 'brass'), p = new THREE.Group(); w.position.x = r * 0.48; w.rotation.x = 0.5; p.rotation.y = (i / 5) * Math.PI * 2; p.add(w); b.add(p); }
  b.add(mesh(cyl(0.45, 0.45, 0.5), 'dark')); o.add(b); return { object: o, blades: b };
}
/** A column of streaming air you can see: thin rings that rise. */
export function airColumn(r: number, h: number): THREE.Group {
  const o = new THREE.Group(), g = shared(`air${r}`, () => new THREE.CylinderGeometry(r, r, 1.1, 24, 1, true));
  for (let i = 0; i < Math.ceil(h / 2.4); i++) { const m = mesh(g, 'air'); m.castShadow = m.receiveShadow = false; o.add(m); } o.userData.h = h; return o;
}
export function curtain(w: number, h: number): THREE.Mesh { return mesh(shared(`curtain${w},${h}`, () => new THREE.BoxGeometry(w, h, 0.7).translate(0, h / 2, 0)), 'lava'); }
export function icicle(): THREE.Mesh { return mesh(shared('icicle', () => new THREE.ConeGeometry(0.75, 3.4, 7).rotateX(Math.PI).translate(0, 1.7, 0)), 'frost'); }
export function boulder(): THREE.Object3D { return mesh(shared('boulder', () => new THREE.IcosahedronGeometry(1.05, 1)), 'basalt'); }
export function mushroom(): THREE.Object3D {
  const o = new THREE.Group(), cap = mesh(shared('cap', () => new THREE.SphereGeometry(1.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1)), 'mushroom'); o.add(cap, mesh(cyl(0.5, 0.75, 1.3), 'dots', 0, -0.6));
  for (let i = 0; i < 6; i++) { const a = i * 1.05, d = mesh(ball(0.2, 8, 6), 'dots', Math.cos(a) * 1.05, 0.62, Math.sin(a) * 1.05); d.scale.y = 0.5; o.add(d); } return o;
}
/** Ship deck, 4 wide and 6 long, top at y = 0. */
export function ship(): THREE.Object3D {
  const o = new THREE.Group(); o.add(mesh(box(4, 0.5, 6), 'wood', 0, -0.25), mesh(box(2.8, 0.9, 5), 'wood', 0, -0.9));
  for (const s of [-1, 1]) { o.add(mesh(box(0.3, 0.4, 6.4), 'brass', s * 1.95, -0.32)); const bow = mesh(cyl(0.12, 0.5, 2.4, 8), 'brass', 0, -0.1, s * 3.5); bow.rotation.x = s * 0.6; o.add(bow); }
  return o;
}
export function chandelier(r: number): THREE.Object3D {
  const o = new THREE.Group(); o.add(mesh(cyl(r, r * 0.8, 0.6, 20), 'wood', 0, -0.3), mesh(shared(`cring${r}`, () => new THREE.TorusGeometry(r, 0.2, 8, 28).rotateX(Math.PI / 2)), 'iron', 0, -0.2));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * (r + 0.25), z = Math.sin(a) * (r + 0.25); o.add(mesh(cyl(0.14, 0.14, 0.7, 8), 'white', x, 0.1, z), mesh(ball(0.17, 8, 6), 'glow', x, 0.6, z)); }
  return o;
}
export function log(len: number, r: number): THREE.Mesh { return mesh(shared(`log${len},${r}`, () => { const g = new THREE.CylinderGeometry(r, r, len, 10, 1).rotateZ(Math.PI / 2); return g.toNonIndexed() as THREE.BufferGeometry; }), 'wood'); }

/** Magnus's hand, palm down, wrist at the origin, reaching along +x. A stand-in until src/creatures brings the real one. */
export class GiantHand {
  readonly root = new THREE.Group(); private readonly fingers: THREE.Group[] = [];
  constructor(scale = 1) {
    const lump = (x: number, y: number, z: number, seed: number): THREE.BufferGeometry => shared(`lump${x},${y},${z},${seed}`, () => {
      const g = new THREE.BoxGeometry(x, y, z, 3, 2, 3), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const n = Math.sin(p.getX(i) * 5.1 + seed) * Math.cos(p.getZ(i) * 4.3 - seed) + Math.sin(p.getY(i) * 6.7 + seed * 2); p.setXYZ(i, p.getX(i) * (1 + n * 0.06), p.getY(i) * (1 + n * 0.09), p.getZ(i) * (1 + n * 0.06)); } g.computeVertexNormals(); return g; });
    const arm = mesh(lump(9, 2.5, 2.7, 1), 'basalt', -4.2, 0.1, 0), palm = mesh(lump(3.6, 1.5, 4, 2), 'basalt', 1.6, 0, 0); this.root.add(arm, palm);
    for (const [x, z, w] of [[-2, 0.6, 3.5], [-5, -0.5, 3], [1.6, 1, 2.6], [1.9, -0.9, 2.4], [0.2, 0.1, 2]] as const) { const c = mesh(box(w, 0.18, 0.2), 'glow', x, x < 0 ? 1.4 : 0.84, z); c.rotation.y = z * 0.5; this.root.add(c); }
    for (let i = 0; i < 5; i++) {
      const thumb = i === 4, f = new THREE.Group(), a = mesh(lump(1.7, 1, 0.92, 3 + i), 'basalt', 0.85, 0, 0), k = new THREE.Group(), b = mesh(lump(1.5, 0.86, 0.82, 9 + i), 'basalt', 0.72, 0, 0), kn = mesh(ball(0.36, 8, 6), 'glow', 0, 0.12, 0);
      k.position.x = 1.65; k.add(b, kn); f.add(a, k); f.position.set(thumb ? 0.6 : 3.2, 0, thumb ? 2 : -1.55 + i * 1.03); if (thumb) f.rotation.y = -0.9; f.userData.k = k; this.fingers.push(f); this.root.add(f);
    }
    this.root.scale.setScalar(scale);
  }
  /** 0 open … 1 fist */
  curl(k: number): void { for (const f of this.fingers) { f.rotation.z = -k * 0.75 + 0.12; (f.userData.k as THREE.Group).rotation.z = -k * 1.1 - 0.1; } }
}
export function rocket(): { object: THREE.Group; flame: THREE.Object3D } {
  const o = new THREE.Group(); o.add(mesh(cyl(1.5, 1.7, 5.4, 20), 'cloth2', 0, 2.7), mesh(shared('nose', () => new THREE.SphereGeometry(1.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1)), 'red', 0, 5.4), mesh(cyl(1.74, 1.74, 0.5, 20), 'red', 0, 1.1), mesh(cyl(1, 1.45, 0.9, 16), 'dark', 0, -0.4));
  for (let i = 0; i < 4; i++) { const f = mesh(shared('fin', () => new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.7, -1.4), new THREE.Vector2(1.7, 0.4), new THREE.Vector2(0, 2.4)]), { depth: 0.24, bevelEnabled: false }).translate(1.4, 0.4, -0.12)), 'red'); f.rotation.y = (i * Math.PI) / 2 + Math.PI / 4; o.add(f); }
  const w = mesh(cyl(0.62, 0.62, 0.2, 20), 'brass', 0, 4, 1.42); w.rotation.x = Math.PI / 2; const g = mesh(cyl(0.44, 0.44, 0.24, 20), 'frost', 0, 4, 1.45); g.rotation.x = Math.PI / 2; o.add(w, g);
  const flame = mesh(shared('flame', () => new THREE.ConeGeometry(0.95, 3.6, 14).rotateX(Math.PI).translate(0, -1.8, 0)), 'glow', 0, -0.8); o.add(flame); return { object: o, flame };
}
export function balloon(): { object: THREE.Group; flame: THREE.Object3D } {
  const o = new THREE.Group();
  for (let i = 0; i < 12; i++) { const g = shared(`gore${i}`, () => { const s = new THREE.SphereGeometry(4.2, 4, 18, (i / 12) * Math.PI * 2, Math.PI / 6 + 0.002, 0, Math.PI * 0.86); const p = s.getAttribute('position'); for (let k = 0; k < p.count; k++) { const y = p.getY(k); if (y < 0) { const q = 1 - (y / 4.2) * (y / 4.2) * 0.18; p.setX(k, p.getX(k) * q); p.setZ(k, p.getZ(k) * q); p.setY(k, y * 1.28); } } s.computeVertexNormals(); return s; }); o.add(mesh(g, i & 1 ? 'cloth' : 'cloth2', 0, 9)); }
  o.add(mesh(box(2, 1.3, 2), 'wood', 0, 1.4), mesh(box(2.3, 0.25, 2.3), 'brass', 0, 2.1));
  for (const x of [-0.95, 0.95]) for (const z of [-0.95, 0.95]) o.add(mesh(cyl(0.05, 0.05, 2.8, 6), 'dark', x, 3.4, z));
  const flame = mesh(shared('bflame', () => new THREE.ConeGeometry(0.35, 1.4, 10)), 'glow', 0, 3.4); o.add(flame); return { object: o, flame };
}
/** The rope or chain that hangs below, with a handle ring at the end (y = 0). */
export function tail(len: number): THREE.Group {
  const o = new THREE.Group(); o.add(mesh(cyl(0.09, 0.09, len, 8), 'iron', 0, len / 2 + 0.55)); const r = mesh(shared('handle', () => new THREE.TorusGeometry(0.62, 0.13, 8, 24)), 'brass'); o.add(r); return o;
}
export function rod(len: number, r = 0.1): THREE.Mesh { return mesh(cyl(r, r, len, 6), 'iron'); }
export { box as boxGeo, cyl as cylGeo, ball as ballGeo };
