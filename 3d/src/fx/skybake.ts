// Clouds and the far volcano are ray-marched once per preset into textures. In the game the sky costs a few fetches.
import * as THREE from 'three';
import { GLSL_TILE, runBake } from './noise';
import { env } from './shared';

export interface CloudDef { cover: number; density: number; scale: number; seed: number; base: number; top: number; /** 0 puffy .. 1 torn smoke */ wisp: number }
export interface VolcanoDef {
  /** Angular height in radians and half width of the cone at the horizon. */
  height: number; spread: number; seed: number;
  rock: THREE.Color; rock2: THREE.Color; low: THREE.Color; snow: number; lava: number; haze: number;
}

const NOISE3 = /* glsl */`
vec3 h3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float gn(vec3 x, float per, float sd) {
  vec3 i = floor(x), f = x - i, w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define H(o) dot(normalize(h3(mod(i + o, per) + sd) * 2.0 - 1.0 + 1e-4), f - o)
  return mix(mix(mix(H(vec3(0,0,0)), H(vec3(1,0,0)), w.x), mix(H(vec3(0,1,0)), H(vec3(1,1,0)), w.x), w.y), mix(mix(H(vec3(0,0,1)), H(vec3(1,0,1)), w.x), mix(H(vec3(0,1,1)), H(vec3(1,1,1)), w.x), w.y), w.z);
}
float wo(vec3 x, float per, float sd) {
  vec3 i = floor(x), f = x - i; float d = 9.0;
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int c = -1; c <= 1; c++) { vec3 g = vec3(a, b, c); vec3 r = g + h3(mod(i + g, per) + sd) - f; d = min(d, dot(r, r)); }
  return 1.0 - min(sqrt(d), 1.0);
}
void main() {
  vec3 p = vec3(vUv, (uLayer + 0.5) / 64.0);
  float per = gn(p * 4.0, 4.0, 1.0) * 0.6 + gn(p * 8.0, 8.0, 2.0) * 0.3 + gn(p * 16.0, 16.0, 3.0) * 0.15;
  float w1 = wo(p * 4.0, 4.0, 5.0) * 0.625 + wo(p * 8.0, 8.0, 6.0) * 0.25 + wo(p * 16.0, 16.0, 7.0) * 0.125;
  float w2 = wo(p * 9.0, 9.0, 8.0) * 0.625 + wo(p * 18.0, 18.0, 9.0) * 0.25 + wo(p * 32.0, 32.0, 10.0) * 0.125;
  float pw = clamp((per * 0.9 + 0.5 - (1.0 - w1)) / w1, 0.0, 1.0);
  o = vec4(pw, w1, w2, 0.5 + per);
}`;

// Panorama: u = azimuth, v = sqrt(elevation / 90°), so the horizon gets most of the texels.
// r: lit by the sun · g: lit by the sky · b: distance haze · a: cover
const CLOUDS = /* glsl */`
uniform sampler3D n3; uniform vec3 sun; uniform vec4 uC; uniform vec4 uD; // cover, density, scale, wisp · base, top, seed, steps
const float ER = 6000.0;
float shell(vec3 d, float h) { float b = ER * d.y; return -b + sqrt(b * b + h * h + 2.0 * ER * h); }
float hgt(vec3 p) { return length(p + vec3(0.0, ER, 0.0)) - ER; }
float dens(vec3 p, bool fine) {
  float h = (hgt(p) - uD.x) / (uD.y - uD.x); if (h < 0.0 || h > 1.0) return 0.0;
  vec3 q = p * uC.z + vec3(uD.z * 0.37, uD.z * 0.11, uD.z * 0.73);
  float big = texture(n3, q * 0.23 + 0.4).a; // clearings
  vec4 s = texture(n3, q * vec3(1.0, 1.0 + 0.8 * uC.w, 1.0));
  float shape = s.r * 0.55 + s.g * 0.45;
  float cover = clamp(uC.x + (big - 0.5) * 1.35, 0.0, 1.0);
  float prof = smoothstep(0.0, 0.10, h) * (1.0 - smoothstep(0.25 + 0.55 * cover, 0.55 + 0.45 * cover, h));
  float d = shape * prof - (1.0 - cover) * 0.92; if (d <= 0.0) return 0.0;
  if (fine) { float e = texture(n3, q * 5.1 + s.a * 0.25).b; d -= (1.0 - e) * mix(0.20, 0.34, uC.w) * (1.0 - clamp(d * 1.6, 0.0, 0.8)); }
  return max(d, 0.0) * uC.y;
}
void main() {
  float az = (vUv.x - 0.5) * 6.2831853, el = vUv.y * vUv.y * 1.5707963 + 0.002;
  vec3 dir = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
  float t0 = shell(dir, uD.x), t1 = min(shell(dir, uD.y), t0 + 9.0 * (uD.y - uD.x)); int N = int(uD.w);
  float dt = (t1 - t0) / float(N); float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float T = 1.0, S = 0.0, A = 0.0, far = 0.0, wsum = 0.0; float mu = dot(dir, sun);
  float ph = 0.55 + 0.9 * pow(max(mu, 0.0), 5.0) + 1.7 * pow(max(mu, 0.0), 40.0);
  for (int i = 0; i < N; i++) {
    float t = t0 + (float(i) + j) * dt; vec3 p = dir * t; float d = dens(p, true); if (d <= 0.001) continue;
    float od = 0.0, st = 26.0; vec3 lp = p; for (int k = 0; k < 6; k++) { lp += sun * st; od += dens(lp, k < 2) * st; st *= 1.65; }
    float beer = max(exp(-od * 0.040), 0.55 * exp(-od * 0.0085));
    float powder = 1.0 - 0.65 * exp(-d * 30.0);
    float h = clamp((hgt(p) - uD.x) / (uD.y - uD.x), 0.0, 1.0);
    float a = 1.0 - exp(-d * dt * 0.11); float w = T * a;
    S += w * beer * powder * ph; A += w * (0.35 + 0.65 * h) * (0.75 + 0.25 * exp(-d * 4.0)); far += w * t; wsum += w; T *= 1.0 - a; if (T < 0.01) break;
  }
  float al = 1.0 - T; float hz = wsum > 0.0 ? 1.0 - exp(-pow(far / wsum / 5200.0, 1.5)) : 0.0;
  o = vec4(sqrt(clamp(S / max(al, 1e-3) * 0.68, 0.0, 1.0)), sqrt(clamp(A / max(al, 1e-3), 0.0, 1.0)), hz, al * smoothstep(0.0, 0.05, vUv.y));
}`;

// The far volcano as a picture: a real eroded height field, lit by the preset's sun. Window: ±wx azimuth, 0..wy elevation.
const VOLCANO = /* glsl */`${GLSL_TILE}
uniform sampler2D nz; uniform vec3 sun; uniform vec3 sunC; uniform vec3 skyC; uniform vec4 uV; uniform vec3 rk; uniform vec3 rk2; uniform vec3 lw; uniform vec4 uX; uniform vec2 win;
// uV: height, radius (distance 1), seed, snow · uX: lava, haze, 0, 0
float ridge(float a, float r, float s) {
  // gullies run down the cone, fork and get finer lower down
  float w = (texture(nz, vec2(a * 0.32 + s, r * 0.30)).r - 0.5) * 0.42;
  float x = texture(nz, vec2((a + w) * 0.478 + s * 1.3, 0.05 + r * 0.05)).a, y = texture(nz, vec2((a + w * 1.4) * 1.114 + s, 0.4 + r * 0.09)).a, z = texture(nz, vec2((a + w) * 2.7, r * 0.5)).a;
  return x * 0.52 + y * 0.32 + z * 0.16;
}
float H(vec2 p) {
  float R = uV.y, r = length(p) / R, a = atan(p.x, p.y);
  float warp = (texture(nz, p / R * 0.21 + uV.z).g - 0.5); r += warp * 0.16 * smoothstep(0.05, 0.6, r);
  float cone = pow(max(1.0 - r, 0.0), 1.72);
  float rim = 0.105 + 0.02 * sin(a * 3.0 + uV.z * 9.0); float cut = 0.80 + 0.045 * sin(a * 2.0 + uV.z) + 0.03 * sin(a * 5.0);
  cone = min(cone, cut - 0.35 * smoothstep(rim, 0.0, r));
  float g = ridge(a, r, uV.z) - 0.5; float e = smoothstep(0.04, 0.35, r) * smoothstep(1.35, 0.5, r);
  float foot = (texture(nz, p / R * 0.33 + 0.3).b - 0.3) * 0.13 * smoothstep(0.35, 0.8, r);
  float sat = 0.24 * pow(max(1.0 - length(p / R - vec2(0.62, 0.30)) / 0.42, 0.0), 1.5) + 0.17 * pow(max(1.0 - length(p / R - vec2(-0.70, 0.18)) / 0.40, 0.0), 1.4);
  return uV.x * (max(cone + g * 0.17 * e * (0.35 + cone), 0.0) + max(foot, 0.0) + sat * (0.75 + 0.5 * ridge(a * 2.0, r, 0.7))) - 0.004;
}
void main() {
  float az = (vUv.x * 2.0 - 1.0) * win.x, el = vUv.y * win.y; vec3 d = vec3(sin(az) * cos(el), sin(el), cos(az) * cos(el));
  // the camera stands at distance 1 from the axis, the cone rises around (0, 0, 1)
  vec3 ro = vec3(0.0, 0.0, -1.0); float t = max(1.0 - uV.y * 1.25, 0.05), hit = -1.0, pt = t; float far = 1.0 + uV.y * 1.2;
  float mg = 9.0, mt = t, cov = 1.0; float px = win.y / float(textureSize(nz, 0).x) * 0.8;
  for (int i = 0; i < 230; i++) { vec3 p = ro + d * t; float h = p.y - H(p.xz); if (h < 0.0) { hit = t; break; } if (h / t < mg) { mg = h / t; mt = t; } pt = t; t += max(h * 0.36, 0.0016); if (t > far) break; }
  if (hit < 0.0) { if (mg > px) { o = vec4(0.0); return; } cov = 1.0 - mg / px; hit = pt = mt; }
  for (int i = 0; i < 6; i++) { float m = 0.5 * (pt + hit); vec3 p = ro + d * m; if (p.y < H(p.xz)) hit = m; else pt = m; }
  vec3 p = ro + d * hit; vec2 e = vec2(0.0022, 0.0);
  vec3 n = normalize(vec3(H(p.xz - e.xy) - H(p.xz + e.xy), 2.0 * e.x, H(p.xz - e.yx) - H(p.xz + e.yx)));
  float sh = 1.0; { float s = 0.012; for (int i = 0; i < 26; i++) { vec3 q = p + sun * s; float g = q.y - H(q.xz); sh = min(sh, 0.5 + 0.5 * g / (0.05 * s)); if (sh < 0.0) break; s += max(g * 0.6, 0.006); } sh = smoothstep(0.0, 1.0, max(sh, 0.0)); }
  float r = length(p.xz) / uV.y, a = atan(p.x, p.z), hh = p.y / uV.x; float rg = ridge(a, r, uV.z), nn = texture(nz, p.xz * 6.0).b, n2 = texture(nz, p.xz * 2.1).r;
  vec3 c = mix(rk, rk2, clamp(rg * 1.5 - 0.35 + (nn - 0.4) * 0.6 + (texture(nz, vec2(hh * 1.7, 0.2)).r - 0.5), 0.0, 1.0));
  c = mix(c, lw * (0.6 + 0.9 * nn), smoothstep(0.42, 0.10, hh + (n2 - 0.5) * 0.35) * smoothstep(0.55, 0.85, n.y));
  float sn = smoothstep(0.0, 0.10, hh - mix(1.1, 0.12, uV.w) + (n2 - 0.5) * 0.4 + (rg - 0.5) * 0.28) * smoothstep(0.45, 0.72, n.y + (nn - 0.5) * 0.2) * step(0.01, uV.w);
  c = mix(c, vec3(0.86, 0.90, 0.97), sn);
  float ao = 0.55 + 0.45 * smoothstep(0.25, 0.65, rg);
  vec3 col = c * (sunC * max(dot(n, sun), 0.0) * sh * 0.32 + skyC * (0.5 + 0.5 * n.y) * ao);
  // lava streams follow the gullies
  float best = 0.0; for (int i = 0; i < 5; i++) { float fi = float(i); float a0 = 3.14159 + (fi - 2.0) * 0.52 + sin(fi * 7.3 + uV.z) * 0.22; float da = a - a0; da = mod(da + 3.14159, 6.28318) - 3.14159;
    da += (texture(nz, vec2(r * 0.9, fi * 0.21)).r - 0.5) * 0.55 + (texture(nz, vec2(r * 3.4, fi * 0.13 + 0.5)).g - 0.5) * 0.14;
    float len = 0.42 + 0.5 * fract(fi * 0.618 + uV.z); float wd = 0.0075 + 0.012 * fract(fi * 0.37); float x = abs(da) * max(r, 0.04);
    best = max(best, (1.0 - smoothstep(wd * 0.4, wd * 1.5, x)) * smoothstep(len, len * 0.5, r) * smoothstep(0.07, 0.10, r)); best = max(best, 0.10 * exp(-x * 26.0) * smoothstep(len * 1.1, len * 0.4, r) * step(0.09, r)); }
  float inside = smoothstep(0.125, 0.09, r);
  col += uX.x * (vec3(3.6, 0.72, 0.06) * best * smoothstep(0.12, 0.40, dot(n, -d)) * (0.6 + 0.8 * nn) + vec3(2.6, 0.55, 0.06) * inside);
  o = vec4(col, cov);
}`;

let n3: THREE.WebGL3DRenderTarget | null = null;
function noise3(r: THREE.WebGLRenderer): THREE.Texture {
  if (!n3) {
    n3 = new THREE.WebGL3DRenderTarget(64, 64, 64, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    n3.texture.wrapR = THREE.RepeatWrapping;
    runBake(r, n3 as unknown as THREE.WebGLRenderTarget, NOISE3, {}, 1, 64);
  }
  return n3.texture;
}

export function bakeClouds(r: THREE.WebGLRenderer, c: CloudDef, sun: THREE.Vector3, size: number): THREE.WebGLRenderTarget {
  const t = new THREE.WebGLRenderTarget(size, size / 4, { depthBuffer: false, wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  runBake(r, t, CLOUDS, {
    n3: { value: noise3(r) }, sun: { value: sun }, uC: { value: new THREE.Vector4(c.cover, c.density, c.scale, c.wisp) },
    uD: { value: new THREE.Vector4(c.base, c.top, c.seed, size >= 3000 ? 72 : size >= 2000 ? 56 : 40) },
  }, 8);
  return t;
}
export const VOLCANO_WINDOW = new THREE.Vector2(0.62, 0.42);
export function bakeVolcano(r: THREE.WebGLRenderer, v: VolcanoDef, sun: THREE.Vector3, sunC: THREE.Color, skyC: THREE.Color, azimuth: number, size: number): THREE.WebGLRenderTarget {
  const t = new THREE.WebGLRenderTarget(size, size / 2, { depthBuffer: false, type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  // the picture is painted looking along +z; turn the sun to match
  const s = sun.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -azimuth);
  runBake(r, t, VOLCANO, {
    nz: env.noise, sun: { value: s }, sunC: { value: sunC }, skyC: { value: skyC }, uV: { value: new THREE.Vector4(v.height, v.spread, v.seed, v.snow) },
    rk: { value: v.rock }, rk2: { value: v.rock2 }, lw: { value: v.low }, uX: { value: new THREE.Vector4(v.lava, v.haze, 0, 0) }, win: { value: VOLCANO_WINDOW },
  }, 4);
  return t;
}
