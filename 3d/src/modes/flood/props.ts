// Things that are not blocks: the airship with fairy lights, the red balloon, the pickaxe drawn pixel by pixel.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ctx } from '../../core/types';
import { patchMaterial } from '../../fx/materials';
import { HEADLESS } from './body';

const C = new THREE.Color();
/** Gives a geometry one colour, so that many parts share one material and one draw call. */
export function paint(g: THREE.BufferGeometry, hex: string | number, shade = 0): THREE.BufferGeometry {
  if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); const n = g.getAttribute('position').count, a = new Float32Array(n * 3), nor = g.getAttribute('normal'); C.set(hex);
  for (let i = 0; i < n; i++) { const k = 1 - shade * (0.5 - nor.getY(i) * 0.5); a[i * 3] = C.r * k; a[i * 3 + 1] = C.g * k; a[i * 3 + 2] = C.b * k; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
export const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string | number): THREE.BufferGeometry => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
export const merged = (parts: THREE.BufferGeometry[], o: THREE.MeshStandardMaterialParameters = {}): THREE.Mesh => { const m = new THREE.Mesh(mergeGeometries(parts), patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...o }))); m.castShadow = m.receiveShadow = true; for (const p of parts) p.dispose(); return m; };

/** A wooden ship under a striped balloon; bow towards +x. */
export class Airship {
  readonly group = new THREE.Group(); private readonly lift = { y: 0, v: 0 }; private t = 0; private prop: THREE.Object3D | null = null; readonly at: THREE.Vector3;
  /** How full the balloon is, when it is a separate thing. */ inflate = 1; private bag: THREE.Object3D | null = null;
  constructor(ctx: Ctx, at: THREE.Vector3, readonly scale = 1, flat = false) {
    this.at = at.clone(); if (HEADLESS) return;
    const p: THREE.BufferGeometry[] = [], up: THREE.BufferGeometry[] = flat ? [] : p, wood = ['#a86f3c', '#96602f', '#b57c46'];
    for (let y = 0; y < 5; y++) { const k = Math.sin((y + 1.2) / 6.2 * Math.PI / 2), half = 5.6 * (0.62 + 0.38 * k), wide = 2.5 * k; for (let i = 0; i < 9; i++) { const x = -half + (i + 0.5) * half * 2 / 9, e = Math.abs(i - 4) / 4, w = wide * (1 - e * e * 0.55); p.push(box(half * 2 / 9 + 0.02, 0.52, w * 2, x, 0.5 + y * 0.5, 0, wood[(y + i) % 3])); } }
    for (const z of [-1, 1]) for (let i = 0; i < 9; i++) { const x = -5.2 + i * 1.3, e = Math.abs(i - 4) / 4, w = 2.42 * (1 - e * e * 0.5); p.push(box(0.16, 1, 0.16, x, 3.3, z * w, '#7a4a24'), box(1.36, 0.16, 0.2, x, 3.8, z * w, '#e2b13c')); }
    p.push(box(1.7, 1.5, 2.6, -4, 3.7, 0, '#8c5a30'), box(2, 0.25, 3, -4, 4.55, 0, '#c4452f'), box(0.2, 0.9, 1.1, -3.12, 3.8, 0, '#ffd98a'));
    for (const [x, z] of [[-3.8, 1.6], [-3.8, -1.6], [3.8, 1.5], [3.8, -1.5], [0, 2.2], [0, -2.2]]) { const g = new THREE.CylinderGeometry(0.05, 0.05, 5.4, 5); g.rotateX(z * 0.05).translate(x * 0.94, 6.1, z * 0.92); up.push(paint(g, '#d8c39a')); }
    const S = 14, ball = new THREE.SphereGeometry(1, S * 2, 12); { const g = ball.toNonIndexed(); g.deleteAttribute('uv'); const pos = g.getAttribute('position'), col = new Float32Array(pos.count * 3); for (let i = 0; i < pos.count; i += 3) { const a = Math.atan2(pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2), pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)); C.set(Math.floor((a / (Math.PI * 2) + 1) * 12) % 2 ? '#d8392c' : '#fff3e0'); for (let k = 0; k < 3; k++) C.toArray(col, (i + k) * 3); } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.scale(7.6, 3.5, 3.5).translate(0, 11.4, 0); up.push(g); ball.dispose(); }
    for (const [y, z, a] of [[11.4, 0, 0], [11.4, 0, Math.PI / 2]]) up.push(paint(new THREE.BoxGeometry(2.4, 0.22, 5.4).rotateX(a).translate(-7, y, z), '#2f8f86'));
    const hull = merged(p); this.group.add(hull); if (flat) { for (const g of up) g.translate(0, -3.8, 0); const b = merged(up); b.position.y = 3.8; this.group.add(b); this.bag = b; }
    const pr = merged([box(0.15, 3, 0.42, 0, 0, 0, '#e2b13c'), box(0.15, 0.42, 3, 0, 0, 0, '#e2b13c'), box(0.5, 0.5, 0.5, 0.1, 0, 0, '#5a3a22')]); pr.position.set(-6.1, 2.4, 0); this.group.add(pr); this.prop = pr;
    this.group.scale.setScalar(scale); this.group.position.copy(at); ctx.scene.add(this.group);
    if (flat) return;
    const lamps: THREE.Vector3[] = []; for (const z of [-1, 1]) for (let i = 0; i <= 12; i++) { const t = i / 12; lamps.push(new THREE.Vector3(-5.4 + t * 10.8, 5.4 - Math.sin((t * 3 % 1) * Math.PI) * 0.7, z * (2.3 - Math.abs(t - 0.5) * 1.4)).multiplyScalar(scale).add(at)); }
    this.lights = ctx.fx.glows(lamps, ['#ffd27a', '#ff7a5a', '#7ae0d0', '#ffe9a0'], 0.55);
  }
  private lights: { remove?(): void } | null = null;
  /** Fixed step: only matters for take-off. */
  update(_dt: number): void { /* everything it does is drawing */ }
  /** `fly`: rises slowly. */
  draw(dt: number, fly: boolean): void {
    this.t += dt; if (this.bag) { const k = this.inflate, w = 1 + Math.sin(this.t * 2.3) * 0.03 * (1 - k); this.bag.scale.set((0.35 + 0.65 * k) * w, Math.max(0.03, k * k * (3 - 2 * k)), (0.3 + 0.7 * k) * w); }
    if (fly) { if (this.lift.y === 0) this.lights?.remove?.(); this.lift.v = Math.min(3.4, this.lift.v + dt * 0.9); this.lift.y += this.lift.v * dt; }
    this.group.position.set(this.at.x + this.lift.y * 0.25, this.at.y + 0.35 + Math.sin(this.t * 0.9) * 0.18 + this.lift.y, this.at.z); this.group.rotation.set(Math.sin(this.t * 0.6) * 0.012, 0, Math.sin(this.t * 0.8 + 1) * 0.016); if (this.prop) this.prop.rotation.x += dt * (fly ? 16 : 1.6);
  }
  /** A place on deck, moving with the ship. */
  deck(k: number, out: THREE.Vector3): THREE.Vector3 { return out.set(this.at.x + (k * 1.7 - 0.6) * this.scale + this.lift.y * 0.25, this.at.y + 0.35 + Math.sin(this.t * 0.9) * 0.18 + this.lift.y + 2.72 * this.scale, this.at.z + (k & 1 ? -0.5 : 0.5) * this.scale); }
  get height(): number { return this.lift.y; }
  dispose(): void { this.group.removeFromParent(); this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); }
}

/** A round red balloon on a string, tied to a head. */
export function balloonMesh(): THREE.Mesh {
  const g = new THREE.SphereGeometry(0.95, 18, 14); g.scale(1, 1.18, 1).translate(0, 4.6, 0); const k = new THREE.ConeGeometry(0.18, 0.3, 8).translate(0, 3.4, 0), st = new THREE.CylinderGeometry(0.025, 0.025, 1.9, 4).translate(0, 2.4, 0); return merged([paint(g, '#e0392b'), paint(k, '#b82a1e'), paint(st, '#f4ead6')], { roughness: 0.35 });
}
const PICK = [
  '....####....', '...#CCCC#...', '....###CCH#.', '.......#CCC#', '......#WCCC#', '.....#WD##C#', '....#WD#.#C#', '...#WD#..#C#', '..#WD#...#C#', '.#WD#.....#.', '#WD#........', '.##.........',
];
const COLOR: Record<string, string> = { '#': '#1f1a1c', C: '#49dccb', H: '#c8fff4', W: '#b07a45', D: '#7d5230' };
/** Held in the hand at the origin, handle down. */
export function pickaxeMesh(): THREE.Mesh {
  const p: THREE.BufferGeometry[] = [], k = 0.135; PICK.forEach((row, y) => [...row].forEach((c, x) => { if (COLOR[c]) p.push(box(k, k, c === '#' ? k * 0.9 : k * 1.15, x * k, (11 - y) * k, 0, COLOR[c])); }));
  const m = merged(p, { roughness: 0.55 }); m.geometry.translate(-k * 2.2, -k * 2.2, 0); m.geometry.rotateZ(Math.PI / 4); m.geometry.rotateY(-Math.PI / 2); return m;
}
