// Soft light spots for lanterns, fairy lights, torches and windows: a real light costs every pixel on screen, these cost
// one draw call for all of them together.
import * as THREE from 'three';
import { GLSL_DEPTH, GLSL_ENV, depthRefs, envRefs, grabDepth } from './shared';

export interface GlowOptions {
  /** Brightness, default 1. Around 2 the middle starts to bloom. */
  power?: number;
  /** 0..1: how deep it dims from time to time, every point in its own rhythm. Default 0. */
  twinkle?: number;
  /** Rhythm: 1 = fairy lights (default), about 6 = a flame. */
  speed?: number;
}
const VERT = /* glsl */`
attribute vec4 a0, a1; attribute vec3 a2; uniform float elTime; varying vec2 vQ; varying vec3 vC; varying float vZ; varying float vSoft; varying vec3 vTo;
void main() {
  // a0: place, radius · a1: colour, dimming · a2: rhythm, phase, on
  float t = elTime * a2.x + a2.y * 40.0; float n = 0.5 + 0.5 * sin(t) * sin(t * 0.73 + 1.7); n = mix(n, 0.5 + 0.5 * sin(t * 2.9 + 0.6), 0.35);
  vec4 mv = viewMatrix * vec4(a0.xyz, 1.0); float z = -mv.z, s = a0.w; vTo = a0.xyz - cameraPosition;
  float s2 = max(s, z * 0.0035); float k = (s * s) / (s2 * s2); // far away: never smaller than a pixel or two, only fainter
  vC = a1.rgb * a2.z * (1.0 - a1.w * n) * sqrt(k) * smoothstep(s * 0.35, s * 1.6 + 0.4, z);
  if (a2.z <= 0.0 || z < 0.05) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  mv.xyz *= max(1.0 - s * 0.45 / max(z, 0.01), 0.3); // a little towards the eye, so the lamp itself does not cut it
  s2 *= -mv.z / z; mv.xy += position.xy * s2; vZ = -mv.z; vSoft = 1.0 / max(s * 0.5, 0.05); vQ = position.xy; gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */`
${GLSL_ENV}${GLSL_DEPTH} varying vec2 vQ; varying vec3 vC; varying float vZ; varying float vSoft; varying vec3 vTo;
void main() {
  float r = dot(vQ, vQ); if (r > 1.0) discard;
  float e = 1.0 - r; float a = e * e * (0.10 + 0.32 * exp(-r * 9.0) + 1.3 * exp(-r * 90.0));
  if (elDepthOn > 0.5) a *= clamp((elSceneZ() - vZ) * vSoft, 0.0, 1.0);
  float d = length(vTo); vec3 c = vC * a * mix(1.0, exp(-elFogP.x * elFogP.x * d * d), elFogP.z);
  #ifdef TONE_MAPPING
  c = toneMapping(c * 0.45); // blended on screen after the curve here, so it adds up faster
  #endif
  gl_FragColor = linearToOutputTexel(vec4(c, 1.0));
}`;
const S = 11;

/** One group of light spots. Change `power` or move points at any time; `remove()` when done. */
export class Glows {
  constructor(private readonly f: GlowField, readonly first: number, readonly count: number, private p: number) {}
  get power(): number { return this.p; }
  set power(v: number) { if (v !== this.p) { this.p = v; this.f.power(this.first, this.count, v); } }
  move(i: number, to: THREE.Vector3): void { this.f.move(this.first + i, to); }
  remove(): void { this.f.power(this.first, this.count, 0); }
}
export class GlowField {
  private data = new Float32Array(0); private n = 0; private mesh: THREE.Mesh | null = null; private buf: THREE.InstancedInterleavedBuffer | null = null;
  constructor(private readonly scene: THREE.Scene) {}
  add(points: readonly THREE.Vector3[], color: THREE.ColorRepresentation | readonly THREE.ColorRepresentation[], size: number, o: GlowOptions = {}): Glows {
    const first = this.n, list = Array.isArray(color) ? (color as THREE.ColorRepresentation[]) : [color as THREE.ColorRepresentation], cols = list.map((c) => new THREE.Color(c)); this.n += points.length;
    if (this.n * S > this.data.length) { const d = new Float32Array(Math.max(64, Math.ceil(this.n * 1.5)) * S); d.set(this.data); this.data = d; this.build(); }
    points.forEach((p, i) => { const c = cols[i % cols.length], j = (first + i) * S; this.data.set([p.x, p.y, p.z, size, c.r * 2, c.g * 2, c.b * 2, o.twinkle ?? 0, (o.speed ?? 1) * (0.8 + 0.4 * Math.random()), Math.random(), o.power ?? 1], j); });
    this.touch(); return new Glows(this, first, points.length, o.power ?? 1);
  }
  power(first: number, n: number, v: number): void { for (let i = first; i < first + n; i++) this.data[i * S + 10] = v; this.touch(); }
  move(i: number, p: THREE.Vector3): void { const j = i * S; this.data[j] = p.x; this.data[j + 1] = p.y; this.data[j + 2] = p.z; this.touch(); }
  private touch(): void { if (this.buf) this.buf.needsUpdate = true; if (this.mesh) (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.n; }
  private build(): void {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const b = (this.buf = new THREE.InstancedInterleavedBuffer(this.data, S, 1)); b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('a0', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('a1', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.setAttribute('a2', new THREE.InterleavedBufferAttribute(b, 3, 8));
    if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.geometry = g; return; }
    const m = new THREE.ShaderMaterial({ name: 'glows', vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...envRefs(), ...depthRefs() }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.mesh = new THREE.Mesh(g, m); this.mesh.name = 'glows'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 22; this.mesh.onBeforeRender = (r) => grabDepth(r); this.scene.add(this.mesh);
  }
  dispose(): void { if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh = null; } this.n = 0; this.data = new Float32Array(0); }
}
