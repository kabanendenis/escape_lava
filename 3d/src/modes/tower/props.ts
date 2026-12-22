// Shapes KayKit does not have: gears, a clock face, a fan, a rocket and a balloon.
// Geometry and materials are made once and shared.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchMaterial } from '../../fx/materials';

const cache = new Map<string, THREE.Material>();
export type MatName = 'iron' | 'brass' | 'dark' | 'wood' | 'white' | 'red' | 'ice' | 'glow' | 'lava' | 'basalt' | 'ink' | 'cloth' | 'cloth2' | 'air' | 'warm' | 'frost' | 'mushroom' | 'dots' | 'gem';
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

/** One mesh per material instead of one per part. Only direct children that never move; with a key the result is shared by all copies. */
export function fuse<T extends THREE.Object3D>(o: T, key: string | null, keep: THREE.Object3D[] = []): T {
  const by = new Map<THREE.Material, THREE.Mesh[]>(); for (const c of o.children) if ((c as THREE.Mesh).isMesh && !keep.includes(c)) { const m = c as THREE.Mesh, k = m.material as THREE.Material; (by.get(k) ?? by.set(k, []).get(k)!).push(m); }
  for (const [k, list] of by) {
    if (list.length < 2) continue; const make = (): THREE.BufferGeometry => mergeGeometries(list.map((m) => { m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); return g; }));
    const one = new THREE.Mesh(key ? shared(`fuse:${key}:${k.name}`, make) : make(), k); one.castShadow = list[0].castShadow; one.receiveShadow = list[0].receiveShadow; for (const m of list) o.remove(m); o.add(one);
  }
  return o;
}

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
  return fuse(o, `clock${r}`);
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
export function icicle(): THREE.Mesh { return mesh(shared('icicle', () => new THREE.ConeGeometry(0.75, 3.4, 7).rotateX(Math.PI).translate(0, 1.7, 0)), 'frost'); }
export function boulder(): THREE.Object3D { return mesh(shared('boulder', () => new THREE.IcosahedronGeometry(1.05, 1)), 'basalt'); }
export function mushroom(): THREE.Object3D {
  const o = new THREE.Group(), cap = mesh(shared('cap', () => new THREE.SphereGeometry(1.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.62, 1)), 'mushroom'); o.add(cap, mesh(cyl(0.5, 0.75, 1.3), 'dots', 0, -0.6));
  for (let i = 0; i < 6; i++) { const a = i * 1.05, d = mesh(ball(0.2, 8, 6), 'dots', Math.cos(a) * 1.05, 0.62, Math.sin(a) * 1.05); d.scale.y = 0.5; o.add(d); } return fuse(o, 'mushroom');
}
/** Ship deck, 4 wide and 6 long, top at y = 0. */
export function ship(): THREE.Object3D {
  const o = new THREE.Group(); o.add(mesh(box(4, 0.5, 6), 'wood', 0, -0.25), mesh(box(2.8, 0.9, 5), 'wood', 0, -0.9));
  for (const s of [-1, 1]) { o.add(mesh(box(0.3, 0.4, 6.4), 'brass', s * 1.95, -0.32)); const bow = mesh(cyl(0.12, 0.5, 2.4, 8), 'brass', 0, -0.1, s * 3.5); bow.rotation.x = s * 0.6; o.add(bow); }
  return fuse(o, 'ship');
}
export function chandelier(r: number): THREE.Object3D {
  const o = new THREE.Group(); o.add(mesh(cyl(r, r * 0.8, 0.6, 20), 'wood', 0, -0.3), mesh(shared(`cring${r}`, () => new THREE.TorusGeometry(r, 0.2, 8, 28).rotateX(Math.PI / 2)), 'iron', 0, -0.2));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, x = Math.cos(a) * (r + 0.25), z = Math.sin(a) * (r + 0.25); o.add(mesh(cyl(0.14, 0.14, 0.7, 8), 'white', x, 0.1, z), mesh(ball(0.17, 8, 6), 'glow', x, 0.6, z)); }
  return fuse(o, `chandelier${r}`);
}
export function log(len: number, r: number): THREE.Mesh { return mesh(shared(`log${len},${r}`, () => { const g = new THREE.CylinderGeometry(r, r, len, 10, 1).rotateZ(Math.PI / 2); return g.toNonIndexed() as THREE.BufferGeometry; }), 'wood'); }

export function rocket(): { object: THREE.Group; flame: THREE.Object3D } {
  const o = new THREE.Group(); o.add(mesh(cyl(1.5, 1.7, 5.4, 20), 'cloth2', 0, 2.7), mesh(shared('nose', () => new THREE.SphereGeometry(1.5, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1)), 'red', 0, 5.4), mesh(cyl(1.74, 1.74, 0.5, 20), 'red', 0, 1.1), mesh(cyl(1, 1.45, 0.9, 16), 'dark', 0, -0.4));
  for (let i = 0; i < 4; i++) { const f = mesh(shared('fin', () => new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.7, -1.4), new THREE.Vector2(1.7, 0.4), new THREE.Vector2(0, 2.4)]), { depth: 0.24, bevelEnabled: false }).translate(1.4, 0.4, -0.12)), 'red'); f.rotation.y = (i * Math.PI) / 2 + Math.PI / 4; o.add(f); }
  const w = mesh(cyl(0.62, 0.62, 0.2, 20), 'brass', 0, 4, 1.42); w.rotation.x = Math.PI / 2; const g = mesh(cyl(0.44, 0.44, 0.24, 20), 'frost', 0, 4, 1.45); g.rotation.x = Math.PI / 2; o.add(w, g);
  const flame = mesh(shared('flame', () => new THREE.ConeGeometry(0.95, 3.6, 14).rotateX(Math.PI).translate(0, -1.8, 0)), 'glow', 0, -0.8); o.add(flame); return { object: fuse(o, 'rocket', [flame]), flame };
}
export function balloon(): { object: THREE.Group; flame: THREE.Object3D } {
  const o = new THREE.Group();
  for (let i = 0; i < 12; i++) { const g = shared(`gore${i}`, () => { const s = new THREE.SphereGeometry(4.2, 4, 18, (i / 12) * Math.PI * 2, Math.PI / 6 + 0.002, 0, Math.PI * 0.86); const p = s.getAttribute('position'); for (let k = 0; k < p.count; k++) { const y = p.getY(k); if (y < 0) { const q = 1 - (y / 4.2) * (y / 4.2) * 0.18; p.setX(k, p.getX(k) * q); p.setZ(k, p.getZ(k) * q); p.setY(k, y * 1.28); } } s.computeVertexNormals(); return s; }); o.add(mesh(g, i & 1 ? 'cloth' : 'cloth2', 0, 9)); }
  o.add(mesh(box(2, 1.3, 2), 'wood', 0, 1.4), mesh(box(2.3, 0.25, 2.3), 'brass', 0, 2.1));
  for (const x of [-0.95, 0.95]) for (const z of [-0.95, 0.95]) o.add(mesh(cyl(0.05, 0.05, 2.8, 6), 'dark', x, 3.4, z));
  const flame = mesh(shared('bflame', () => new THREE.ConeGeometry(0.35, 1.4, 10)), 'glow', 0, 3.4); o.add(flame); return { object: fuse(o, 'balloon', [flame]), flame };
}
/** The rope or chain that hangs below, with a handle ring at the end (y = 0). */
export function tail(len: number): THREE.Group {
  const o = new THREE.Group(); o.add(mesh(cyl(0.09, 0.09, len, 8), 'iron', 0, len / 2 + 0.55)); const r = mesh(shared('handle', () => new THREE.TorusGeometry(0.62, 0.13, 8, 24)), 'brass'); o.add(r); return o;
}
export function rod(len: number, r = 0.1): THREE.Mesh { return mesh(cyl(r, r, len, 6), 'iron'); }
export { box as boxGeo, cyl as cylGeo, ball as ballGeo };
