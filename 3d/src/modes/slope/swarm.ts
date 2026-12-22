// Many copies of one thing in one draw call, refilled every frame or every chunk. Nothing is allocated after the start.
import * as THREE from 'three';
import type { Spot, V3 } from './track';

export class Swarm {
  readonly mesh: THREE.InstancedMesh; n = 0; private readonly a: Float32Array; private last = -1;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], readonly cap: number, o: { cast?: boolean; receive?: boolean; colors?: boolean } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat as THREE.Material, cap); this.a = this.mesh.instanceMatrix.array as Float32Array; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (o.colors) { this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3); this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage); }
    this.mesh.frustumCulled = false; this.mesh.castShadow = o.cast ?? true; this.mesh.receiveShadow = o.receive ?? true; this.mesh.matrixAutoUpdate = false; this.mesh.count = 0; parent.add(this.mesh);
  }
  begin(): void { this.n = 0; }
  /** Place, the three axes and a size for each. */
  put(x: number, y: number, z: number, ax: V3, ay: V3, az: V3, sx = 1, sy = sx, sz = sx): number {
    if (this.n >= this.cap) return -1; const a = this.a, o = this.n * 16;
    a[o] = ax.x * sx; a[o + 1] = ax.y * sx; a[o + 2] = ax.z * sx; a[o + 4] = ay.x * sy; a[o + 5] = ay.y * sy; a[o + 6] = ay.z * sy; a[o + 8] = az.x * sz; a[o + 9] = az.y * sz; a[o + 10] = az.z * sz; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1;
    return this.n++;
  }
  /** Upright, turned by `yaw`, maybe leaning a little. */
  stand(x: number, y: number, z: number, yaw: number, sx = 1, sy = sx, sz = sx, lean = 0): number {
    const s = Math.sin(yaw), c = Math.cos(yaw), l = Math.sin(lean), k = Math.cos(lean); X.x = c; X.y = 0; X.z = -s; Y.x = s * l; Y.y = k; Y.z = c * l; Z.x = s * k; Z.y = -l; Z.z = c * k; return this.put(x, y, z, X, Y, Z, sx, sy, sz);
  }
  matrix(m: THREE.Matrix4): number { if (this.n >= this.cap) return -1; m.toArray(this.a, this.n * 16); return this.n++; }
  color(i: number, r: number, g: number, b: number): void { if (i < 0) return; const c = this.mesh.instanceColor!.array; c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; }
  end(): void {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (!this.n && !this.last) return; this.last = this.n;
    const m = this.mesh.instanceMatrix; m.clearUpdateRanges(); m.addUpdateRange(0, this.n * 16); m.needsUpdate = true; const c = this.mesh.instanceColor; if (c) { c.clearUpdateRanges(); c.addUpdateRange(0, this.n * 3); c.needsUpdate = true; }
  }
}
const X: V3 = { x: 1, y: 0, z: 0 }, Y: V3 = { x: 0, y: 1, z: 0 }, Z: V3 = { x: 0, y: 0, z: 1 };
export const v3 = (): V3 => ({ x: 0, y: 0, z: 0 });
/** Axes of a model standing on the road: x = left of the rider, y = off the surface tilted by `a`, z = downhill. */
export interface Axes { x: V3; y: V3; z: V3 }
export const axes = (): Axes => ({ x: v3(), y: v3(), z: v3() });
export function frame(q: Spot, a: number, yaw: number, o: Axes): Axes {
  const s = Math.sin(a), c = Math.cos(a), lx = -(q.rx * c + q.ux * s), ly = -(q.ry * c + q.uy * s), lz = -(q.rz * c + q.uz * s), sy = Math.sin(yaw), cy = Math.cos(yaw);
  o.y.x = q.ux * c - q.rx * s; o.y.y = q.uy * c - q.ry * s; o.y.z = q.uz * c - q.rz * s;
  o.x.x = lx * cy - q.tx * sy; o.x.y = ly * cy - q.ty * sy; o.x.z = lz * cy - q.tz * sy; o.z.x = q.tx * cy + lx * sy; o.z.y = q.ty * cy + ly * sy; o.z.z = q.tz * cy + lz * sy; return o;
}
/** Turn two axes round the third: spin about x (rolling), y (turning) or z (swinging). */
export function spin(o: Axes, about: 'x' | 'y' | 'z', t: number): Axes {
  const [a, b] = about === 'x' ? [o.y, o.z] : about === 'y' ? [o.z, o.x] : [o.x, o.y], s = Math.sin(t), c = Math.cos(t);
  const ax = a.x * c + b.x * s, ay = a.y * c + b.y * s, az = a.z * c + b.z * s; b.x = b.x * c - a.x * s; b.y = b.y * c - a.y * s; b.z = b.z * c - a.z * s; a.x = ax; a.y = ay; a.z = az; return o;
}
