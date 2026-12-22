// Everything that flies: bursts, emitters, weather, shock rings, scorch marks and ribbons. Four draw calls for all of it.
// The CPU only writes a particle when it is born; the vertex shader moves it.
import * as THREE from 'three';
import type { QualitySettings } from '../core/types';
import { SPR, makeAtlas } from './atlas';
import { BURSTS, EMITTERS, type BurstName, type EmitterName, type Layer } from './recipes';
import { GLSL_DEPTH, GLSL_ENV, depthRefs, env, envRefs, grabDepth, lavaUniforms } from './shared';
import type { WeatherName } from './sky';
export type { BurstName, EmitterName } from './recipes';

let atlas: THREE.CanvasTexture | null = null;
const getAtlas = (): THREE.CanvasTexture => (atlas ??= makeAtlas());
const premultiplied = {
  transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, fog: false,
  blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
} as const;
const quad = (): THREE.InstancedBufferGeometry => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};
const END = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

const P_VERT = /* glsl */`
attribute vec4 a0, a1, a2, a3, a4, a5, a6; uniform float elTime; uniform vec3 elSkyColor, elSunColor, elSunDir; uniform vec3 elLavaColor; uniform float elLavaLevel, elLavaStrength, elLavaReach;
varying vec2 vUv; varying vec4 vC; varying float vAdd; varying float vZ; varying float vSoft; varying vec3 vTo; varying vec3 vUnder; varying float vLit;
void main() {
  float age = elTime - a0.w; float k = age / a1.w;
  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float dr = max(a5.y, 0.02), e = exp(-dr * age), m = (1.0 - e) / dr;
  vec3 g = vec3(0.0, a5.x, 0.0); vec3 vel = a1.xyz * e + g * m; vec3 p = a0.xyz + a1.xyz * m + g * (age - m) / dr;
  float ph = a2.z * 7.0 + a0.w * 13.0; p += a6.y * min(age, 2.0) * 0.5 * vec3(sin(age * 1.9 + ph), 0.35 * sin(age * 2.7 + ph * 1.7), cos(age * 1.6 + ph * 1.3));
  float s = mix(a2.x, a2.y, a5.w > 0.0 || a2.x > a2.y ? k : 1.0 - (1.0 - k) * (1.0 - k)); float rest = 0.0;
  if (p.y < a6.x + s * 0.5) { p.y = a6.x + s * 0.5; rest = 1.0; }
  float rot = a2.z + a2.w * (rest > 0.5 ? 0.0 : min(age, 6.0)); vec2 c = position.xy;
  vec4 mv = viewMatrix * vec4(p, 1.0); vec2 off;
  if (a5.w > 0.0 && rest < 0.5) {
    vec3 v = mat3(viewMatrix) * vel; vec3 sd = v - mv.xyz * dot(v, mv.xyz) / dot(mv.xyz, mv.xyz); float l = length(sd.xy) + 1e-4; vec2 d = sd.xy / l;
    off = d * c.y * (s + l * a5.w) + vec2(d.y, -d.x) * c.x * s;
  } else {
    // thin things (confetti, leaves, shards) tumble: one side gets narrower and wider
    float spr = a5.z; float flip = spr > 6.5 && spr < 9.5 && rest < 0.5 ? cos(age * a2.w * 0.9 + ph) : 1.0; c.x *= mix(1.0, flip, 0.85);
    off = vec2(c.x * cos(rot) - c.y * sin(rot), c.x * sin(rot) + c.y * cos(rot)) * s;
  }
  mv.xy += off; gl_Position = projectionMatrix * mv; vZ = -mv.z;
  float cell = a5.z; vec2 uv = position.xy * 0.485 + 0.5; vUv = (vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0)) + uv) / 4.0;
  float fin = a6.w > 0.0 ? smoothstep(0.0, a6.w, k) : 1.0; float al = a3.w * fin * (1.0 - smoothstep(0.55, 1.0, k) * (a4.w > 0.5 && a2.x > a2.y ? 0.55 : 1.0));
  al *= smoothstep(0.25, 1.4 + s * 0.5, vZ); // never fill the screen
  vec3 col = mix(a3.rgb, a4.rgb, k); vLit = a6.z;
  vec3 light = elSkyColor * 0.55 + elSunColor * 0.27; col *= mix(vec3(1.0), light, a6.z);
  vUnder = elLavaColor * a6.z * elLavaStrength * 0.8 * exp(-max(p.y - elLavaLevel, 0.0) / elLavaReach * 1.3) * mix(a3.rgb, a4.rgb, k);
  vC = vec4(col, al); vAdd = a4.w; vSoft = 1.0 / max(s * 0.7, 0.12); vTo = (vec4(mv.xyz, 0.0) * viewMatrix).xyz;
}`;
const P_FRAG = /* glsl */`
${GLSL_ENV}${GLSL_DEPTH} uniform sampler2D uAtlas;
varying vec2 vUv; varying vec4 vC; varying float vAdd; varying float vZ; varying float vSoft; varying vec3 vTo; varying vec3 vUnder; varying float vLit;
void main() {
  vec4 t = texture2D(uAtlas, vUv); float a = t.r * vC.a; if (a < 0.004) discard;
  if (elDepthOn > 0.5) a *= clamp((elSceneZ() - vZ) * vSoft, 0.0, 1.0);
  #ifdef EL_WEATHER
  vec3 c = vC.rgb;
  #else
  vec3 c = vC.rgb * mix(1.0, 0.45 + 0.85 * t.g, max(vLit, 0.6)) + vUnder * (1.35 - t.g);
  #endif
  // fire: the shaded side of a puff is cooler, so it goes red before it goes dark
  #ifndef EL_WEATHER
  if (vLit < 0.5 && vC.r > vC.b * 2.0) c *= mix(vec3(1.0), pow(vec3(t.g * 1.12), vec3(0.7, 2.3, 3.2)), 0.9);
  #endif
  if (vAdd < 0.99) c = mix(c, elFog(c, vTo), 1.0 - vAdd);
  #ifdef TONE_MAPPING
  c = toneMapping(c);
  #endif
  c = linearToOutputTexel(vec4(c, 1.0)).rgb;
  gl_FragColor = vec4(c * a, a * (1.0 - vAdd));
}`;

const W_VERT = /* glsl */`
attribute vec4 a0; uniform vec4 uBox; uniform vec4 uMove; uniform vec4 uKind; uniform float elTime; uniform vec3 elSkyColor, elSunColor; uniform vec3 uCol; uniform float uAmt; uniform vec2 uCell;
varying vec2 vUv; varying vec4 vC; varying float vAdd; varying float vZ; varying vec3 vTo;
void main() {
  // a box of points that wraps around whatever camera is drawing
  float t = elTime; vec3 b = uBox.xyz; float r = a0.w; vec3 p = a0.xyz * b + uMove.xyz * t * (0.6 + 0.8 * r);
  p += uMove.w * vec3(sin(t * (0.5 + r) + r * 40.0), 0.5 * sin(t * (0.7 + r * 0.6) + r * 90.0), cos(t * (0.6 + 0.7 * r) + r * 60.0));
  vec3 c = cameraPosition + (vec4(0.0, 0.0, -1.0, 0.0) * viewMatrix).xyz * b.z * 0.38; p = mod(p - c, b) - b * 0.5 + c;
  vec4 mv = viewMatrix * vec4(p, 1.0); float s = uKind.x * (0.45 + 1.1 * r * r); vZ = -mv.z; s = max(s, vZ * 0.0011);
  float an = r * 60.0 + t * (r - 0.5) * 3.0 * uKind.w; vec2 q = position.xy; q.x *= mix(1.0, cos(an * 1.7), uKind.w); q = vec2(q.x * cos(an) - q.y * sin(an), q.x * sin(an) + q.y * cos(an));
  mv.xy += q * s; gl_Position = projectionMatrix * mv;
  float d = length(p - cameraPosition); float a = smoothstep(0.6, 2.5, d) * smoothstep(b.x * 0.52, b.x * 0.34, d) * step(a0.y * 0.5 + r * 0.5, uAmt);
  float tw = uKind.z > 0.0 ? mix(1.0, smoothstep(-0.2, 0.9, sin(t * (1.0 + r * 2.0) + r * 77.0)), uKind.z) : 1.0;
  vC = vec4(uCol * mix(elSkyColor * 0.5 + elSunColor * 0.26, vec3(1.0), uKind.y), a * tw); vAdd = uKind.y; vUv = (uCell + position.xy * 0.48 + 0.5) / 4.0; vTo = p - cameraPosition;
}`;
const W_FRAG = `#define EL_WEATHER\n${P_FRAG.replace('varying vec3 vUnder; varying float vLit;', '').replace(' * vSoft', '').replace('varying float vSoft;', '')}`;

const F_VERT = /* glsl */`
attribute vec4 a0, a1, a2, a3; uniform float elTime; varying vec2 vP; varying vec4 vC; varying float vK; varying float vKind; varying float vR; varying vec3 vW;
void main() {
  float k = (elTime - a0.w) / a1.w; if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 n = a1.xyz; vec3 t = normalize(abs(n.y) > 0.9 ? cross(n, vec3(1.0, 0.0, 0.0)) : cross(n, vec3(0.0, 1.0, 0.0))); vec3 b = cross(n, t);
  float r = mix(a2.x, a2.y, 1.0 - pow(1.0 - k, 3.0)); vec2 c = position.xy; float s = sin(a2.w), q = cos(a2.w); c = vec2(c.x * q - c.y * s, c.x * s + c.y * q);
  vW = a0.xyz + (t * c.x + b * c.y) * r * 1.06 + n * 0.04; vP = position.xy * 1.06; vC = a3; vK = k; vKind = a2.z; vR = a2.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); gl_Position.z -= 0.0006 * gl_Position.w;
}`;
const F_FRAG = /* glsl */`
${GLSL_ENV} varying vec2 vP; varying vec4 vC; varying float vK; varying float vKind; varying float vR; varying vec3 vW;
void main() {
  float r = length(vP); if (r > 1.0) discard; float a; vec3 c; float add = 1.0; float n = texture2D(elNoise, vP * 0.16 + vR).a, m = texture2D(elNoise, vP * 0.35 + vR * 1.7).r;
  if (vKind < 0.5) { // shock ring: thin bright front, soft tail inside
    float w = mix(0.16, 0.035, vK); a = smoothstep(1.0, 0.975, r) * (0.75 * smoothstep(1.0 - w, 0.985, r) + 0.25 * smoothstep(0.55, 1.0, r)); a = a * a * pow(1.0 - vK, 1.3) * (0.6 + 0.8 * n); c = vC.rgb;
  } else if (vKind < 1.5) { // scorch: black star with glowing cracks that die
    float ray = n * 0.55 + m * 0.45; float ed = 0.42 + 0.62 * ray; a = smoothstep(ed, ed * 0.45, r) * 0.86; float hot = exp(-vK * 9.0) * smoothstep(0.70, 0.92, n + 0.22 * (1.0 - r)) * smoothstep(0.75, 0.1, r);
    c = vec3(0.012, 0.010, 0.010) + elHeat(hot * 0.95) / max(a, 0.2); a = max(a, hot); add = 0.0; a *= smoothstep(1.0, 0.75, vK); c = elFog(c, vW - cameraPosition);
  } else if (vKind < 2.5) { // ground dust ring
    a = smoothstep(1.0, 0.7, r + (n - 0.5) * 0.4) * smoothstep(0.35, 0.8, r) * (1.0 - vK) * 0.6; c = vC.rgb * (elSkyColor * 0.55 + elSunColor * 0.27); add = 0.0;
  } else { // aim circle: two rings and four ticks, turns slowly
    float an = atan(vP.y, vP.x) + elTime * 0.8; float w = fwidth(r) * 1.5; float r1 = smoothstep(0.05 + w, 0.05, abs(r - 0.92)), r2 = smoothstep(0.02 + w, 0.02, abs(r - 0.72)) * step(0.0, sin(an * 8.0)); a = max(r1, r2 * 0.8) + 0.10 * smoothstep(1.0, 0.0, r);
    a *= min(vK * 12.0, 1.0) * smoothstep(1.0, 0.85, vK); c = vC.rgb;
  }
  a *= vC.a;
  #ifdef TONE_MAPPING
  c = toneMapping(c);
  #endif
  c = linearToOutputTexel(vec4(c, 1.0)).rgb; gl_FragColor = vec4(c * a, a * (1.0 - add));
}`;

const T_VERT = /* glsl */`
attribute vec4 a0; attribute vec4 a1; attribute vec3 a2; uniform float elTime; varying vec4 vC; varying vec2 vQ; varying float vAdd;
void main() {
  // a0: point, birth · a1: colour, life · a2: middle of the pair
  float k = (elTime - a0.w) / max(abs(a1.w), 0.001); float dead = step(1.0, k); float kk = clamp(k, 0.0, 1.0);
  vec3 p = mix(a0.xyz, a2, kk * kk * 0.85); vC = vec4(a1.rgb, 1.0 - kk); vAdd = step(0.0, a1.w); vQ = uv; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (dead > 0.5) vC.a = 0.0;
}`;
const T_FRAG = /* glsl */`
varying vec4 vC; varying vec2 vQ; varying float vAdd;
void main() {
  float e = abs(vQ.x * 2.0 - 1.0); float a = vC.a * vC.a * (1.0 - e * e * 0.85); if (a < 0.004) discard;
  vec3 c = mix(vC.rgb, vC.rgb * 1.5 + 0.25 * max(vC.r, max(vC.g, vC.b)), vC.a * vC.a * vC.a * (1.0 - e));
  #ifdef TONE_MAPPING
  c = toneMapping(c);
  #endif
  c = linearToOutputTexel(vec4(c, 1.0)).rgb; gl_FragColor = vec4(c * a, a * (1.0 - vAdd));
}`;

export interface BurstOptions { count?: number; dir?: THREE.Vector3; color?: THREE.ColorRepresentation; scale?: number; /** Height where falling bits come to rest. */ floor?: number }
export interface EmitterOptions { position?: THREE.Vector3; rate?: number; dir?: THREE.Vector3; scale?: number; color?: THREE.ColorRepresentation; /** Multiplies the radius of the place it comes from. */ area?: number }
export interface RingOptions { from?: number; to?: number; life?: number; color?: THREE.ColorRepresentation; /** Above 1.5 it blooms. Default 2.2. */ glow?: number; alpha?: number; normal?: THREE.Vector3; kind?: 'shock' | 'dust' | 'aim' }
export interface DecalOptions { size?: number; life?: number }
export interface TrailOptions { color?: THREE.ColorRepresentation; /** Brightness, default 2. */ glow?: number; /** Seconds until it is gone. */ life?: number; /** Solid instead of glowing. */ solid?: boolean }

export class Emitter {
  readonly position = new THREE.Vector3();
  readonly dir = new THREE.Vector3(0, 1, 0);
  /** 1 = as designed. */
  rate = 1; scale = 1; area = 1; active = true; alive = true;
  readonly color: THREE.Color | null;
  readonly owed: number[];
  constructor(readonly layers: Layer[], o: EmitterOptions) {
    if (o.position) this.position.copy(o.position); if (o.dir) this.dir.copy(o.dir).normalize();
    this.rate = o.rate ?? 1; this.scale = o.scale ?? 1; this.area = o.area ?? 1; this.color = o.color === undefined ? null : new THREE.Color(o.color); this.owed = layers.map(() => Math.random());
  }
  /** Ends it for good; what is in the air fades by itself. To pause, set `active`. */
  stop(): void { this.alive = false; }
}
/** A ribbon. Call push with its two edges once per frame; clear() lifts the pen (after a teleport, between swings). */
export class Trail {
  private readonly a = new THREE.Vector3(); private readonly b = new THREE.Vector3(); private down = false;
  readonly color = new THREE.Color(); life: number; solid: boolean;
  constructor(private readonly out: (a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, t: Trail, prev: number) => void, o: TrailOptions) {
    this.color.set(o.color ?? '#9fe8ff').multiplyScalar(o.glow ?? (o.solid ? 1 : 2)); this.life = o.life ?? 0.25; this.solid = !!o.solid;
  }
  private t = 0;
  push(a: THREE.Vector3, b: THREE.Vector3): void {
    const now = env.time.value;
    if (this.down) { if (this.a.distanceToSquared(a) + this.b.distanceToSquared(b) < 0.0016) return; this.out(this.a, this.b, a, b, this, this.t); }
    this.a.copy(a); this.b.copy(b); this.t = now; this.down = true;
  }
  clear(): void { this.down = false; }
}

const S = 28, FS = 16, TV = 13; // floats per particle, per flat mark, per ribbon vertex
const WEATHER: Record<Exclude<WeatherName, 'none'>, { n: number; box: [number, number, number]; move: [number, number, number, number]; kind: [number, number, number, number]; col: THREE.Color; spr: number }> = {
  snow: { n: 2200, box: [46, 26, 46], move: [0.9, -2.0, 0.4, 0.55], kind: [0.055, 0, 0, 0], col: new THREE.Color(1.15, 1.2, 1.28), spr: SPR.spark },
  ash: { n: 900, box: [44, 26, 44], move: [0.7, -0.55, 0.35, 0.8], kind: [0.05, 0, 0, 1], col: new THREE.Color(0.55, 0.5, 0.5), spr: SPR.shard },
  embers: { n: 420, box: [40, 26, 40], move: [0.5, 1.5, 0.3, 1.1], kind: [0.035, 1, 0.75, 0], col: new THREE.Color(5, 1.35, 0.16), spr: SPR.spark },
  dust: { n: 380, box: [30, 16, 30], move: [0.25, 0.05, 0.12, 0.6], kind: [0.016, 0.25, 0.6, 0], col: new THREE.Color(1.5, 1.35, 1.05), spr: SPR.glow },
  fireflies: { n: 90, box: [40, 9, 40], move: [0.1, 0.02, 0.08, 1.8], kind: [0.11, 1, 1, 0], col: new THREE.Color(2.2, 3.0, 0.55), spr: SPR.glow },
};

export class Particles {
  private readonly cap: number; private head = 0; private used = 0; private until = 0;
  private readonly data: Float32Array; private readonly buf: THREE.InstancedInterleavedBuffer; private dirtyFrom = -1; private dirtyN = 0;
  private readonly mesh: THREE.Mesh; private readonly flat: THREE.Mesh; private readonly ribbon: THREE.Mesh; private weatherMesh: THREE.Mesh | null = null;
  private readonly fData: Float32Array; private readonly fBuf: THREE.InstancedInterleavedBuffer; private fHead = 0; private fUntil = 0; private readonly fCap = 64;
  private readonly tCap: number; private readonly tData: Float32Array; private readonly tBuf: THREE.InterleavedBuffer; private tHead = 0; private tUntil = 0; private tFrom = -1; private tN = 0;
  private readonly emitters: Emitter[] = [];
  private readonly d = new THREE.Vector3(); private readonly u = new THREE.Vector3(); private readonly w = new THREE.Vector3(); private readonly o = new THREE.Vector3(); private readonly col = new THREE.Color(); private readonly up = new THREE.Vector3(0, 1, 0); private readonly tc = new THREE.Color();
  private readonly cam = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, private readonly q: QualitySettings) {
    this.cap = Math.round(3600 * Math.max(0.4, q.particles)); this.data = new Float32Array(this.cap * S);
    for (let i = 0; i < this.cap; i++) { this.data[i * S + 3] = -1e6; this.data[i * S + 7] = 1; }
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, S, 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    const g = quad(); for (let i = 0; i < 7; i++) g.setAttribute(`a${i}`, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4));
    g.instanceCount = 0;
    const lavaU = { elLavaLevel: lavaUniforms.level, elLavaColor: lavaUniforms.color, elLavaStrength: lavaUniforms.strength, elLavaReach: lavaUniforms.reach };
    this.mesh = this.add(g, new THREE.ShaderMaterial({ name: 'particles', vertexShader: P_VERT, fragmentShader: P_FRAG, uniforms: { ...envRefs(), ...depthRefs(), ...lavaU, uAtlas: { value: getAtlas() } }, ...premultiplied }), 30, 'particles');

    this.fData = new Float32Array(this.fCap * FS); for (let i = 0; i < this.fCap; i++) { this.fData[i * FS + 3] = -1e6; this.fData[i * FS + 7] = 1; }
    this.fBuf = new THREE.InstancedInterleavedBuffer(this.fData, FS, 1).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedInterleavedBuffer;
    const fg = quad(); for (let i = 0; i < 4; i++) fg.setAttribute(`a${i}`, new THREE.InterleavedBufferAttribute(this.fBuf, 4, i * 4)); fg.instanceCount = this.fCap;
    this.flat = this.add(fg, new THREE.ShaderMaterial({ name: 'marks', vertexShader: F_VERT, fragmentShader: F_FRAG, uniforms: envRefs(), side: THREE.DoubleSide, forceSinglePass: true, ...premultiplied }), 10, 'marks');

    this.tCap = q.tier === 'low' ? 384 : 768; this.tData = new Float32Array(this.tCap * 4 * TV); for (let i = 0; i < this.tCap * 4; i++) this.tData[i * TV + 3] = -1e6;
    this.tBuf = new THREE.InterleavedBuffer(this.tData, TV).setUsage(THREE.DynamicDrawUsage);
    const tg = new THREE.BufferGeometry(); const idx = new Uint16Array(this.tCap * 6); for (let i = 0; i < this.tCap; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3], i * 6);
    tg.setIndex(new THREE.BufferAttribute(idx, 1)); tg.setAttribute('position', new THREE.InterleavedBufferAttribute(this.tBuf, 3, 0)); tg.setAttribute('a0', new THREE.InterleavedBufferAttribute(this.tBuf, 4, 0)); tg.setAttribute('a1', new THREE.InterleavedBufferAttribute(this.tBuf, 4, 4)); tg.setAttribute('a2', new THREE.InterleavedBufferAttribute(this.tBuf, 3, 8));
    tg.setAttribute('uv', new THREE.InterleavedBufferAttribute(this.tBuf, 2, 11));
    this.ribbon = this.add(tg, new THREE.ShaderMaterial({ name: 'ribbons', vertexShader: T_VERT, fragmentShader: T_FRAG, uniforms: { elTime: env.time }, side: THREE.DoubleSide, forceSinglePass: true, ...premultiplied }), 20, 'ribbons');
  }
  private add(g: THREE.BufferGeometry, m: THREE.ShaderMaterial, order: number, name: string): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.name = name; mesh.onBeforeRender = (r) => grabDepth(r); this.scene.add(mesh); return mesh;
  }

  private spawn(l: Layer, pos: THREE.Vector3, dir: THREE.Vector3, scale: number, tint: THREE.Color | null, floor: number, area: number): void {
    const i = this.head, a = this.data; let p = i * S; this.head = (i + 1) % this.cap; this.used = Math.max(this.used, i + 1);
    if (this.dirtyFrom < 0) { this.dirtyFrom = i; this.dirtyN = 0; } this.dirtyN++;
    const R = Math.random, now = env.time.value + (l.delay ?? 0) * (0.6 + R() * 0.8), life = l.life[0] + (l.life[1] - l.life[0]) * R();
    const d = this.d, u = this.u, w = this.w;
    // a frame around dir
    u.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize(); w.crossVectors(dir, u);
    const an = R() * 6.2832;
    if (l.spread === 'ring') d.copy(u).multiplyScalar(Math.cos(an)).addScaledVector(w, Math.sin(an)).addScaledVector(dir, 0.12 + R() * 0.25);
    else { const c = 1 - l.spread * R(), s = Math.sqrt(Math.max(0, 1 - c * c)); d.copy(dir).multiplyScalar(c).addScaledVector(u, Math.cos(an) * s).addScaledVector(w, Math.sin(an) * s); }
    const sp = (l.v[0] + (l.v[1] - l.v[0]) * R()) * Math.sqrt(scale), r = (l.r ?? 0) * scale * area * Math.sqrt(R()), b = R() * 6.2832, k = scale * (1 + ((l.vary ?? 0.3) * (R() * 2 - 1)));
    a[p++] = pos.x + (u.x * Math.cos(b) + w.x * Math.sin(b)) * r; a[p++] = pos.y + (u.y * Math.cos(b) + w.y * Math.sin(b)) * r + (l.up ?? 0) * scale; a[p++] = pos.z + (u.z * Math.cos(b) + w.z * Math.sin(b)) * r; a[p++] = now;
    a[p++] = d.x * sp; a[p++] = d.y * sp; a[p++] = d.z * sp; a[p++] = life;
    a[p++] = l.size[0] * k * 0.5; a[p++] = l.size[1] * k * 0.5; a[p++] = l.s === 'flame' ? (R() - 0.5) * 0.5 : l.lit ? (R() - 0.5) * 1.6 : R() * 6.2832; a[p++] = (l.spin ?? 0) * (R() * 2 - 1);
    const c0 = l.set ? l.set[Math.floor(R() * l.set.length)] : l.c0, c1 = l.set ? c0 : l.c1;
    if (tint && l.tint) { const m0 = Math.max(l.c0.r, l.c0.g, l.c0.b), m1 = Math.max(l.c1.r, l.c1.g, l.c1.b); a[p++] = tint.r * m0; a[p++] = tint.g * m0; a[p++] = tint.b * m0; a[p++] = l.a ?? 1; a[p++] = tint.r * m1; a[p++] = tint.g * m1; a[p++] = tint.b * m1; a[p++] = l.add ?? 0; }
    else { a[p++] = c0.r; a[p++] = c0.g; a[p++] = c0.b; a[p++] = l.a ?? 1; a[p++] = c1.r; a[p++] = c1.g; a[p++] = c1.b; a[p++] = l.add ?? 0; }
    a[p++] = l.g ?? 0; a[p++] = l.drag ?? 0; a[p++] = SPR[typeof l.s === 'string' ? l.s : l.s[Math.floor(R() * l.s.length)]]; a[p++] = l.stretch ?? 0;
    a[p++] = l.floor ? floor : -1e6; a[p++] = l.turb ?? 0; a[p++] = l.lit ?? 0; a[p++] = l.fadeIn ?? 0;
    this.until = Math.max(this.until, now + life);
  }
  burst(name: BurstName, pos: THREE.Vector3, o?: BurstOptions): void {
    const b = BURSTS[name], scale = o?.scale ?? 1, dir = o?.dir ? this.o.copy(o.dir).normalize() : this.o.copy(this.up), tint = o?.color === undefined ? null : this.tc.set(o.color), floor = o?.floor ?? pos.y - 0.05;
    for (const l of b.layers) {
      let n = l.n * (o?.count ? o.count / b.layers[0].n : 1); n = l.n <= 2 ? n : n * this.q.particles; const k = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
      for (let i = 0; i < k; i++) this.spawn(l, pos, dir, scale, tint, o?.floor === undefined && !(name === 'land' || name === 'dust' || name === 'jump') ? floor - 1.2 * scale : floor, 1);
    }
    if (b.ring) { const c = tint ? this.col.copy(tint).multiplyScalar(Math.max(b.ring.c.r, b.ring.c.g, b.ring.c.b)) : b.ring.c; this.mark(pos, name === 'hit' || name === 'hit_heavy' ? this.d.subVectors(this.cam, pos).normalize() : dir, b.ring.from * scale, b.ring.to * scale, b.ring.life, b.ring.kind, c, b.ring.a ?? 1); }
  }
  emitter(name: EmitterName, o: EmitterOptions = {}): Emitter { const e = new Emitter(EMITTERS[name], o); this.emitters.push(e); return e; }

  private mark(pos: THREE.Vector3, n: THREE.Vector3, from: number, to: number, life: number, kind: number, c: THREE.Color, alpha: number): void {
    const a = this.fData, i = this.fHead; let p = i * FS; this.fHead = (i + 1) % this.fCap; const now = env.time.value;
    a[p++] = pos.x; a[p++] = pos.y; a[p++] = pos.z; a[p++] = now; a[p++] = n.x; a[p++] = n.y; a[p++] = n.z; a[p++] = life; a[p++] = from; a[p++] = to; a[p++] = kind; a[p++] = Math.random() * 6.28; a[p++] = c.r; a[p++] = c.g; a[p++] = c.b; a[p++] = alpha;
    this.fBuf.needsUpdate = true; this.fUntil = Math.max(this.fUntil, now + life);
  }
  ring(pos: THREE.Vector3, o: RingOptions = {}): void {
    const kind = o.kind === 'dust' ? 2 : o.kind === 'aim' ? 3 : 0;
    this.mark(pos, o.normal ?? this.up, o.from ?? (kind === 3 ? o.to ?? 2 : 0.4), o.to ?? (kind === 3 ? 2 : 5), o.life ?? 0.45, kind, this.col.set(o.color ?? '#ffe0a0').multiplyScalar(kind === 2 ? 1 : o.glow ?? 2.2), o.alpha ?? 0.9);
  }
  decal(pos: THREE.Vector3, normal: THREE.Vector3, o: DecalOptions = {}): void { const s = o.size ?? 1.6; this.mark(pos, normal, s * 0.92, s, o.life ?? 9, 1, this.col.setRGB(0, 0, 0), 1); }
  trail(o: TrailOptions = {}): Trail { return new Trail(this.segment, o); }
  private readonly segment = (a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, t: Trail, prev: number): void => {
    const i = this.tHead, now = env.time.value; this.tHead = (i + 1) % this.tCap; if (this.tFrom < 0) { this.tFrom = i; this.tN = 0; } this.tN++;
    const D = this.tData; let p = i * 4 * TV; const c = t.color, life = t.solid ? -t.life : t.life;
    for (let v = 0; v < 4; v++) {
      const q = v === 0 ? a0 : v === 1 ? b0 : v === 2 ? a1 : b1, m = v < 2 ? a0 : a1, n = v < 2 ? b0 : b1;
      D[p++] = q.x; D[p++] = q.y; D[p++] = q.z; D[p++] = v < 2 ? prev : now; D[p++] = c.r; D[p++] = c.g; D[p++] = c.b; D[p++] = life; D[p++] = (m.x + n.x) / 2; D[p++] = (m.y + n.y) / 2; D[p++] = (m.z + n.z) / 2; D[p++] = v & 1; D[p++] = v >> 1;
    }
    this.tUntil = Math.max(this.tUntil, now + t.life);
  };

  setWeather(name: WeatherName, amount: number): void {
    if (this.weatherMesh) { this.scene.remove(this.weatherMesh); this.weatherMesh.geometry.dispose(); (this.weatherMesh.material as THREE.Material).dispose(); this.weatherMesh = null; }
    if (name === 'none' || amount <= 0) return;
    const w = WEATHER[name], n = Math.round(w.n * this.q.particles), g = quad(), a = new Float32Array(n * 4); for (let i = 0; i < a.length; i++) a[i] = Math.random();
    g.setAttribute('a0', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
    this.weatherMesh = this.add(g, new THREE.ShaderMaterial({
      name: 'weather', vertexShader: W_VERT, fragmentShader: W_FRAG, ...premultiplied,
      uniforms: { ...envRefs(), ...depthRefs(), uAtlas: { value: getAtlas() }, uBox: { value: new THREE.Vector4(...w.box, 0) }, uMove: { value: new THREE.Vector4(...w.move) }, uKind: { value: new THREE.Vector4(...w.kind) }, uCol: { value: w.col }, uAmt: { value: amount }, uCell: { value: new THREE.Vector2(w.spr % 4, 3 - Math.floor(w.spr / 4)) } },
    }), 25, 'weather');
  }
  /** Wind and fall speed of the weather. */
  setWind(x: number, y: number, z: number): void { const m = this.weatherMesh?.material as THREE.ShaderMaterial | undefined; if (m) (m.uniforms.uMove.value as THREE.Vector4).set(x, y, z, (m.uniforms.uMove.value as THREE.Vector4).w); }

  update(dt: number, camera: THREE.Camera): void {
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const e = this.emitters[i];
      if (!e.alive) { this.emitters[i] = this.emitters[this.emitters.length - 1]; this.emitters.pop(); continue; }
      if (!e.active || e.rate <= 0 || e.position.distanceToSquared(this.cam) > 32000) continue;
      for (let j = 0; j < e.layers.length; j++) {
        const l = e.layers[j]; e.owed[j] = Math.min(e.owed[j] + l.n * e.rate * this.q.particles * dt, 40);
        while (e.owed[j] >= 1) { e.owed[j]--; this.spawn(l, e.position, e.dir, e.scale, e.color, e.position.y - 50, e.area); }
      }
    }
    if (this.dirtyFrom >= 0) {
      this.upload(this.buf, this.dirtyFrom, this.dirtyN, this.cap, S); this.dirtyFrom = -1;
      (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.used;
    }
    if (this.tFrom >= 0) { this.upload(this.tBuf, this.tFrom, this.tN, this.tCap, TV * 4); this.tFrom = -1; }
    const now = env.time.value; this.mesh.visible = now < this.until; if (!this.mesh.visible && this.head > 0) { this.head = 0; this.used = 0; }
    this.flat.visible = now < this.fUntil; this.ribbon.visible = now < this.tUntil;
  }
  private upload(b: THREE.InterleavedBuffer, from: number, n: number, cap: number, stride: number): void {
    if (n >= cap) b.clearUpdateRanges(); else if (from + n <= cap) b.addUpdateRange(from * stride, n * stride); else { b.addUpdateRange(from * stride, (cap - from) * stride); b.addUpdateRange(0, (from + n - cap) * stride); }
    b.needsUpdate = true;
  }
  /** Everything visible at once, so the shaders are compiled while the loading screen is up. */
  warm(on: boolean): void { this.mesh.visible = this.flat.visible = this.ribbon.visible = on; }
  get alive(): number { return this.mesh.visible ? this.used : 0; }
  dispose(): void { this.setWeather('none', 0); for (const m of [this.mesh, this.flat, this.ribbon]) { this.scene.remove(m); m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.emitters.length = 0; }
}
