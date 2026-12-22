// The lava: one molten surface, bubbles on it, and lavafalls. Everything lives in the shaders; the CPU only knows the swell.
import * as THREE from 'three';
import type { QualitySettings } from '../core/types';
import { damp } from '../core/math';
import { GLSL_DEPTH, GLSL_ENV, depthRefs, env, envRefs, grabDepth, lavaUniforms, type U } from './shared';

export interface LavaOptions {
  /** Height of the surface. Default 0. */
  level?: number;
  /** 'ocean' has no edge: it follows the camera and melts into the fog. 'rect' and 'circle' end where you say. Default: 'ocean' without a size, 'rect' with one. */
  shape?: 'ocean' | 'rect' | 'circle';
  /** Full width in x and z (a number = square, or the diameter of a circle). */
  size?: number | [number, number];
  /** Centre in the ground plane. Default 0, 0. */
  center?: [number, number];
  /** Drift in units per second, x and z. A calm lake is about 0.3, a river 3. */
  flow?: [number, number];
  /** Height of the swell. Default 0.22. 0 = flat. */
  swell?: number;
  /** 0 = almost closed crust, 1 = open melt. Default 0.3. */
  open?: number;
  /** Size of the crust plates. 1 = plates about 5 units wide. */
  scale?: number;
  /** Brightness of the glow. Default 1. */
  glow?: number;
  /** Bubbles at one time. Default 14, scaled by quality. */
  bubbles?: number;
  /** This surface drives the orange light on everything around it. Default: the first lava of the scene does. */
  light?: boolean;
  /** Strength of that light. Default 1. */
  lightStrength?: number;
}

/** The swell. The same numbers run on the CPU (`heightAt`) and in the vertex shader. xz direction × frequency, speed, share of the amplitude. */
const WAVES = [[0.062, 0.041, 0.55, 0.42], [-0.048, 0.093, 0.43, 0.3], [0.151, -0.087, 0.81, 0.17], [0.071, 0.213, 1.07, 0.11]] as const;
const f = (n: number): string => n.toFixed(4);
const GLSL_SWELL = `float elSwell(vec2 p, float t, float a) { return a * (${WAVES.map(([x, z, s, a]) => `${f(a)} * sin(p.x * ${f(x)} + p.y * ${f(z)} + t * ${f(s)})`).join(' + ')}); }
vec2 elSwellD(vec2 p, float t, float a) { return a * (${WAVES.map(([x, z, s, a]) => `vec2(${f(x * a)}, ${f(z * a)}) * cos(p.x * ${f(x)} + p.y * ${f(z)} + t * ${f(s)})`).join(' + ')}); }`;

// p: position on the surface in world units, already moving with the flow. eye: view direction / height, for relief.
// hot: extra heat (contact with rock, splash). Result: rgb glow in .glow, crust share, slopes for light.
const GLSL_SURFACE = /* glsl */`
uniform sampler2D elCrust; uniform sampler2D elCrustN;
uniform vec4 uLook; // open, plate scale, glow, time
struct ElLava { vec3 glow; float t; float crust; vec2 slope; float id; float grain; };
ElLava elLava(vec2 p, vec2 eye, float dist, float hot) {
  float tm = uLook.w; ElLava o;
  vec3 n = elSoft(p * 0.0105 + tm * vec2(0.0031, -0.0024)).rgb; // blurred: bends the plates, does not smear them
  vec4 m = texture2D(elNoise, p * 0.0029 + vec2(0.31, 0.77) - tm * vec2(0.0009, 0.0006));
  vec2 warp = (n.rg - 0.5) * 8.0;
  float S = 0.0295 / uLook.y;
  float far = smoothstep(55.0, 190.0, dist);
  // where the melt is open, where the crust is closed; the borders breathe
  float open = clamp(uLook.x + (m.r - 0.5) * 2.3 + (n.b - 0.45) * 0.5 + 0.1 * sin(tm * 0.21 + m.g * 9.0), 0.0, 1.0);
  float w = mix(0.045, 0.62, open * open) + hot * 0.30 + far * 0.10;
  vec2 q = (p + warp) * S;
  vec2 gx = dFdx(q), gy = dFdy(q);
  vec4 c = texture2D(elCrust, q);
#if EL_Q > 0
  // relief: look down past the plate edge onto the melt below
  float near = 1.0 - smoothstep(18.0, 60.0, dist);
  if (near > 0.0) {
    vec2 st = eye * S * near * 0.16; float h = 0.0; vec2 u = q;
    float dh = 1.0 / float(EL_STEPS), was = 1.0 - smoothstep(w * 0.7, w + 0.18, c.r), now = was; st *= dh * 4.0;
    for (int i = 0; i < EL_STEPS; i++) {
      if (now <= h) break;
      h += dh; u += st; c = textureGrad(elCrust, u, gx, gy); was = now; now = 1.0 - smoothstep(w * 0.7, w + 0.18, c.r);
    }
    // meet the surface between the last two steps, otherwise the edges turn into stairs
    if (h > 0.0) { float a = now - h, b = was - h + dh; u -= st * clamp(a / min(a - b, -1e-3), 0.0, 1.0); c = textureGrad(elCrust, u, gx, gy); }
    q = u;
  }
#endif
  // a second, slower net of cracks runs across the first one in places, so plates break up over time
  float b2 = texture2D(elCrust, vec2(p.y, -p.x) * S * 0.57 + warp.yx * S * 0.4 + tm * vec2(0.0011, -0.0007)).r;
  float border = min(c.r, b2 * 1.15 + 0.32 * smoothstep(0.62, 0.38, n.b));
#if EL_Q > 0
  float c3 = texture2D(elCrust, (p + warp * 2.4) * S * 0.21).r;
  border = mix(border, min(c3, c.r * 1.5 + 0.1), far * 0.85);
#endif
  float gap = 1.0 - smoothstep(w * 0.72, w + 0.035, border);
  float inner = clamp(1.0 - border / max(w, 0.01), 0.0, 1.0);
  // melt: bright veins between thin dark skins that stretch with the current
  vec4 s = texture2D(elNoise, (p + warp * 1.3) * 0.062 + tm * vec2(0.006, -0.004));
  float skin = texture2D(elNoise, (p + warp * 1.6 + (s.rg - 0.5) * 2.2) * 0.17 - tm * vec2(0.009, 0.005)).a;
  // what you see from two metres: grit on the crust, fine threads on the melt
  float close = 1.0 - smoothstep(6.0, 34.0, dist); vec4 dt = texture2D(elCrust, q * 5.3 + 0.17); vec4 dn = texture2D(elCrustN, q * 5.3 + 0.17) - 0.5019;
  float melt = 0.46 + 0.30 * inner + (s.a - 0.55) * 0.95 + (0.5 - skin) * 0.62 * open + 0.16 * (1.0 - open);
  melt += (c.a - 0.5) * 0.26 * (1.0 - far) + close * ((dt.a - 0.5) * 0.24 - 0.13 * (1.0 - smoothstep(0.0, 0.14, dt.g))) - 0.16 * smoothstep(0.52, 0.60, skin) * (1.0 - inner * 0.6);
  float edge = exp(-max(border - w, 0.0) * 15.0);
  float fine = (1.0 - smoothstep(0.0, 0.085, c.g)) * smoothstep(0.42, 0.78, n.r * 0.7 + open * 0.55 + edge * 0.35) * (1.0 - far);
  float crustT = max(0.30 * edge * (0.7 + 0.6 * c.a), 0.40 * fine) + 0.10 * smoothstep(0.5, 0.9, open);
  float t = mix(crustT, max(melt, 0.24), gap);
  t += hot * (0.16 + 0.26 * s.a) * (0.3 + 0.7 * gap);
  t = t < 0.66 ? t : 0.66 + 0.30 * (1.0 - exp(-(t - 0.66) * 2.6)); // white-hot stays rare
  t *= 1.0 - far * 0.10;
  o.t = t; o.crust = (1.0 - gap) * (1.0 - 0.6 * edge * edge);
  o.glow = elHeat(t) * uLook.z;
  vec4 g = textureGrad(elCrustN, q, gx, gy) - 0.5019;
  o.slope = (g.rg * 2.3 * (1.0 - 0.75 * gap) + g.ba * 0.8 + (dn.ba * 1.5 + dn.rg * 0.6) * close) * (1.0 - far * 0.7);
  o.id = c.b; o.grain = mix(c.a, dt.a * 0.8 + 0.1 * dt.b, 0.6 * close);
  return o;
}
vec3 elShade(ElLava s, vec3 N, vec3 V, vec3 toPoint) {
  vec3 alb = mix(vec3(0.010, 0.009, 0.009), vec3(0.042, 0.037, 0.036), s.id * 0.6 + s.grain * 0.4) * s.crust;
  float nl = max(dot(N, elSunDir), 0.0);
  vec3 c = alb * (elSunColor * nl * 0.32 + elSkyColor * (0.55 + 0.45 * N.y));
  vec3 H = normalize(V + elSunDir);
  float gl = pow(max(dot(N, H), 0.0), 38.0) * (0.35 + s.grain);
  c += elSunColor * gl * 0.035 * s.crust;
  float fr = pow(max(1.0 - max(dot(N, V), 0.0), 0.0), 4.0);
  c += elFogAt(reflect(-V, N)) * fr * 0.12 * s.crust;
  return c + s.glow;
}
`;

const VERT = /* glsl */`
uniform vec4 uArea; uniform vec4 uGrid; uniform vec2 uWave; // centre+half size · grid centre, radius, shape · amplitude, time
varying vec3 vW; varying vec2 vSl;
${GLSL_SWELL}
void main() {
  vec2 a = position.xz; vec2 o = sign(a) * (0.10 * abs(a) + 0.90 * abs(a) * a * a) * uGrid.z;
  vec2 p = uGrid.xy + o;
  if (uGrid.w > 0.5) p = clamp(p, uArea.xy - uArea.zw, uArea.xy + uArea.zw);
  vSl = elSwellD(p, uWave.y, uWave.x);
  vW = vec3(p.x, (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).y + elSwell(p, uWave.y, uWave.x), p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const FRAG = /* glsl */`
${GLSL_ENV}${GLSL_DEPTH}${GLSL_SURFACE}
uniform vec4 uArea; uniform vec4 uGrid; uniform vec2 uFlowOff; uniform vec4 uSplash[4]; uniform float uSplashOn;
varying vec3 vW; varying vec2 vSl;
void main() {
  vec3 rel = vW - cameraPosition; float dist = length(rel); vec3 V = -rel / dist;
  if (uGrid.w > 1.5 && length((vW.xz - uArea.xy) / uArea.zw) > 1.0) discard;
  float hot = 0.0; vec2 ringSl = vec2(0.0);
#if EL_Q > 0
  if (elDepthOn > 0.5) {
    // how deep the rock lies under the surface right here
    float zf = 1.0 / gl_FragCoord.w; float dz = (elSceneZ() - zf) / zf; float deep = dz * abs(rel.y);
    float n = texture2D(elNoise, vW.xz * 0.055 + elTime * vec2(0.011, -0.007)).r;
    float reach = 0.12 + 0.75 * n + 0.12 * sin(elTime * 1.1 + n * 14.0);
    hot = 1.0 - smoothstep(0.0, reach, max(deep, 0.0));
    hot *= step(0.0, dz) * (1.0 - smoothstep(90.0, 170.0, dist));
  }
#endif
  if (uSplashOn > 0.5) for (int i = 0; i < 4; i++) {
    vec4 s = uSplash[i]; float age = elTime - s.z; if (age < 0.0 || age > 2.6 || s.w <= 0.0) continue;
    vec2 d = vW.xz - s.xy; float r = length(d); float R = 0.4 + s.w * (1.2 + 3.4 * (1.0 - exp(-age * 1.7)));
    float band = exp(-elSq((r - R) / (0.22 + 0.35 * s.w * min(age + 0.3, 1.0)))) * (1.0 - age / 2.6);
    float pool = (1.0 - smoothstep(0.0, R, r)) * exp(-age * 1.5);
    hot += band * 0.85 + pool * 0.8; ringSl += d / max(r, 0.01) * band * sin((r - R) * 5.0) * 1.4;
  }
  hot = clamp(hot, 0.0, 1.35);
  vec2 eye = rel.xz / max(-rel.y, 0.35 * dist * 0.35 + 0.05); 
  ElLava s = elLava(vW.xz - uFlowOff, eye, dist, hot);
  vec2 sl = s.slope + vSl + ringSl;
  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y));
  vec3 c = elShade(s, N, V, rel);
  // very hot places in the distance would sparkle; hold them back
  c = min(c, vec3(9.0));
  c = elFog(c, rel);
  if (uGrid.w < 0.5) c = mix(c, elFogAt(rel / dist), smoothstep(uGrid.z * 0.55, uGrid.z * 0.96, length(rel.xz)));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BUBBLE_VERT = /* glsl */`
attribute vec4 aB; // x, y, z, radius
attribute float aAge; varying vec3 vN; varying vec3 vW; varying float vAge; varying vec2 vS;
void main() {
  vAge = aAge; float g = 1.0 - pow(1.0 - min(aAge * 1.15, 1.0), 2.2); float wob = 1.0 + 0.05 * sin(aAge * 40.0 + aB.x);
  vec3 p = position * aB.w * vec3(mix(0.7, 1.0, g) * wob, g * 0.82 / wob, mix(0.7, 1.0, g) * wob);
  vN = normalize(normal * vec3(1.0, 1.0 / max(g, 0.2), 1.0)); vW = p + aB.xyz - vec3(0.0, 0.06, 0.0); vS = position.xz * 0.35 + aB.xz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;
const BUBBLE_FRAG = /* glsl */`
${GLSL_ENV} uniform sampler2D elCrust; uniform vec4 uLook;
varying vec3 vN; varying vec3 vW; varying float vAge; varying vec2 vS;
void main() {
  vec3 rel = vW - cameraPosition; vec3 V = -normalize(rel); vec3 N = normalize(vN);
  vec4 c = texture2D(elCrust, vS * 0.11);
  float low = 1.0 - clamp(N.y, 0.0, 1.0); float stretch = smoothstep(0.45, 1.0, vAge);
  float crack = 1.0 - smoothstep(0.0, 0.08 + 0.16 * stretch, min(c.r, c.g * 1.2));
  float t = 0.17 + 0.05 * c.a + 0.34 * low * low + crack * (0.40 + 0.25 * stretch) + 0.34 * stretch * stretch * stretch;
  float crust = clamp(1.0 - t * 1.4, 0.0, 1.0);
  vec3 col = elHeat(t) * uLook.z + vec3(0.05, 0.042, 0.04) * crust * (elSunColor * max(dot(N, elSunDir), 0.0) * 0.32 + elSkyColor * 0.6);
  col += elSunColor * pow(max(dot(N, normalize(V + elSunDir)), 0.0), 16.0) * 0.035 * (0.4 + c.a);
  gl_FragColor = vec4(elFog(min(col, vec3(9.0)), rel), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const FALL_VERT = /* glsl */`
attribute vec2 aAcross; // -1..1 across, half width
varying vec3 vW; varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec2 vF; varying float vA;
uniform vec4 uLook; uniform vec2 uFall; uniform sampler2D elNoise;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0); vec3 N = normalize(mat3(modelMatrix) * normal);
  vF = uv; vA = aAcross.x;
  float s = uv.y - uFall.x * uLook.w; float body = 1.0 - aAcross.x * aAcross.x;
  float bulge = texture2D(elNoise, vec2(uv.x * 0.03 + 0.2, s * 0.045)).r + 0.5 * texture2D(elNoise, vec2(uv.x * 0.11, s * 0.12)).g - 0.75;
  w.xyz += N * bulge * body * aAcross.y * 0.55;
  vW = w.xyz; vN = N; vT = normalize(mat3(modelMatrix) * vec3(tangentF)); vB = cross(vN, vT);
  gl_Position = projectionMatrix * viewMatrix * w;
}`.replace('attribute vec2 aAcross;', 'attribute vec2 aAcross; attribute vec3 tangentF;').replace('vec3(tangentF)', 'tangentF');
const FALL_FRAG = /* glsl */`
${GLSL_ENV} uniform sampler2D elCrust; uniform sampler2D elCrustN; uniform vec4 uLook; uniform vec2 uFall; uniform float uLen;
varying vec3 vW; varying vec3 vN; varying vec3 vT; varying vec3 vB; varying vec2 vF; varying float vA;
void main() {
  vec3 rel = vW - cameraPosition; vec3 V = -normalize(rel);
  float steep = 1.0 - abs(vN.y); float st = mix(0.66, 0.40, steep); // falling lava is drawn out into threads
  float s = vF.y - uFall.x * uLook.w;
  vec2 p = vec2(vF.x, s * st);
  vec2 wp = (elSoft(p * vec2(0.026, 0.026)).rg - 0.5);
  vec2 q = p * 0.058 + wp * 0.16;
  vec4 c = texture2D(elCrust, q); vec4 g = texture2D(elCrustN, q) - 0.5019;
  vec4 d1 = texture2D(elCrust, q * 4.1 + 0.3); vec4 d2 = texture2D(elCrustN, q * 4.1 + 0.3) - 0.5019;
  float n = texture2D(elNoise, p * vec2(0.085, 0.055) + wp * 0.4).a; // folds
  float th = texture2D(elNoise, vec2(vF.x * 0.13 + wp.x * 0.5, s * st * 0.022)).a; // long threads
  float surge = texture2D(elNoise, vec2(vF.x * 0.012, s * 0.020 + 0.4)).r; // hotter and colder waves come down
  float side = abs(vA);
  float rag = texture2D(elNoise, vec2(vF.x * 0.02 + sign(vA) * 0.31, s * 0.055)).r;
  if (side > 0.80 + 0.38 * (rag - 0.35)) discard;
  float w = 0.10 + 0.34 * uLook.x + 0.9 * (surge - 0.38);
  float b = c.r + side * side * 0.20;
  float flake = smoothstep(w, w + 0.05, b);
  float t = 0.60 + (n - 0.55) * 1.05 + (th - 0.55) * 0.60 - side * side * 0.24 + (surge - 0.5) * 0.5 + (d1.a - 0.5) * 0.26 - 0.10 * (1.0 - smoothstep(0.0, 0.14, d1.g));
  t = max(t, 0.26); t = t < 0.66 ? t : 0.66 + 0.30 * (1.0 - exp(-(t - 0.66) * 2.4));
  float edge = exp(-max(b - w, 0.0) * 12.0);
  t = mix(t, 0.05 + 0.27 * edge + 0.30 * (1.0 - smoothstep(0.0, 0.10, c.g)) * (0.4 + edge), flake);
  float foot = smoothstep(uLen - 2.5, uLen, vF.y); t += 0.20 * foot;
  vec2 sl = g.rg * 2.0 * flake + g.ba * 0.8 + d2.ba * 1.2;
  vec3 N = normalize(vN - vB * sl.x - vT * sl.y * st);
  vec3 alb = mix(vec3(0.012), vec3(0.050, 0.044, 0.042), d1.a) * flake;
  vec3 col = elHeat(t) * uLook.z + alb * (elSunColor * max(dot(N, elSunDir), 0.0) * 0.32 + elSkyColor * 0.6);
  col += elSunColor * pow(max(dot(N, normalize(V + elSunDir)), 0.0), 40.0) * 0.05 * flake;
  gl_FragColor = vec4(elFog(min(col, vec3(9.0)), rel), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const crustRefs = (): Record<string, U<unknown>> => ({ elCrust: env.crust, elCrustN: env.crustN });
const MAX_SPLASH = 4;

export class Lava {
  readonly mesh: THREE.Mesh;
  readonly bubbles: THREE.InstancedMesh | null = null;
  /** Set by Fx: droplets, ring and flash of a splash. */
  onSplash: ((pos: THREE.Vector3, power: number, small: boolean) => void) | null = null;
  /** Drives the light on patched materials. */
  light: boolean;
  lightStrength: number;
  private y: number; private target: number; private rate = 2;
  private readonly amp: number;
  private readonly area: THREE.Vector4;
  private readonly shape: number;
  private readonly mat: THREE.ShaderMaterial;
  private readonly look = new THREE.Vector4();
  private readonly wave = new THREE.Vector2();
  private readonly grid = new THREE.Vector4();
  private readonly flowOff = new THREE.Vector2();
  private readonly flowV = new THREE.Vector2();
  private readonly splashes: THREE.Vector4[] = [];
  private splashNext = 0; private splashUntil = 0;
  private bub: { x: number; z: number; r: number; age: number; life: number }[] = [];
  private aB!: THREE.InstancedBufferAttribute; private aAge!: THREE.InstancedBufferAttribute;
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, o: LavaOptions, q: QualitySettings) {
    const low = q.tier === 'low';
    this.shape = { ocean: 0, rect: 1, circle: 2 }[o.shape ?? (o.size === undefined ? 'ocean' : 'rect')];
    const [sx, sz] = typeof o.size === 'number' ? [o.size, o.size] : o.size ?? [400, 400];
    this.area = new THREE.Vector4(o.center?.[0] ?? 0, o.center?.[1] ?? 0, this.shape ? sx / 2 : 1e5, this.shape ? sz / 2 : 1e5);
    this.y = this.target = o.level ?? 0; this.amp = o.swell ?? 0.22;
    this.light = o.light ?? false; this.lightStrength = o.lightStrength ?? 1;
    this.flowV.set(o.flow?.[0] ?? 0.22, o.flow?.[1] ?? 0.13);
    this.look.set(o.open ?? 0.3, o.scale ?? 1, o.glow ?? 1, 0);
    this.wave.x = this.amp;
    const R = this.shape ? Math.min(Math.hypot(sx, sz), 420) : 330;
    this.grid.set(0, 0, R, this.shape);
    for (let i = 0; i < MAX_SPLASH; i++) this.splashes.push(new THREE.Vector4(0, 0, -99, 0));
    const n = low ? 48 : q.tier === 'medium' ? 72 : 96;
    const geo = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2);
    geo.deleteAttribute('uv'); geo.deleteAttribute('normal');
    this.mat = new THREE.ShaderMaterial({
      name: 'lava', vertexShader: VERT, fragmentShader: FRAG, transparent: true, blending: THREE.NoBlending, fog: false,
      defines: { EL_Q: low ? 0 : q.tier === 'medium' ? 1 : 2, EL_STEPS: q.tier === 'medium' ? 3 : 6 },
      uniforms: {
        ...envRefs(), ...depthRefs(), ...crustRefs(), uArea: { value: this.area }, uGrid: { value: this.grid }, uWave: { value: this.wave },
        uLook: { value: this.look }, uFlowOff: { value: this.flowOff }, uSplash: { value: this.splashes }, uSplashOn: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.name = 'lava'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -30; this.mesh.position.y = this.y;
    this.mesh.onBeforeRender = (r, _s, cam) => {
      grabDepth(r);
      // The grid is dense under each camera, so near waves are round and split screen needs only one mesh.
      const e = cam.matrixWorld.elements;
      const rise = Math.abs(e[13] - this.y); this.grid.z = this.shape ? R : R + rise * 14; const step = R * 0.1 / (n / 2);
      let x = Math.round(e[12] / step) * step, z = Math.round(e[14] / step) * step;
      if (this.shape) { const a = this.area; x = Math.min(a.x + a.z, Math.max(a.x - a.z, x)); z = Math.min(a.y + a.w, Math.max(a.y - a.w, z)); }
      this.grid.x = x; this.grid.y = z; this.mat.uniformsNeedUpdate = true;
    };
    scene.add(this.mesh);
    const count = Math.round((o.bubbles ?? 14) * (low ? 0.4 : q.particles));
    if (count > 0) this.bubbles = this.makeBubbles(count);
  }

  /** Height of the surface now, before the swell. */
  get level(): number { return this.y; }
  /** Rise or sink. seconds = 0 jumps; otherwise it eases there in about that time. Call it every step while the lava rises, it stays smooth. */
  setLevel(y: number, seconds = 0.35): void {
    this.target = y; this.rate = seconds > 0 ? 3 / seconds : 0;
    if (seconds <= 0) { this.y = y; this.mesh.position.y = y; }
  }
  /** Where a boat or a boot touches the lava. Matches the picture. */
  heightAt(x: number, z: number): number {
    let h = 0; const t = this.wave.y;
    for (let i = 0; i < 4; i++) { const w = WAVES[i]; h += w[3] * Math.sin(x * w[0] + z * w[1] + t * w[2]); }
    return this.y + h * this.amp;
  }
  /** Is this point over the lava? */
  contains(x: number, z: number): boolean {
    const dx = Math.abs(x - this.area.x) / this.area.z, dz = Math.abs(z - this.area.y) / this.area.w;
    return this.shape === 0 || (this.shape === 1 ? dx <= 1 && dz <= 1 : dx * dx + dz * dz <= 1);
  }
  /** Units per second. */
  setFlow(x: number, z: number): void { this.flowV.set(x, z); }
  setOpen(v: number): void { this.look.x = v; }
  setGlow(v: number): void { this.look.z = v; }
  /** Something fell in. power 1 = a hero, 3 = a boulder, 0.3 = a pebble. */
  splash(pos: THREE.Vector3, power = 1): void {
    const s = this.splashes[this.splashNext]; this.splashNext = (this.splashNext + 1) % MAX_SPLASH;
    const t = env.time.value; s.set(pos.x, pos.z, t, power); this.splashUntil = t + 2.7;
    this.tmp.set(pos.x, this.heightAt(pos.x, pos.z), pos.z);
    this.onSplash?.(this.tmp, power, false);
  }
  /** Called by Fx. */
  update(dt: number, camera: THREE.Camera): void {
    const t = env.time.value;
    this.y = this.rate > 0 ? damp(this.y, this.target, this.rate, dt) : this.target;
    this.mesh.position.y = this.y;
    this.wave.y = t; this.look.w = t;
    this.flowOff.x += this.flowV.x * dt; this.flowOff.y += this.flowV.y * dt;
    this.mat.uniforms.uSplashOn.value = t < this.splashUntil ? 1 : 0;
    if (this.light) {
      lavaUniforms.level.value = this.y; lavaUniforms.strength.value = this.lightStrength;
      lavaUniforms.area.value.copy(this.area);
    }
    if (this.bubbles) this.updateBubbles(dt, camera);
  }

  private makeBubbles(count: number): THREE.InstancedMesh {
    const geo = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    this.aB = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aAge = new THREE.InstancedBufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aB', this.aB); geo.setAttribute('aAge', this.aAge);
    const m = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      name: 'lava-bubbles', vertexShader: BUBBLE_VERT, fragmentShader: BUBBLE_FRAG,
      uniforms: { ...envRefs(), ...crustRefs(), uLook: { value: this.look } },
    }), count);
    m.frustumCulled = false; m.name = 'lava-bubbles';
    for (let i = 0; i < count; i++) this.bub.push({ x: 0, z: 0, r: 0, age: 1, life: 0.01 + i * 0.35 });
    this.scene.add(m);
    return m;
  }
  private updateBubbles(dt: number, camera: THREE.Camera): void {
    const a = this.aB.array as Float32Array, g = this.aAge.array as Float32Array, e = camera.matrixWorld.elements;
    for (let i = 0; i < this.bub.length; i++) {
      const b = this.bub[i]; b.age += dt / b.life;
      if (b.age >= 1) {
        if (b.r > 0) { this.tmp.set(b.x, this.heightAt(b.x, b.z) + b.r * 0.5, b.z); this.onSplash?.(this.tmp, b.r * 0.55, true); }
        // somewhere in front of the camera, nearer ones are smaller and more often
        const d = 4 + 42 * Math.random() ** 1.4, an = Math.atan2(-e[8], -e[10]) + (Math.random() - 0.5) * 1.9;
        const h = Math.max(0, Math.abs(e[13] - this.y) - 6);
        b.x = e[12] + Math.sin(an) * (d + h); b.z = e[14] + Math.cos(an) * (d + h);
        b.r = this.contains(b.x, b.z) && h < 70 ? 0.18 + 0.5 * Math.random() ** 2 + d * 0.008 : 0;
        b.age = 0; b.life = 1.1 + Math.random() * 2.2 + b.r;
      }
      a[i * 4] = b.x; a[i * 4 + 1] = this.heightAt(b.x, b.z); a[i * 4 + 2] = b.z; a[i * 4 + 3] = b.r; g[i] = b.age;
    }
    this.aB.needsUpdate = true; this.aAge.needsUpdate = true;
  }
  dispose(): void {
    this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mat.dispose();
    if (this.bubbles) { this.scene.remove(this.bubbles); this.bubbles.geometry.dispose(); (this.bubbles.material as THREE.Material).dispose(); this.bubbles.dispose(); }
  }
}

export interface LavafallOptions {
  /** The way down, from the lip to the foot. Two points are enough; more bend it. */
  points: THREE.Vector3[];
  width: number;
  /** Width at the foot. Default 1.25 × width. */
  widthEnd?: number;
  /** Which way the front looks. Needed only when the fall is exactly vertical. */
  facing?: THREE.Vector3;
  /** Units per second. Default 5. */
  speed?: number;
  /** 0 crusty .. 1 bright. Default 0.5. */
  open?: number;
  glow?: number;
  /** How round the stream is, share of the width. Default 0.22. */
  thickness?: number;
}
/** A glowing stream down a cliff or a slope. */
export class Lavafall {
  readonly mesh: THREE.Mesh;
  readonly foot = new THREE.Vector3();
  readonly lip = new THREE.Vector3();
  private readonly look: THREE.Vector4;
  constructor(private readonly scene: THREE.Object3D, o: LavafallOptions) {
    const curve = new THREE.CatmullRomCurve3(o.points, false, 'centripetal');
    const len = curve.getLength(), rows = Math.max(6, Math.min(160, Math.round(len / 0.7))), cols = 10;
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], ac: number[] = [], tan: number[] = [], idx: number[] = [];
    const T = new THREE.Vector3(), S = new THREE.Vector3(), N = new THREE.Vector3(), P = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), nn = new THREE.Vector3();
    const face = o.facing?.clone().normalize() ?? new THREE.Vector3().subVectors(o.points[o.points.length - 1], o.points[0]).setY(0).normalize();
    if (face.lengthSq() < 0.5) face.set(0, 0, 1);
    const side = new THREE.Vector3().crossVectors(up, face).normalize();
    for (let i = 0; i <= rows; i++) {
      const k = i / rows; curve.getPointAt(k, P); curve.getTangentAt(k, T);
      S.crossVectors(up, v.copy(T).setY(0)); if (S.length() < 0.25) S.copy(side); else S.normalize();
      N.crossVectors(T, S).normalize(); if (N.dot(face) + N.y < 0) N.negate();
      const w = ((o.width + ((o.widthEnd ?? o.width * 1.25) - o.width) * k) / 2) * (0.9 + 0.1 * Math.sin(k * 9 + 1));
      for (let j = 0; j <= cols; j++) {
        const x = (j / cols) * 2 - 1, th = (o.thickness ?? 0.22) * w * 2 * Math.sqrt(Math.max(0, 1 - x * x));
        v.copy(P).addScaledVector(S, x * w).addScaledVector(N, th);
        nn.copy(N).addScaledVector(S, x * 1.1).normalize();
        pos.push(v.x, v.y, v.z); nor.push(nn.x, nn.y, nn.z); uv.push(x * w, k * len); ac.push(x, w); tan.push(T.x, T.y, T.z);
        if (i < rows && j < cols) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aAcross', new THREE.Float32BufferAttribute(ac, 2));
    g.setAttribute('tangentF', new THREE.Float32BufferAttribute(tan, 3)); g.setIndex(idx);
    this.look = new THREE.Vector4(o.open ?? 0.5, 1, o.glow ?? 1, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'lavafall', vertexShader: FALL_VERT, fragmentShader: FALL_FRAG, side: THREE.DoubleSide,
      uniforms: { ...envRefs(), ...crustRefs(), uLook: { value: this.look }, uFall: { value: new THREE.Vector2(o.speed ?? 5, 0) }, uLen: { value: len } },
    }));
    this.mesh.name = 'lavafall'; g.computeBoundingSphere(); g.boundingSphere!.radius += o.width;
    this.lip.copy(o.points[0]); this.foot.copy(o.points[o.points.length - 1]);
    scene.add(this.mesh);
  }
  update(): void { this.look.w = env.time.value; }
  dispose(): void { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
