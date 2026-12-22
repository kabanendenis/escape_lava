// Shaders of the block world. One lighting function for terrain, flying blocks and water; a second program for lava.
// All materials share the same uniform objects, so the world sets a value once.
import * as THREE from 'three';
import { LAYERS, LAYER_PROPS } from './blocks';

export interface VoxelUniforms {
  tAlbedo: THREE.IUniform<THREE.DataArrayTexture | null>; tNormal: THREE.IUniform<THREE.DataArrayTexture | null>;
  tLight: THREE.IUniform<THREE.Data3DTexture | null>; tSun: THREE.IUniform<THREE.DataTexture | null>; tNoise: THREE.IUniform<THREE.DataTexture | null>;
  uDims: THREE.IUniform<THREE.Vector3>; uTime: THREE.IUniform<number>; uSea: THREE.IUniform<number>;
  /** Warning line on the land: height of the next tide, strength 0..1. */ uTide: THREE.IUniform<THREE.Vector2>;
  /** Light from the open sky, from the ground (bounce), and the darkest a cave gets. Linear. */
  uSky: THREE.IUniform<THREE.Color>; uBounce: THREE.IUniform<THREE.Color>; uCave: THREE.IUniform<THREE.Color>;
  uFlashPos: THREE.IUniform<THREE.Vector4[]>; uFlashCol: THREE.IUniform<THREE.Vector3[]>; uFlashN: THREE.IUniform<number>;
  uLayer: THREE.IUniform<THREE.Vector4[]>; uLavaLight: THREE.IUniform<number>;
}
export function createUniforms(): VoxelUniforms {
  const layers: THREE.Vector4[] = []; for (let i = 0; i < 64; i++) { const p = LAYER_PROPS[LAYERS[i]] ?? [0, 0, 0, 0.04]; layers.push(new THREE.Vector4(p[0], p[1], p[2], p[3])); }
  return {
    tAlbedo: { value: null }, tNormal: { value: null }, tLight: { value: null }, tSun: { value: null }, tNoise: { value: null },
    uDims: { value: new THREE.Vector3(1, 1, 1) }, uTime: { value: 0 }, uSea: { value: 0 }, uTide: { value: new THREE.Vector2(0, 0) },
    uSky: { value: new THREE.Color(0.62, 0.8, 1.05) }, uBounce: { value: new THREE.Color(0.3, 0.25, 0.18) }, uCave: { value: new THREE.Color(0.026, 0.034, 0.042) },
    uFlashPos: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uFlashCol: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) }, uFlashN: { value: 0 },
    uLayer: { value: layers }, uLavaLight: { value: 1 },
  };
}

const COMMON_VERT = /* glsl */`
#include <common>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
uniform float uTime; uniform vec4 uLayer[64]; uniform float uSea;
varying vec3 vPos;
void finish(vec3 world, vec3 n) {
  vec4 mvPosition = viewMatrix * vec4(world, 1.0);
  vPos = world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vDirectionalShadowCoord[0] = directionalShadowMatrix[0] * vec4(world + n * directionalLightShadows[0].shadowNormalBias, 1.0);
  #endif
}
vec3 sway(vec3 p, float k) {
  float t = uTime * 1.5 + p.x * 0.45 + p.z * 0.37;
  return p + k * vec3(sin(t) * 0.055 + sin(t * 2.7 + p.y * 1.3) * 0.02, sin(t * 1.3 + p.x) * 0.018, cos(t * 0.9 + p.y) * 0.05);
}
`;
const DECODE = /* glsl */`
attribute uvec2 data;
const vec3 NORMALS[8] = vec3[8](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1), vec3(0,1,0), vec3(0,1,0));
#ifdef USE_BATCHING
uniform sampler2D tSections;
vec4 section() { int p = gl_VertexID >> 7; return texelFetch(tSections, ivec2(p & 63, p >> 6), 0); }
#endif
vec3 toWorld(vec3 p) {
  #ifdef USE_BATCHING
    return p + section().xyz;
  #else
    return (modelMatrix * vec4(p, 1.0)).xyz;
  #endif
}
vec3 blockPos() { return vec3(float(data.x & 1023u), float((data.x >> 10) & 1023u), float((data.x >> 20) & 1023u)) * 0.0625 - 4.0; }
`;

export const TERRAIN_VERT = /* glsl */`
${COMMON_VERT}
${DECODE}
flat varying vec3 vN; flat varying float vLayer; flat varying vec4 vProps; flat varying float vCard;
varying float vAo; varying vec4 vEdge; varying vec2 vCorner;
void main() {
  uint b = data.y; uint layer = b & 255u, n = (b >> 8) & 7u, c = (b >> 11) & 3u, e = (b >> 23) & 15u;
  float w = float((b >> 13) & 31u) + 1.0, h = float((b >> 18) & 31u) + 1.0;
  float u = (c == 1u || c == 2u) ? 1.0 : 0.0, v = c >= 2u ? 1.0 : 0.0;
  vProps = uLayer[layer]; vLayer = float(layer); vN = NORMALS[n]; vCard = n == 6u ? 1.0 : 0.0; vCorner = vec2(u, v);
  vAo = float(data.x >> 30) / 3.0;
  vEdge = vec4((e & 1u) > 0u ? u * w : 9.0, (e & 2u) > 0u ? (1.0 - u) * w : 9.0, (e & 4u) > 0u ? v * h : 9.0, (e & 8u) > 0u ? (1.0 - v) * h : 9.0);
  vec3 p = toWorld(blockPos());
  if (vProps.z > 0.0) p = sway(p, vProps.z * (vProps.y == 4.0 && vCard > 0.5 ? v * 1.4 : 1.0));
  if (vProps.y == 7.0) p.y -= 0.14;
  finish(p, vN);
}`;

/** Flying blocks, drops, crumbs: a unit cube per instance. */
export const CUBE_VERT = /* glsl */`
${COMMON_VERT}
attribute vec4 iPos;   // centre, size
attribute vec4 iQuat;
attribute vec4 iTex;   // top, side, bottom layer, crop (1 = whole texture)
attribute vec2 iFx;    // white flash, random
flat varying vec3 vN; flat varying float vLayer; flat varying vec4 vProps; varying vec3 vLocal; flat varying vec3 vLN; flat varying vec4 vInst; flat varying vec4 vQuat;
vec3 rot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main() {
  vLN = normal; vN = rot(iQuat, normal); vQuat = iQuat;
  float layer = normal.y > 0.5 ? iTex.x : normal.y < -0.5 ? iTex.z : iTex.y;
  vLayer = layer; vProps = uLayer[int(layer + 0.5)]; vLocal = position + 0.5; vInst = vec4(iFx, iTex.w, iPos.w);
  finish(iPos.xyz + rot(iQuat, position * iPos.w), vN);
}`;

const LIGHT_PARS = /* glsl */`
#include <common>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
precision highp sampler3D; precision highp sampler2DArray;
uniform sampler3D tLight; uniform sampler2D tSun; uniform sampler2D tNoise;
uniform vec3 uDims; uniform float uTime; uniform vec3 uSky; uniform vec3 uBounce; uniform vec3 uCave; uniform float uLavaLight; uniform vec2 uTide;
uniform vec4 uFlashPos[4]; uniform vec3 uFlashCol[4]; uniform int uFlashN;
varying vec3 vPos;

float p5(float x) { x = clamp(1.0 - x, 0.0, 1.0); float y = x * x; return y * y * x; }
vec4 lightField(vec3 p) { return texture(tLight, vec3(p.x / uDims.x, p.z / uDims.z, p.y / uDims.y)); }
/** Black-body ramp shared by lava, embers and hot rock. t 0..1 */
vec3 blackBody(float t) {
  vec3 c = mix(vec3(0.010, 0.006, 0.006), vec3(0.24, 0.012, 0.002), smoothstep(0.14, 0.4, t));
  c = mix(c, vec3(1.25, 0.15, 0.010), smoothstep(0.36, 0.62, t));
  c = mix(c, vec3(2.9, 0.72, 0.06), smoothstep(0.6, 0.84, t));
  return mix(c, vec3(5.2, 2.5, 0.6), smoothstep(0.84, 1.0, t));
}
float sunShadow(vec3 p, float sky) {
  vec2 q = p.xz / uDims.xz;
  float far = (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) ? 1.0 : clamp((p.y + 0.6 - texture(tSun, q).r * 127.5) * 0.9 + 0.1, 0.0, 1.0);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec3 c = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w; vec2 e = min(c.xy, 1.0 - c.xy);
    float in0 = c.z < 1.0 ? smoothstep(0.0, 0.06, min(e.x, e.y)) : 0.0;
    if (in0 > 0.0) {
      DirectionalLightShadow s = directionalLightShadows[0];
      far = mix(far, getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[0]), in0);
    }
  #endif
  return far * smoothstep(0.02, 0.4, sky);
}
vec3 skyColor(vec3 d) { return mix(uBounce, uSky, smoothstep(-0.25, 0.35, d.y)); }

struct Surface { vec3 albedo; vec3 normal; float rough; float metal; float ao; float through; };
/** Everything that lights a surface: sun with shadow, sky, bounce, lava and torches from the light field, explosions. */
vec3 shade(Surface s, vec3 flatN, vec4 lf, vec3 V) {
  float sky = pow(lf.r, 1.7), ao = s.ao;
  vec3 N = s.normal, col = vec3(0.0), spec = mix(vec3(0.04), s.albedo, s.metal), diff = s.albedo * (1.0 - s.metal);
  // Sky and bounce.
  vec3 amb = mix(uBounce, uSky, N.y * 0.5 + 0.5) * sky + uCave;
  // Lava glows deep orange far away and yellow close by, and it breathes a little.
  float g = lf.g, flick = 0.93 + 0.07 * sin(uTime * 2.3 + vPos.x * 0.21 + sin(vPos.z * 0.17 + uTime * 1.1) * 2.0);
  // The field has no direction of its own: compare with the light one step along the normal, so that relief shows by lava light too.
  vec4 step1 = lf.g + lf.b + lf.a > 0.08 ? lightField(vPos + flatN * 0.6 + N * 1.1) - lf : vec4(0.0); vec3 turn = clamp(0.92 + step1.gba * 5.5, 0.42, 1.55);
  vec3 warm = mix(vec3(1.0, 0.11, 0.010), vec3(1.0, 0.30, 0.05), g) * (pow(g, 2.4) * 2.7 * flick * uLavaLight * turn.x);
  vec3 torch = vec3(1.0, 0.56, 0.21) * pow(lf.a, 2.3) * 1.7 * turn.z, cool = vec3(0.06, 0.8, 0.72) * pow(lf.b, 2.6) * 0.85 * turn.y;
  amb += (warm + torch + cool) * (1.0 - 0.55 * smoothstep(0.55, 1.0, lf.r));
  col += diff * amb * ao;
  float a2 = s.rough * s.rough; a2 *= a2;
  #if NUM_DIR_LIGHTS > 0
    vec3 L = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
    float nl = dot(N, L), fl = dot(flatN, L), face = smoothstep(-0.02, 0.12, fl);
    float vis = (max(nl, 0.0) * face + s.through) > 0.0 ? sunShadow(vPos, lf.r) : 0.0;
    vec3 sun = directionalLights[0].color * vis;
    vec3 H = normalize(L + V + 1e-5); float nh = max(dot(N, H), 0.0), d = nh * nh * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159 * d * d), k = (s.rough + 1.0) * (s.rough + 1.0) * 0.125, nv = max(dot(N, V), 0.05), nlp = max(nl, 0.0) * face;
    float G = 1.0 / ((nlp * (1.0 - k) + k) * (nv * (1.0 - k) + k) * 4.0), vh = max(dot(V, H), 0.0);
    vec3 F = spec + (1.0 - spec) * p5(vh);
    col += sun * nlp * mix(1.0, ao, 0.45) * (diff * RECIPROCAL_PI + min(D * G, 24.0) * F);
    col += sun * s.through * s.albedo * RECIPROCAL_PI * (0.35 + 1.6 * pow(max(dot(-V, L), 0.0), 3.0));
  #endif
  // Smooth things mirror the sky and the lava around them.
  float gloss = (1.0 - s.rough); gloss *= gloss;
  if (gloss > 0.02) {
    vec3 R = reflect(-V, N); float fr = p5(dot(N, V));
    col += (skyColor(R) * sky + (warm + torch) * 0.5 + cool * 0.5) * (spec + (max(vec3(1.0 - s.rough), spec) - spec) * fr) * gloss * ao;
  }
  for (int i = 0; i < uFlashN; i++) {
    vec3 d = uFlashPos[i].xyz - vPos; float r = length(d), f = max(0.0, 1.0 - r / uFlashPos[i].w);
    col += diff * uFlashCol[i] * f * f * (0.35 + 0.65 * max(dot(N, d / max(r, 0.01)), 0.0)) * ao;
  }
  return col;
}
float hash31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
`;

export const TERRAIN_FRAG = /* glsl */`
${LIGHT_PARS}
uniform sampler2DArray tAlbedo; uniform sampler2DArray tNormal; uniform float uOpacity; uniform vec3 uTint;
flat varying vec3 vN; flat varying float vLayer; flat varying vec4 vProps;
#ifdef CUBE
  varying vec3 vLocal; flat varying vec3 vLN; flat varying vec4 vInst; flat varying vec4 vQuat;
  vec3 rot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
#else
  flat varying float vCard; varying float vAo; varying vec4 vEdge; varying vec2 vCorner;
#endif
void main() {
  vec3 V = normalize(cameraPosition - vPos);
  #ifdef CUBE
    vec3 fn = vLN, sp = vLocal * vInst.z + vec3(fract(vInst.y * 7.3), fract(vInst.y * 3.7), fract(vInst.y * 5.1)) * (1.0 - vInst.z); float h = vInst.y;
  #else
    vec3 fn = vN, sp = vPos; float h = hash31(floor(vPos - vN * 0.5) + 0.5);
  #endif
  // Texture axes of this face: v is up, u runs to the viewer's right, so writing is never mirrored.
  vec3 T, Bt; vec2 uv;
  if (abs(fn.y) > 0.5) { T = vec3(1.0, 0.0, 0.0); Bt = vec3(0.0, 0.0, -fn.y); uv = vec2(sp.x, -sp.z * fn.y); }
  else if (abs(fn.x) > 0.5) { T = vec3(0.0, 0.0, -fn.x); Bt = vec3(0.0, 1.0, 0.0); uv = vec2(-sp.z * fn.x, sp.y); }
  else { T = vec3(fn.z, 0.0, 0.0); Bt = vec3(0.0, 1.0, 0.0); uv = vec2(sp.x * fn.z, sp.y); }
  #ifndef CUBE
    if (vCard > 0.5) uv = vCorner;
  #endif
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  // Natural blocks turn their texture by a random quarter, so large areas do not show a grid.
  if (vProps.x > 0.5) {
    float q = floor(h * 3.999); vec2 r = q < 1.0 ? vec2(1.0, 0.0) : q < 2.0 ? vec2(0.0, 1.0) : q < 3.0 ? vec2(-1.0, 0.0) : vec2(0.0, -1.0); mat2 m = mat2(r.x, r.y, -r.y, r.x);
    uv = m * uv; dx = m * dx; dy = m * dy; vec3 t0 = T; T = t0 * r.x - Bt * r.y; Bt = t0 * r.y + Bt * r.x;
  }
  float kind = vProps.y;
  vec4 tex = textureGrad(tAlbedo, vec3(uv, vLayer), dx, dy);
  float px = max(length(dx), length(dy));           // blocks per pixel
  #ifdef CUTOUT
    float lod = max(0.0, log2(px * TILE)), cover = tex.a * (1.0 + lod * 0.28);
    // A flower right before the lens would fill the picture: plants and loose leaves thin out near the eye.
    if (vCard > 0.5 && vProps.z > 0.0) { float e = length(cameraPosition - vPos); if (e < 2.6 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) >= smoothstep(1.1, 2.6, e)) discard; }
    // Leaf blocks are full: between the leaves one sees the dark inside. Loose cards and plants are really cut out.
    bool full = kind == 4.0 && vCard < 0.5; if (cover < 0.5) { if (!full) discard; tex.rgb *= 0.5; }
  #endif
  vec4 nm = textureGrad(tNormal, vec3(uv, vLayer), dx, dy);
  vec3 alb = tex.rgb; float near = 1.0 - smoothstep(0.012, 0.05, px);
  alb *= 1.0 + (fract(h * 17.31) - 0.5) * 2.0 * vProps.w;
  if (kind == 5.0 || kind == 4.0) { // living green drifts between warm meadows and cool shade
    vec4 no = textureLod(tNoise, vPos.xz * 0.0121, 1.0); float g = kind == 4.0 ? 0.55 : smoothstep(0.0, 0.08, alb.g - alb.r);
    alb *= mix(vec3(1.0), mix(vec3(0.72, 0.98, 0.86), vec3(1.26, 1.07, 0.66), no.r), g * step(alb.b, alb.g));
    alb *= 0.88 + 0.24 * no.a;
  }
  vec2 b = (nm.xy * 2.0 - 1.0) * near; vec3 N = normalize(fn * sqrt(max(0.05, 1.0 - dot(b, b))) + T * b.x + Bt * b.y);
  float ao = 1.0;
  #ifdef CUBE
    vec3 e3 = min(vLocal, 1.0 - vLocal) * vInst.w; vec3 bev = (1.0 - smoothstep(0.0, 0.06 * vInst.w + 0.01, e3)) * sign(vLocal - 0.5) * (1.0 - abs(fn)); N = normalize(N + bev * 0.7);
    N = rot(vQuat, N); alb *= 1.0 + 0.2 * dot(abs(bev), vec3(1.0));
  #else
    ao = vAo * vAo * 0.28 + vAo * 0.5 + 0.22;
    if (vCard < 0.5 && min(min(vEdge.x, vEdge.y), min(vEdge.z, vEdge.w)) < 0.12 && px < 0.09) {
      // Rounded edges where a block ends in the open: the normal leans outwards and catches the sun.
      vec3 A = abs(fn.y) > 0.5 ? vec3(1.0, 0.0, 0.0) : abs(fn.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), C = abs(fn.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
      float bw = 0.085 + 0.018 * (tex.g - 0.4); vec4 e = 1.0 - smoothstep(vec4(0.0), vec4(bw), vEdge); float fade = 1.0 - smoothstep(0.03, 0.09, px);
      vec3 lean = (A * (e.y - e.x) + C * (e.w - e.z)) * fade; float m = max(max(e.x, e.y), max(e.z, e.w)) * fade;
      N = normalize(N + lean * 0.95); alb = mix(alb, alb * 1.22 + 0.018, m * 0.8);
    }
  #endif
  #ifdef CUBE
    vec4 lf = lightField(vPos);
  #else
    vec4 lf = lightField(vPos + vN * (vCard > 0.5 ? 0.1 : 0.5));
  #endif
  Surface s; s.albedo = alb; s.normal = N; s.rough = clamp(mix(0.95, nm.b, 0.25 + 0.75 * near), 0.06, 1.0); s.metal = 0.0; s.ao = ao; s.through = 0.0;
  vec3 glow = vec3(0.0); float alpha = tex.a;
  if (kind == 1.0) { s.metal = smoothstep(0.3, 0.7, nm.a); s.rough = mix(s.rough, 0.28, s.metal); }
  else if (kind == 4.0) { s.through = 0.42; s.normal = normalize(N + vec3(0.0, 0.5, 0.0)); }
  else if (kind == 7.0) {
    vec2 w = vPos.xz * 0.09; vec4 n1 = texture(tNoise, w + uTime * vec2(0.012, 0.009)), n2 = texture(tNoise, w * 1.9 - uTime * vec2(0.014, -0.01));
    vec2 k = vec2(n1.r + n2.b - 1.0, n1.b + n2.r - 1.0); s.normal = normalize(vec3(k.x * 0.55, 1.0, k.y * 0.55)); s.rough = 0.08; s.albedo = mix(vec3(0.012, 0.16, 0.2), vec3(0.05, 0.42, 0.42), n1.r); float fr = p5(dot(s.normal, V)); alpha = mix(0.66, 0.96, fr); glow = skyColor(reflect(-V, s.normal)) * lf.r * fr * 0.7;
  } else if (kind == 8.0) { float fr = p5(abs(dot(N, V))); alpha = clamp(tex.a + fr * 0.5, 0.0, 1.0); }
  vec3 col = shade(s, vN, lf, V);
  float pulse = 0.82 + 0.18 * sin(uTime * 1.7 + vPos.x * 0.7 + vPos.z * 0.9 + vPos.y);
  if (kind == 2.0) glow += vLayer > ${LAYERS.indexOf('magma')}.5 ? vec3(3.4, 1.55, 0.42) * nm.a : blackBody(nm.a * (0.5 + 0.45 * pulse)) * smoothstep(0.02, 0.3, nm.a);
  else if (kind == 9.0) glow += blackBody(nm.a * (0.45 + 0.4 * pulse)) * smoothstep(0.05, 0.4, nm.a) * (vLayer == ${LAYERS.indexOf('charred')}.0 ? 1.3 : 0.35);
  else if (kind == 6.0) glow += vec3(0.01, 0.62, 0.52) * nm.a * nm.a * (0.6 + 0.3 * pulse) + vec3(0.1, 0.9, 0.75) * p5(dot(N, V)) * nm.a;
  if (near > 0.0 && (kind == 1.0 || kind == 6.0 || kind == 3.0) && nm.a > 0.3) {
    // Sparks of light that wake up as the player walks past.
    vec2 sq = uv * 30.0, sf = fract(sq) - 0.5; vec3 sc = vec3(floor(sq), dot(floor(sp), vec3(3.0, 5.0, 7.0))); float r = hash31(sc + 3.7); vec3 rn = normalize(vec3(r, fract(r * 57.0), fract(r * 131.0)) - 0.5); float tw = pow(abs(dot(rn, normalize(V + vec3(0.2, 0.5, 0.1)))), 90.0);
    glow += (kind == 1.0 ? vec3(5.0, 3.6, 1.3) : kind == 6.0 ? vec3(1.6, 5.0, 4.4) : vec3(1.8)) * tw * near * max(lf.r, max(lf.g, 0.35)) * step(0.55, fract(r * 311.0)) * (1.0 - smoothstep(0.05, 0.34, length(sf)));
  }
  col += glow;
  #ifdef CUBE
    col = mix(col, vec3(3.0, 2.8, 2.4), vInst.x);
  #endif
  #ifdef GHOST
    vec3 gf = fract(vPos); gf = min(gf, 1.0 - gf); float ge = max(min(gf.x, gf.y), min(max(gf.x, gf.y), gf.z)); // distance to the nearest edge of the block
    float gk = 1.0 - smoothstep(0.035, 0.06, ge); col = mix(col * uTint, uTint * 1.1, 0.25 + 0.6 * gk); alpha = mix(uOpacity * 0.3, 0.95, gk) * (0.85 + 0.15 * sin(uTime * 5.0));
  #endif
  if (!(col.r + col.g + col.b < 1e4)) col = alb * 0.2; // one bad pixel would turn the whole bloom black
  #if !defined(CUBE) && !defined(GHOST)
  if (uTide.y > 0.002) { // where the next tide will stop: a burning line, and a blush on everything below it
    float d = vPos.y - uTide.x, w = fwidth(vPos.y) + 0.015, line = 1.0 - smoothstep(0.06, 0.06 + w, abs(d)), under = step(d, 0.02) * (1.0 - smoothstep(0.0, 9.0, -d)) * (0.13 + 0.07 * sin(vPos.x * 0.5 + vPos.z * 0.4 - uTime * 3.0));
    col = mix(col, vec3(2.6, 0.32, 0.05) * (0.8 + 0.2 * sin(uTime * 6.0)), clamp(line * 0.9 + under, 0.0, 0.9) * uTide.y);
  }
  #endif
  #ifdef BLEND
    gl_FragColor = vec4(col, alpha);
  #else
    gl_FragColor = vec4(col, 1.0);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const DEPTH_FRAG = /* glsl */`
#include <common>
precision highp sampler2DArray;
#ifdef CUTOUT
uniform sampler2DArray tAlbedo; varying vec3 vUvl;
#endif
void main() {
  #ifdef CUTOUT
    if (texture(tAlbedo, vUvl).a < 0.4) discard;
  #endif
  gl_FragColor = vec4(1.0);
}`;
const DEPTH_VERT = /* glsl */`
#include <common>
uniform float uTime; uniform vec4 uLayer[64];
#ifdef CUTOUT
varying vec3 vUvl;
#endif
#ifdef CUBE
  attribute vec4 iPos; attribute vec4 iQuat;
#else
${DECODE}
#endif
void main() {
  #ifdef CUBE
    vec3 v = position * iPos.w, p = iPos.xyz + v + 2.0 * cross(iQuat.xyz, cross(iQuat.xyz, v) + iQuat.w * v);
  #else
    vec3 p = toWorld(blockPos());
    #ifdef CUTOUT
      uint n = (data.y >> 8) & 7u, c = (data.y >> 11) & 3u; vec2 uv = n < 2u ? p.zy : n < 4u ? p.xz : n == 6u ? vec2((c == 1u || c == 2u) ? 1.0 : 0.0, c >= 2u ? 1.0 : 0.0) : p.xy;
      vUvl = vec3(uv, float(data.y & 255u));
    #endif
  #endif
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const LAVA_VERT = /* glsl */`
${COMMON_VERT}
attribute uvec3 data; uniform float uGlideRate;
#ifdef USE_BATCHING
uniform sampler2D tSections;
vec4 section() { int p = gl_VertexID >> 7; return texelFetch(tSections, ivec2(p & 63, p >> 6), 0); }
#else
vec4 section() { return vec4(0.0); }
#endif
varying vec2 vFlow; varying vec3 vNrm; varying float vHeat; varying float vRim; flat varying float vKind; varying float vDepth;
void main() {
  #ifdef PLANE
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz; p.y = uSea; vFlow = vec2(0.0); vNrm = vec3(0.0, 1.0, 0.0); vHeat = 0.0; vRim = 0.0; vKind = 2.0; vDepth = 1.0;
  #else
    float to = float(data.x >> 12) / 31.0, from = float(data.z >> 16) / 31.0; uint b = data.y;
    vec4 sec = section(); vKind = float((b >> 12) & 3u); // the surface glides from its last height to the new one
    vec3 p = vec3(float(data.x & 63u), mix(from, to, clamp((uTime - sec.w) * uGlideRate, 0.0, 1.0)), float((data.x >> 6) & 63u)) + sec.xyz;
    if (vKind == 2.0) p.y = uSea;
    vFlow = (vec2(float(b & 63u), float((b >> 6) & 63u)) - 32.0) / 31.0;
    vNrm = vec3((float(data.z & 255u) - 128.0) / 127.0, 0.0, (float((data.z >> 8) & 255u) - 128.0) / 127.0); vNrm.y = sqrt(max(0.0, 1.0 - dot(vNrm.xz, vNrm.xz)));
    vHeat = float((b >> 16) & 15u) / 15.0; vRim = float((b >> 20) & 15u) / 15.0; vDepth = float((b >> 24) & 15u) / 15.0;
  #endif
  finish(p, vec3(0.0, 1.0, 0.0));
}`;

export const LAVA_FRAG = /* glsl */`
${LIGHT_PARS}
varying vec2 vFlow; varying vec3 vNrm; varying float vHeat; varying float vRim; flat varying float vKind; varying float vDepth;
/** x: crust thickness 0 (crack) .. 1 (plate), y: large slow shapes, z: grain */
vec3 crustAt(vec2 p) {
  const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8), R2 = mat2(0.28, -0.96, 0.96, 0.28);
  vec4 o = texture(tNoise, R2 * p * 0.0173), a = texture(tNoise, p * 0.043 + o.r * 0.05), b = texture(tNoise, R1 * p * 0.117 + a.r * 0.06);
  vec4 c = texture(tNoise, R1 * p * 0.29 + b.r * 0.08);
  return vec3(o.g * 0.36 + a.g * 0.34 + b.g * 0.19 + c.g * 0.11, mix(a.r, o.r, 0.5), b.b * 0.5 + c.b * 0.5);
}
void main() {
  #ifdef PLANE
    if (vPos.x > 0.03 && vPos.z > 0.03 && vPos.x < uDims.x - 0.03 && vPos.z < uDims.z - 0.03) discard;
  #endif
  vec3 V = normalize(cameraPosition - vPos), N = normalize(vNrm); vec2 p, flow; float side = 0.0, hot = vHeat;
  if (vKind == 1.0) { side = 1.0; p = vec2((abs(vNrm.x) > 0.5 ? vPos.z : vPos.x) * 1.15, vPos.y * 0.62 + uTime * (0.35 + 1.5 * vHeat)); flow = vec2(0.0); }
  else { p = vPos.xz + vec2(0.62, 0.55) * vPos.y; flow = vFlow * 1.5 + (textureLod(tNoise, vPos.xz * 0.006 + uTime * 0.0011, 0.0).ra - 0.5) * 1.5; }
  // Two copies of the pattern are carried along the flow and cross-faded, so it never stretches.
  float t = uTime * 0.16, f1 = fract(t), f2 = fract(t + 0.5), w = abs(1.0 - 2.0 * f1);
  vec3 c1 = crustAt(p - flow * (f1 - 0.5) * 3.0), c2 = crustAt(p - flow * (f2 - 0.5) * 3.0 + 7.7), c = mix(c1, c2, w);
  float speed = clamp(length(vFlow) * 1.6, 0.0, 1.0), big = textureLod(tNoise, vPos.xz * 0.011 - uTime * 0.002, 0.0).a;
  float crack = 1.0 - smoothstep(0.03, 0.29 + 0.11 * big, c.x), plate = smoothstep(0.22, 0.6, c.x);
  float pulse = 0.5 + 0.5 * sin(uTime * 0.8 + c.y * 9.0 + vPos.x * 0.05);
  float T = 0.27 + 0.2 * c.y + 0.1 * c.z - 0.19 * plate + 0.5 * crack + 0.16 * (big - 0.4) + 0.03 * pulse;
  // Fast lava, its front edge and falls are younger and hotter, mostly in the gaps between the plates.
  float thin = 1.0 - smoothstep(0.05, 0.5, vDepth), young = speed * 0.17 + (vRim * 0.09 + thin * 0.07) * (1.0 - side) + hot * 0.2 + side * 0.07;
  T += young * (0.3 + 1.0 * (1.0 - plate) + 0.35 * c.y) - speed * 0.05;
  T -= 0.13 * smoothstep(0.03, 0.35, max(length(dFdx(p)), length(dFdy(p)))); // far away the thin cracks melt together: keep it dark
  T = clamp(T, 0.05, 1.0);
  vec3 glow = blackBody(T);
  // The crust is dark rock: it takes sun and sky like any other stone.
  float cx = dFdx(c.x), cy = dFdy(c.x); vec3 px = dFdx(vPos), py = dFdy(vPos); vec3 g = (cross(py, N) * cx + cross(N, px) * cy) / max(dot(px, cross(py, N)), 1e-5);
  Surface s; s.albedo = mix(vec3(0.034, 0.03, 0.031), vec3(0.075, 0.064, 0.06), c.z); s.normal = normalize(N - clamp(g, -1.0, 1.0) * 0.5 * (1.0 - side * 0.6)); s.rough = 0.78; s.metal = 0.0; s.ao = 1.0; s.through = 0.0;
  vec4 lf = vec4(1.0, 0.3, 0.0, 0.0);
  #ifndef PLANE
    lf = lightField(vPos + N * 0.5); lf.g *= 0.3;
  #endif
  vec3 col = shade(s, N, lf, V) * (1.0 - smoothstep(0.3, 0.62, T)) + glow;
  if (!(col.r + col.g + col.b < 1e4)) col = glow;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class VoxelMaterials {
  readonly opaque: THREE.ShaderMaterial; readonly cutout: THREE.ShaderMaterial; readonly translucent: THREE.ShaderMaterial; readonly cubes: THREE.ShaderMaterial; readonly ghost: THREE.ShaderMaterial;
  readonly lava: THREE.ShaderMaterial; readonly lavaPlane: THREE.ShaderMaterial;
  /** Section tables, one per batch: opaque, cutout, translucent, lava. */
  readonly tables: THREE.IUniform<THREE.Texture | null>[] = [{ value: null }, { value: null }, { value: null }, { value: null }];
  readonly depth: THREE.ShaderMaterial; readonly depthCutout: THREE.ShaderMaterial; readonly depthCubes: THREE.ShaderMaterial;
  constructor(readonly uniforms: VoxelUniforms, tile: number) {
    const lit = (extra: Record<string, THREE.IUniform> = {}): Record<string, THREE.IUniform> => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...(uniforms as unknown as Record<string, THREE.IUniform>), ...extra });
    const make = (vertexShader: string, fragmentShader: string, defines: Record<string, unknown>, o: THREE.ShaderMaterialParameters = {}, extra: Record<string, THREE.IUniform> = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, defines: { TILE: tile.toFixed(1), ...defines }, uniforms: lit({ uOpacity: { value: 1 }, uTint: { value: new THREE.Color(1, 1, 1) }, ...extra }), lights: true, fog: true, ...o });
    this.opaque = make(TERRAIN_VERT, TERRAIN_FRAG, {}, {}, { tSections: this.tables[0] });
    this.cutout = make(TERRAIN_VERT, TERRAIN_FRAG, { CUTOUT: 1 }, { side: THREE.DoubleSide }, { tSections: this.tables[1] });
    this.translucent = make(TERRAIN_VERT, TERRAIN_FRAG, { BLEND: 1 }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }, { tSections: this.tables[2] });
    this.cubes = make(CUBE_VERT, TERRAIN_FRAG, { CUBE: 1 });
    this.ghost = make(TERRAIN_VERT, TERRAIN_FRAG, { BLEND: 1, GHOST: 1 }, { transparent: true, depthWrite: false });
    this.lava = make(LAVA_VERT, LAVA_FRAG, {}, { side: THREE.DoubleSide }, { tSections: this.tables[3], uGlideRate: { value: 8 } });
    this.lavaPlane = make(LAVA_VERT, LAVA_FRAG, { PLANE: 1 }, {}, { uGlideRate: { value: 8 } });
    const depth = (defines: Record<string, unknown>, table: number): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader: DEPTH_VERT, fragmentShader: DEPTH_FRAG, defines, uniforms: { tAlbedo: uniforms.tAlbedo, uTime: uniforms.uTime, uLayer: uniforms.uLayer, tSections: this.tables[table] } });
    this.depth = depth({}, 0); this.depthCutout = depth({ CUTOUT: 1 }, 1); this.depthCubes = depth({ CUBE: 1 }, 0);
  }
  dispose(): void { for (const m of Object.values(this)) if (m instanceof THREE.Material) m.dispose(); }
}
