// Little fires: torch tops and burning blocks. One instanced draw call, the shader does the flicker.
import * as THREE from 'three';
import type { VoxelUniforms } from './material';

const MAX = 320;
const VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
attribute vec4 iPos; attribute float iSeed; uniform float uTime; varying vec2 vUv2; varying float vSeed;
void main() {
  vUv2 = uv; vSeed = iSeed; vec3 to = cameraPosition - iPos.xyz; to.y = 0.0; to = normalize(to + vec3(1e-4)); vec3 r = vec3(to.z, 0.0, -to.x);
  float lean = sin(uTime * 3.1 + iSeed * 40.0) * 0.12 * uv.y; vec3 p = iPos.xyz + r * ((uv.x - 0.5) * iPos.w + lean * iPos.w) + vec3(0.0, uv.y * iPos.w * 1.7, 0.0) + to * 0.12;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
#include <common>
#include <fog_pars_fragment>
uniform sampler2D tNoise; uniform float uTime; varying vec2 vUv2; varying float vSeed;
void main() {
  vec2 p = vUv2; float n = texture(tNoise, vec2(p.x * 0.22 + vSeed, p.y * 0.2 - uTime * 0.36 + vSeed * 3.0)).r, m = texture(tNoise, vec2(p.x * 0.5 - vSeed, p.y * 0.4 - uTime * 0.75)).r;
  float x = (p.x - 0.5) * 2.0 + (n - 0.5) * 1.1 * p.y, w = mix(0.62, 0.05, pow(max(p.y, 0.0), 0.8)) * smoothstep(0.0, 0.1, p.y + 0.03);
  float body = 1.0 - smoothstep(w * 0.35, w, abs(x)), t = body * (1.25 - p.y * 1.1) + (m - 0.5) * 0.7 * p.y;
  if (t < 0.24) discard;
  vec3 c = mix(vec3(1.7, 0.2, 0.02), vec3(3.4, 1.15, 0.16), smoothstep(0.24, 0.6, t)); c = mix(c, vec3(5.0, 3.4, 1.4), smoothstep(0.65, 1.1, t));
  gl_FragColor = vec4(c, smoothstep(0.24, 0.4, t));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class Flames {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry(); private pos: THREE.InstancedBufferAttribute; private seed: THREE.InstancedBufferAttribute;
  /** key = block index; value = x, y, z, size */
  private all = new Map<number, [number, number, number, number]>(); private stale = true; private lx = 1e9; private lz = 1e9;
  private warm = 3;
  constructor(u: VoxelUniforms) {
    const q = new THREE.PlaneGeometry(1, 1); this.geo.index = q.index; this.geo.setAttribute('position', q.getAttribute('position')); this.geo.setAttribute('uv', q.getAttribute('uv'));
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.seed = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); this.geo.setAttribute('iPos', this.pos); this.geo.setAttribute('iSeed', this.seed); this.geo.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tNoise: u.tNoise, uTime: u.uTime }, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(this.geo, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.name = 'voxel-flames';
  }
  set(i: number, x: number, y: number, z: number, size: number): void { this.all.set(i, [x, y, z, size]); this.stale = true; }
  remove(i: number): void { if (this.all.delete(i)) this.stale = true; }
  get count(): number { return this.all.size; }
  update(cx: number, cz: number): void {
    const far = this.all.size > MAX; if (!this.stale && !(far && Math.abs(cx - this.lx) + Math.abs(cz - this.lz) > 8)) return;
    this.stale = false; this.lx = cx; this.lz = cz; let n = 0; const P = this.pos.array as Float32Array, S = this.seed.array as Float32Array;
    let r = far ? 48 : 1e9; r *= r;
    for (const [i, f] of this.all) { if (n >= MAX) break; if ((f[0] - cx) ** 2 + (f[2] - cz) ** 2 > r) continue; P.set(f, n * 4); S[n++] = ((i * 7919) % 1013) / 1013; }
    this.geo.instanceCount = n; this.mesh.visible = n > 0 || this.warm-- > 0; this.pos.needsUpdate = true; this.seed.needsUpdate = true;
  }
  dispose(): void { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
