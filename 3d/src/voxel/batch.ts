// All sections of one pass in one big vertex buffer, drawn with a single multi-draw call.
// Sections are culled per camera (also for the shadow camera). Every vertex carries the number of its section and a small
// texture holds the origins. Never use gl_VertexID for this: on Windows (Direct3D 11) Chrome adds the start of the draw
// twice, and whole sections turn up in the wrong place. The buffer is handed out in pages of 32 quads.
// Uses the renderer's own BatchedMesh path (`isBatchedMesh`), which falls back to a loop without WEBGL_multi_draw.
import * as THREE from 'three';
import { S } from './mesher';

export const PAGE = 32;
/** Words per vertex. */
const STRIDE = 3;
/** Lava keeps the section number in 10 spare bits. */
const MAX_SECTIONS = 1024;
interface Slot { page: number; pages: number; quads: number }

export function quadIndex(quads: number): THREE.BufferAttribute {
  const a = new Uint32Array(quads * 6); for (let i = 0, k = 0; i < quads; i++) { const v = i * 4; a[k++] = v; a[k++] = v + 1; a[k++] = v + 2; a[k++] = v; a[k++] = v + 2; a[k++] = v + 3; } return new THREE.BufferAttribute(a, 1);
}

export class SectionBatch extends THREE.Mesh<THREE.BufferGeometry, THREE.Material> {
  readonly isBatchedMesh = true;
  // Fields the renderer reads.
  _multiDrawStarts: Int32Array; _multiDrawCounts: Int32Array; _multiDrawCount = 0; _colorsTexture = null; _matricesTexture = null; _indirectTexture = null;
  quads = 0; drawn = 0;
  private slots: Slot[]; private free: { page: number; pages: number }[] = []; private pages: number; private data: THREE.BufferAttribute; private table: THREE.DataTexture;
  private frustum = new THREE.Frustum(); private mat4 = new THREE.Matrix4(); private box = new THREE.Box3();

  constructor(material: THREE.Material, private lava: boolean, private origins: readonly THREE.Vector3[], private order: Int32Array, private tSections: THREE.IUniform<THREE.Texture | null>, quads: number) {
    super(new THREE.BufferGeometry(), material);
    const n = origins.length; if (n > MAX_SECTIONS) throw new Error(`too many voxel sections: ${n}`); this._multiDrawStarts = new Int32Array(n); this._multiDrawCounts = new Int32Array(n); this.slots = Array.from({ length: n }, () => ({ page: 0, pages: 0, quads: 0 }));
    this.pages = Math.ceil(quads / PAGE); this.data = new THREE.BufferAttribute(new Uint32Array(this.pages * PAGE * 4 * STRIDE), STRIDE); this.table = this.makeTable(); this.free.push({ page: 0, pages: this.pages });
    this.bind(); this.frustumCulled = false; this.receiveShadow = true; this.matrixAutoUpdate = false;
  }
  private makeTable(): THREE.DataTexture {
    const o = this.origins, a = new Float32Array(o.length * 4); o.forEach((v, i) => { a[i * 4] = v.x; a[i * 4 + 1] = v.y; a[i * 4 + 2] = v.z; });
    const t = new THREE.DataTexture(a, o.length, 1, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
  }
  private bind(): void {
    const old = this.geometry, g = new THREE.BufferGeometry(); this.data.setUsage(THREE.DynamicDrawUsage); g.setAttribute('data', this.data); g.setIndex(quadIndex(this.pages * PAGE)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.geometry = g; old.dispose(); this.tSections.value = this.table;
  }
  private grow(need: number): void {
    const from = this.pages; this.pages = Math.max(this.pages + need, Math.ceil(this.pages * 1.5)); const a = new Uint32Array(this.pages * PAGE * 4 * STRIDE); a.set(this.data.array as Uint32Array); this.data = new THREE.BufferAttribute(a, STRIDE);
    this.release(from, this.pages - from); this.bind();
  }
  /** Make sure there is room for edits during play, so that the buffer does not have to grow in the middle of a fight. */
  reserve(factor: number, extra: number): void { const want = Math.ceil((this.quads * factor + extra) / PAGE); if (want > this.pages) this.grow(want - this.pages); }
  private release(page: number, pages: number): void {
    if (!pages) return; const f = this.free; let i = 0; while (i < f.length && f[i].page < page) i++; f.splice(i, 0, { page, pages });
    if (i + 1 < f.length && f[i].page + f[i].pages === f[i + 1].page) { f[i].pages += f[i + 1].pages; f.splice(i + 1, 1); } if (i > 0 && f[i - 1].page + f[i - 1].pages === f[i].page) { f[i - 1].pages += f[i].pages; f.splice(i, 1); }
  }
  private take(pages: number): number { const f = this.free; for (let i = 0; i < f.length; i++) if (f[i].pages >= pages) { const p = f[i].page; f[i].page += pages; f[i].pages -= pages; if (!f[i].pages) f.splice(i, 1); return p; } return -1; }

  /** Replace the geometry of a section. `stamp` goes to the fourth component of its table entry (lava: time of the change). The section number goes into every vertex. */
  put(section: number, src: Uint32Array, stamp = 0): void {
    const s = this.slots[section], per = STRIDE * 4, quads = src.length / per; this.quads += quads - s.quads; s.quads = quads;
    if (!quads) { this.release(s.page, s.pages); s.pages = 0; return; }
    const pages = Math.ceil(quads / PAGE);
    if (pages > s.pages || pages < s.pages >> 2) { this.release(s.page, s.pages); s.pages = pages + (pages >> 3); let p = this.take(s.pages); if (p < 0) { this.grow(s.pages); p = this.take(s.pages); } s.page = p; }
    const at = s.page * PAGE * per, a = this.data.array as Uint32Array, end = at + src.length; a.set(src, at);
    if (this.lava) for (let k = at; k < end; k += 3) a[k] = (a[k] | (section << 22)) >>> 0; else for (let k = at + 2; k < end; k += 3) a[k] = section;
    this.data.addUpdateRange(at, src.length); this.data.needsUpdate = true;
    const t = this.table.image.data as Float32Array, w = section * 4 + 3; if (t[w] !== stamp) { t[w] = stamp; this.table.needsUpdate = true; }
  }
  has(section: number): boolean { return this.slots[section].quads > 0; }

  private cull(camera: THREE.Camera): void {
    this.mat4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.mat4, camera.coordinateSystem, (camera as unknown as { reversedDepth?: boolean }).reversedDepth);
    let n = 0; for (let k = 0; k < this.order.length; k++) { const i = this.order[k], s = this.slots[i]; if (!s.quads) continue; const o = this.origins[i]; this.box.min.copy(o).addScalar(-0.5); this.box.max.copy(o).addScalar(S + 0.5); if (!this.frustum.intersectsBox(this.box)) continue; this._multiDrawStarts[n] = s.page * PAGE * 24; this._multiDrawCounts[n++] = s.quads * 6; }
    this._multiDrawCount = this.drawn = n;
  }
  override onBeforeRender = (_r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera): void => { this.cull(camera); };
  override onBeforeShadow = (_r: THREE.WebGLRenderer, _s: THREE.Object3D, _c: THREE.Camera, shadowCamera: THREE.Camera): void => { this.cull(shadowCamera); };
  override dispose(): void { this.geometry.dispose(); this.table.dispose(); }
}
