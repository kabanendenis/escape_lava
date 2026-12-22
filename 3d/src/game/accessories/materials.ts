// The three materials of a dressed hero: the body (KayKit palette, repainted), the solid gear (vertex colours with their own
// roughness, metal and glow) and the air layer (fire, glass, breath, sparks). Every outfit has its own copies, but all of them share
// three shader programs, so putting on a new skin never compiles anything.
import * as THREE from 'three';
import { Assets } from '../../core/assets';

export interface LookUniforms {
  uT: { value: number };
  /** 0..1: see-through screen door while the hero cannot be hit. */
  uGhost: { value: number };
  /** Loudness of the inner light, 1 = as painted. */
  uGlow: { value: number };
}
export const lookUniforms = (): LookUniforms => ({ uT: { value: 0 }, uGhost: { value: 0 }, uGlow: { value: 1 } });

const GHOST = /* glsl */`
  if (uGhost > 0.0) { vec2 gp = floor(mod(gl_FragCoord.xy, 4.0)); float gb = mod(gp.x + gp.y, 2.0) * 0.5 + mod(floor(gp.x * 0.5) + floor(gp.y * 0.5), 2.0) * 0.25 + 0.12; if (gb < uGhost) discard; }`;
/** Light over time. m = beat code + phase, see Sculpt. */
const BEAT = /* glsl */`
float elkHash(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
float elkBass(float t) { float b = fract(t * 2.1); return exp(-b * 5.0) + 0.55 * exp(-fract(b * 2.0 + 0.5) * 7.0) * step(0.5, b); }
float elkBeat(float code, float t) {
  float k = floor(code + 0.002), p = code - k;
  if (k < 0.5) return 1.0;
  if (k < 1.5) return 0.72 + 0.34 * sin(t * 2.2 + p * 6.283);
  if (k < 2.5) return 0.16 + 1.15 * smoothstep(0.15, 0.75, sin(t * 3.4 + p * 6.283) * 0.5 + 0.5);
  if (k < 3.5) return 0.35 + 1.1 * elkBass(t - p * 0.12);
  if (k < 4.5) return 0.82 + 0.18 * sin(t * 11.0 + p * 40.0) + 0.16 * sin(t * 17.3 + p * 17.0);
  return 0.62 + 0.5 * sin(t * 1.7 + p * 6.283) * sin(t * 0.9 + p * 9.0);
}`;

/** Adds the ghost to a hero's own (already patched) material. */
export function bodyMaterial(m: THREE.MeshStandardMaterial, u: LookUniforms): void {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r); Object.assign(s.uniforms, { uGhost: u.uGhost });
    s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uGhost;\nvoid main() {' + GHOST);
  };
  m.customProgramCacheKey = () => `${key}|wardrobe`;
}

/** Vertex-coloured gear. aMat = roughness, metalness, glow, beat. Weapons (`skinned` false) leave the ghost out: `discard` costs speed. */
export function gearMaterial(u: LookUniforms, skinned = true): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.name = 'gear';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('void main() {', `attribute vec4 aMat; varying vec4 vMat; uniform float uT;\n${BEAT}\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  vMat = vec4(aMat.xyz, elkBeat(aMat.w, uT));
  if (aMat.w >= 3.0 && aMat.w < 4.0) transformed += normal * 0.035 * max(0.0, vMat.w - 0.35) * step(0.01, aMat.z);
  if (aMat.w >= 4.0 && aMat.w < 5.0) { float lk = aMat.w - 4.0; lk *= lk * 0.10; transformed += vec3(sin(uT * 6.3 + position.y * 5.0 + position.x * 3.0), 0.5 * sin(uT * 8.1 + position.x * 6.0), cos(uT * 5.2 + position.y * 4.0 + position.z * 3.0)) * lk; }`);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `varying vec4 vMat; uniform float uGhost, uGlow;\nvoid main() {${skinned ? GHOST : ''}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = vMat.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = vMat.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vMat.z * vMat.w * uGlow; diffuseColor.rgb *= 1.0 - 0.5 * min(vMat.z, 1.0);');
  };
  m.customProgramCacheKey = () => `gear${skinned ? 1 : 0}`;
  return Assets.patch(m) as THREE.MeshStandardMaterial;
}

const AIR_VERT = /* glsl */`
attribute vec4 aMat; attribute vec3 color; uniform float uT;
varying vec4 vF; varying vec3 vCol; varying vec2 vU; varying vec3 vN; varying vec3 vV; varying float vLife;
#include <common>
#include <skinning_pars_vertex>
void main() {
  vF = aMat; vCol = color; vU = uv; vLife = 1.0;
  vec3 transformed = position; vec3 objectNormal = normal; bool mote = aMat.x > 3.5;
  if (aMat.x < 0.5) { float s = uv.y * uv.y; float ph = aMat.y * 6.283 + position.x * 3.0; transformed += vec3(sin(uT * 7.0 + ph), 0.35 * sin(uT * 9.0 + ph * 1.7), cos(uT * 6.1 + ph * 1.3)) * 0.07 * s; }
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  if (mote) {
    float t = fract(uT * aMat.w + aMat.y); vLife = t; float w = aMat.y * 40.0;
    transformed += normal * t + vec3(sin(uT * 1.7 + w), 0.0, cos(uT * 1.4 + w * 1.3)) * 0.09 * (0.4 + t);
  }
  vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
  if (mote) {
    float k = length(modelMatrix[1].xyz) * aMat.z * smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.65, 1.0, vLife));
    float a = aMat.x > 4.5 && aMat.x < 5.5 ? uT * 1.3 + aMat.y * 20.0 : 0.0; mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * uv * k;
  }
  vN = normalize(normalMatrix * objectNormal); vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const AIR_FRAG = /* glsl */`
uniform float uT, uGhost, uGlow; varying vec4 vF; varying vec3 vCol; varying vec2 vU; varying vec3 vN; varying vec3 vV; varying float vLife;
float h2(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 c = vCol; float a = 0.0, add = 0.0, k = vF.x;
  if (k < 0.5) { // fire: tongues torn out of a sheet, hot at the foot
    float x = vU.x * vF.w, v = vU.y, s = vF.y * 17.0;
    float n = ns(vec2(x * 2.2 + s, v * 2.4 - uT * 2.6)) * 0.62 + ns(vec2(x * 4.6 - s, v * 4.6 - uT * 4.4)) * 0.38;
    float hw = max(0.05, 1.04 - 0.86 * v * v), q = vU.x / hw; float side = 1.0 - q * q; float m = side * (1.12 - v) + (n - 0.52) * (0.35 + 1.25 * v) - v * 0.18;
    a = smoothstep(0.12, 0.26, m) * (1.0 - smoothstep(0.80, 1.0, v)) * smoothstep(0.0, 0.05, v + 0.03); float core = smoothstep(0.42, 0.74, m);
    c = c * 1.5 + core * (c * 1.3 + vec3(0.16, 0.12, 0.03)); c *= vF.z * uGlow; add = 0.10 + 0.30 * core; a *= 0.92;
  } else if (k < 1.5) { // glass
    vec3 n = normalize(vN), e = normalize(vV); if (!gl_FrontFacing) n = -n; float fr = pow(1.0 - clamp(dot(n, e), 0.0, 1.0), 2.4);
    float w = !gl_FrontFacing ? smoothstep(0.045, 0.02, abs(length(n.xy - vec2(0.02, 0.02)) - 0.74)) * smoothstep(0.35, 0.75, dot(normalize(n.xy + 1e-4), normalize(vec2(-0.7, 0.72)))) * step(0.0, n.z) : 0.0; w += !gl_FrontFacing ? 0.8 * smoothstep(0.075, 0.05, length(n.xy - vec2(-0.30, 0.66))) : 0.0;
    c = c * (0.35 + fr * 1.5) + vec3(1.0) * w * 0.9; a = clamp(0.06 + fr * 0.62 + w * 0.7, 0.0, 1.0) * vF.z; add = 0.35;
  } else if (k < 2.5) { // cold breath, mist
    float t = fract(uT * 0.32 + vF.y), v = vU.y; float n = ns(vec2(vU.x * 1.6 + vF.y * 9.0, v * 2.4 - uT * 1.1)) * 0.6 + ns(vec2(vU.x * 3.5, v * 5.0 - uT * 2.0)) * 0.4;
    float puff = vF.w > 1.5 ? 1.0 : smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.35, 0.75, t)) * smoothstep(t * 2.6, t * 2.6 - 0.5, v);
    a = (1.0 - vU.x * vU.x) * (1.0 - v) * smoothstep(0.30, 0.75, n + 0.12) * puff * vF.z * smoothstep(0.0, 0.1, v + 0.02); add = 0.3;
  } else if (k < 3.5) { // a band of light with runs of brightness
    float x = vU.x * vF.w, v = vU.y; float run = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(x * 6.283 - uT * 2.4 + vF.y * 6.283), 3.0);
    a = pow(max(0.0, 1.0 - abs(v * 2.0 - 1.0)), 1.6) * run; c *= vF.z * uGlow; add = 0.85;
  } else { // specks
    float r = length(vU); 
    if (k < 4.5) { a = smoothstep(1.0, 0.0, r); a = smoothstep(0.0, 0.5, a); c *= 1.9; add = 0.35; }
    else if (k < 5.5) { float an = atan(vU.y, vU.x), arm = abs(sin(an * 3.0)); a = smoothstep(0.30 + 0.12 * (1.0 - r), 0.0, arm * r * 1.7) * smoothstep(1.0, 0.8, r) + smoothstep(0.3, 0.1, r); a = min(a, 1.0) * 0.95; c *= 1.35; add = 0.2; }
    else { float s = max(0.0, 1.0 - abs(vU.x) * (1.0 + 9.0 * abs(vU.y))) * max(0.0, 1.0 - abs(vU.y) * (1.0 + 9.0 * abs(vU.x))); a = min(1.0, s * 1.6); c *= 2.6; add = 0.8; }
    c *= uGlow;
  }
  a *= 1.0 - uGhost * 0.7; if (a < 0.004) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}`;

/** Fire, glass, breath and sparks. One draw call for all of them together. */
export function airMaterial(u: LookUniforms): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    name: 'air', vertexShader: AIR_VERT, fragmentShader: AIR_FRAG, uniforms: { ...u }, side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, premultipliedAlpha: true,
  });
  return m;
}
