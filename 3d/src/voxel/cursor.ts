// What the player's hands show: a glowing frame on the aimed block, cracks while digging, a ghost of the block to place.
import * as THREE from 'three';
import { meshSolid, P, PADDED } from './mesher';
import type { VoxelMaterials } from './material';

const FRAME_VERT = /* glsl */`varying vec3 vL; varying vec3 vNo; void main() { vL = position + 0.5; vNo = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAME_FRAG = /* glsl */`
uniform float uTime; uniform vec3 uColor; varying vec3 vL; varying vec3 vNo;
void main() {
  vec3 d = min(vL, 1.0 - vL) + abs(vNo) * 9.0; float e = min(d.x, min(d.y, d.z)), w = fwidth(e);
  float line = 1.0 - smoothstep(0.02, 0.02 + w * 1.5 + 0.006, e), soft = (1.0 - smoothstep(0.0, 0.14, e)) * 0.28, a = max(line, soft) * (0.82 + 0.18 * sin(uTime * 4.0));
  gl_FragColor = vec4(uColor * (line > 0.5 ? 1.5 : 1.0), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const CRACK_FRAG = /* glsl */`
uniform float uProgress; uniform float uSeed; varying vec3 vL; varying vec3 vNo;
vec2 h2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p + uSeed) * 43758.5453); }
float cracks(vec2 p) { vec2 n = floor(p), f = p - n; float a = 9.0, b = 9.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), o = h2(n + g); float d = length(g + o - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a; }
void main() {
  vec2 p = abs(vNo.x) > 0.5 ? vL.zy : abs(vNo.y) > 0.5 ? vL.xz : vL.xy; float r = length(p - 0.5) * 1.25, reach = uProgress * 1.35 + 0.1, grow = 1.0 - smoothstep(reach - 0.25, reach, r);
  float c = cracks(p * 3.2 + floor(vNo.xy * 7.0) + vNo.z * 3.0), fine = cracks(p * 7.0 + 5.0), w = 0.02 + 0.07 * uProgress;
  float k = 1.0 - smoothstep(w * 0.4, w, c), k2 = (1.0 - smoothstep(w * 0.3, w * 0.8, fine)) * smoothstep(0.35, 0.8, uProgress) * 0.8; float a = max(k, k2) * grow;
  float lit = (1.0 - smoothstep(w, w * 1.9, c)) * grow * (1.0 - k) * 0.35;
  if (a + lit < 0.03) discard; gl_FragColor = vec4(mix(vec3(1.0, 0.95, 0.85), vec3(0.02, 0.015, 0.015), a / (a + lit)), max(a * 0.92, lit));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class BlockCursor {
  readonly group = new THREE.Group();
  private frame: THREE.Mesh; private crack: THREE.Mesh; private ghosts = new Map<number, THREE.BufferGeometry>(); private ghost: THREE.Mesh;
  private frameMat: THREE.ShaderMaterial; private crackMat: THREE.ShaderMaterial; private pop = 0; private warm = 4;
  constructor(private mats: VoxelMaterials) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.frameMat = new THREE.ShaderMaterial({ vertexShader: FRAME_VERT, fragmentShader: FRAME_FRAG, uniforms: { uTime: mats.uniforms.uTime, uColor: { value: new THREE.Color(1, 0.96, 0.86) } }, transparent: true, depthWrite: false });
    this.crackMat = new THREE.ShaderMaterial({ vertexShader: FRAME_VERT, fragmentShader: CRACK_FRAG, uniforms: { uProgress: { value: 0 }, uSeed: { value: 0 } }, transparent: true, depthWrite: false });
    this.frame = new THREE.Mesh(box, this.frameMat); this.crack = new THREE.Mesh(box, this.crackMat); this.ghost = new THREE.Mesh(this.geometry(1), mats.ghost); this.ghost.frustumCulled = false;
    this.frame.scale.setScalar(1.006); this.crack.scale.setScalar(1.003); this.frame.renderOrder = 7; this.crack.renderOrder = 6; this.ghost.renderOrder = 7;
    for (const m of [this.frame, this.crack, this.ghost]) { m.position.y = -999; m.frustumCulled = false; this.group.add(m); } // drawn out of sight for a few frames so that the shaders are ready
    this.group.name = 'voxel-cursor';
  }
  /** Frame the block at (x, y, z); progress 0..1 draws cracks. */
  aim(x: number, y: number, z: number, progress = 0): void {
    this.frame.visible = true; this.frame.position.set(x + 0.5, y + 0.5, z + 0.5); this.crack.visible = progress > 0.01;
    if (this.crack.visible) { this.crack.position.copy(this.frame.position); this.crackMat.uniforms.uProgress.value = progress; this.crackMat.uniforms.uSeed.value = (x * 3 + y * 7 + z * 13) % 17; }
  }
  clearAim(): void { this.frame.visible = this.crack.visible = false; }
  /** Show where block `id` would go. ok = false paints it red. */
  preview(id: number, x: number, y: number, z: number, ok = true): void {
    const g = this.geometry(id);
    if (this.ghost.position.x !== x || this.ghost.position.y !== y || this.ghost.position.z !== z || !this.ghost.visible) this.pop = 0.12;
    this.ghost.geometry = g; this.ghost.position.set(x, y, z); this.ghost.visible = true; const u = this.mats.ghost.uniforms; (u.uTint.value as THREE.Color).setRGB(...(ok ? [0.92, 1.02, 0.95] : [1.3, 0.25, 0.2]) as [number, number, number]); u.uOpacity.value = 0.74;
  }
  private geometry(id: number): THREE.BufferGeometry { let g = this.ghosts.get(id); if (!g) { g = blockGeometry(id); this.ghosts.set(id, g); } return g; }
  /** Build the ghosts of these blocks ahead of time (the inventory of the mode). */
  prepare(ids: readonly number[]): void { for (const id of ids) this.geometry(id); }
  clearPreview(): void { this.ghost.visible = false; }
  update(dt: number): void { if (this.warm > 0 && --this.warm === 0) for (const m of [this.frame, this.crack, this.ghost]) if (m.position.y === -999) m.visible = false; if (this.pop > 0) this.pop = Math.max(0, this.pop - dt); }
  dispose(): void { this.frame.geometry.dispose(); this.frameMat.dispose(); this.crackMat.dispose(); for (const g of this.ghosts.values()) g.dispose(); }
}
/** Geometry of one single block in terrain format, for ghosts and icons. */
export function blockGeometry(id: number): THREE.BufferGeometry {
  const b = new Uint8Array(PADDED); b[1 + P + P * P] = id; const m = meshSolid(b, false), data = m.opaque.length ? m.opaque : m.cutout.length ? m.cutout : m.translucent, q = data.length / 12, ix: number[] = [];
  for (let i = 0; i < q; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('data', new THREE.BufferAttribute(data, 3)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), 1); return g;
}
