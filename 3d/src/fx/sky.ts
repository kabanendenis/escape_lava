// Sky, sun, fog and image light for each preset.
import * as THREE from 'three';
import type { QualitySettings } from '../core/types';
import { GLSL_ENV, env, envRefs, getRenderer, grabDepth, grade, withRenderer } from './shared';
import { VOLCANO_WINDOW, bakeClouds, bakeVolcano, type CloudDef, type VolcanoDef } from './skybake';

export type EnvPreset = 'islandDay' | 'sunset' | 'volcano' | 'night' | 'snow' | 'crater';
export type WeatherName = 'none' | 'ash' | 'snow' | 'embers' | 'dust' | 'fireflies';

const C = (hex: string, k = 1): THREE.Color => new THREE.Color(hex).multiplyScalar(k);
interface EnvDef {
  sunAz: number; sunEl: number; sun: THREE.Color; sunI: number; disc: number; discCol: THREE.Color; shadow: number;
  zenith: THREE.Color; mid: THREE.Color; horizon: THREE.Color; horizonSun: THREE.Color; ground: THREE.Color; fogPow: number; fog: number;
  hemiSky: THREE.Color; hemiGround: THREE.Color; hemiI: number; envI: number; rim: THREE.Color;
  clouds: CloudDef | null; cloudLit: THREE.Color; cloudShade: THREE.Color; cirrus: number;
  volcano: VolcanoDef | null; plumeLit: THREE.Color; plumeShade: THREE.Color; plume: [number, number, number]; glow: number;
  hills: THREE.Color; hillsH: number; stars: number; aurora: number; moon: boolean; crater: boolean;
  weather: WeatherName; weatherN: number;
  exposure: number; contrast: number; saturation: number; vignette: number; shadows: THREE.Color; highlights: THREE.Color; bloom: number;
}
const V = (o: Partial<VolcanoDef>): VolcanoDef => ({ height: 0.30, spread: 0.62, seed: 0.37, rock: C('#2b2422'), rock2: C('#6d5a4e'), low: C('#4d6b35'), snow: 0, lava: 0.4, haze: 0.4, ...o });

const DEFS: Record<EnvPreset, EnvDef> = {
  islandDay: {
    sunAz: -1.95, sunEl: 0.80, sun: C('#ffe9c8'), sunI: 4.3, disc: 1, discCol: C('#fff3d6', 14), shadow: 0.93,
    zenith: C('#1d63b8'), mid: C('#5fb0ea'), horizon: C('#c4e2ee'), horizonSun: C('#ffeccb', 1.05), ground: C('#8a7a5c'), fogPow: 5, fog: 0.0036,
    hemiSky: C('#8fc4ff'), hemiGround: C('#c49a68'), hemiI: 0.24, envI: 0.50, rim: C('#cfe8ff', 0.30),
    clouds: { cover: 0.50, density: 0.95, scale: 0.00040, seed: 3.1, base: 620, top: 2100, wisp: 0.15 }, cloudLit: C('#fff4e2', 1.12), cloudShade: C('#a9c6e4', 0.98), cirrus: 0.35,
    volcano: V({ low: C('#5b7f3c'), rock: C('#3c302b'), rock2: C('#8a6f5c'), lava: 0.14, height: 0.31 }), plumeLit: C('#fff1e0', 1.0), plumeShade: C('#8b8f9f', 0.75), plume: [0.42, 0.85, 1], glow: 0.10,
    hills: C('#7fb0c4', 0.85), hillsH: 0.035, stars: 0, aurora: 0, moon: false, crater: false, weather: 'dust', weatherN: 0.35,
    exposure: 1.0, contrast: 1.06, saturation: 1.12, vignette: 0.22, shadows: C('#eef4ff'), highlights: C('#fffaf0'), bloom: 0.62,
  },
  sunset: {
    sunAz: -0.55, sunEl: 0.16, sun: C('#ffb471'), sunI: 4.4, disc: 1.5, discCol: C('#ff9030', 3.2), shadow: 0.9,
    zenith: C('#1d4488'), mid: C('#b8705f', 0.9), horizon: C('#f0804a', 0.9), horizonSun: C('#ffb454', 1.35), ground: C('#6b3d33'), fogPow: 3.5, fog: 0.0042,
    hemiSky: C('#8398f0'), hemiGround: C('#7474ac'), hemiI: 1.8, envI: 0.36, rim: C('#ffb884', 0.6),
    clouds: { cover: 0.47, density: 0.9, scale: 0.00036, seed: 8.4, base: 800, top: 1900, wisp: 0.35 }, cloudLit: C('#ffb06a', 1.45), cloudShade: C('#6a5a78', 0.62), cirrus: 0.55,
    volcano: V({ low: C('#3b3a3a'), rock: C('#2a2026'), rock2: C('#6d4a4a'), lava: 0.8, height: 0.33, seed: 0.62 }), plumeLit: C('#ffae70', 1.15), plumeShade: C('#6e5054', 0.6), plume: [-0.55, 0.8, 1], glow: 0.35,
    hills: C('#8d5a68', 0.75), hillsH: 0.045, stars: 0, aurora: 0, moon: false, crater: false, weather: 'dust', weatherN: 0.5,
    exposure: 1.02, contrast: 1.09, saturation: 1.12, vignette: 0.28, shadows: C('#e9edff'), highlights: C('#fff8ee'), bloom: 0.8,
  },
  volcano: {
    sunAz: 1.15, sunEl: 0.85, sun: C('#a9c2ee'), sunI: 1.7, disc: 0, discCol: C('#8ea6cc', 1.4), shadow: 0.88,
    zenith: C('#141c30'), mid: C('#33282f'), horizon: C('#5c2415', 0.80), horizonSun: C('#7d3218', 0.95), ground: C('#8a2a08', 1.3), fogPow: 2, fog: 0.0058,
    hemiSky: C('#6f8fc8'), hemiGround: C('#ff5a1c'), hemiI: 0.62, envI: 0.85, rim: C('#86aef0', 0.42),
    clouds: { cover: 0.68, density: 1.0, scale: 0.00034, seed: 5.7, base: 700, top: 2300, wisp: 0.95 }, cloudLit: C('#7d8ba6', 0.34), cloudShade: C('#7a2c0a', 0.30), cirrus: 0.0,
    volcano: V({ height: 0.40, spread: 0.66, low: C('#1d1616'), rock: C('#120e10'), rock2: C('#3f3230'), lava: 2.0, seed: 0.81 }), plumeLit: C('#6d6673', 0.55), plumeShade: C('#3a1a14', 0.55), plume: [0.30, 1.35, 1.25], glow: 1.5,
    hills: C('#2a1614', 0.9), hillsH: 0.06, stars: 0, aurora: 0, moon: false, crater: false, weather: 'ash', weatherN: 1,
    exposure: 1.18, contrast: 1.08, saturation: 1.05, vignette: 0.38, shadows: C('#eaf0ff'), highlights: C('#fff1e6'), bloom: 0.9,
  },
  night: {
    sunAz: 0.78, sunEl: 0.62, sun: C('#a8c6ff'), sunI: 1.75, disc: 1, discCol: C('#e8f0ff', 2.6), shadow: 0.9,
    zenith: C('#060b1e'), mid: C('#0f2146'), horizon: C('#1f3f63', 0.85), horizonSun: C('#34598a', 0.95), ground: C('#141a26'), fogPow: 3, fog: 0.0040,
    hemiSky: C('#5f8ad6'), hemiGround: C('#2c3a4c'), hemiI: 0.55, envI: 1.1, rim: C('#9cc4ff', 0.42),
    clouds: { cover: 0.40, density: 0.8, scale: 0.00038, seed: 12.2, base: 700, top: 1600, wisp: 0.55 }, cloudLit: C('#9db8e6', 0.55), cloudShade: C('#16243f', 0.75), cirrus: 0.15,
    volcano: V({ height: 0.31, low: C('#152018'), rock: C('#0f1118'), rock2: C('#39404f'), lava: 1.5, seed: 0.15 }), plumeLit: C('#8497bd', 0.40), plumeShade: C('#231c2c', 0.5), plume: [-0.4, 0.75, 0.9], glow: 0.8,
    hills: C('#10203a', 0.8), hillsH: 0.05, stars: 1, aurora: 1, moon: true, crater: false, weather: 'fireflies', weatherN: 0.5,
    exposure: 1.2, contrast: 1.04, saturation: 1.10, vignette: 0.36, shadows: C('#e8efff'), highlights: C('#ffffff'), bloom: 0.85,
  },
  snow: {
    sunAz: -0.85, sunEl: 0.46, sun: C('#fff0d8'), sunI: 3.3, disc: 1, discCol: C('#fff6e4', 14), shadow: 0.92,
    zenith: C('#1b4f9c'), mid: C('#6aa8e2'), horizon: C('#cfe3f2', 0.98), horizonSun: C('#fff0d6', 1.1), ground: C('#b8cbe0'), fogPow: 6, fog: 0.0046,
    hemiSky: C('#7fb2ff'), hemiGround: C('#c8d8ee'), hemiI: 0.38, envI: 0.55, rim: C('#d4e8ff', 0.36),
    clouds: { cover: 0.42, density: 0.85, scale: 0.00044, seed: 21.0, base: 560, top: 1500, wisp: 0.3 }, cloudLit: C('#fff6ea', 1.10), cloudShade: C('#93b2dc', 0.95), cirrus: 0.6,
    volcano: V({ height: 0.36, spread: 0.60, low: C('#8fa6b8'), rock: C('#3a4150'), rock2: C('#77808f'), snow: 0.92, lava: 0, seed: 0.93 }), plumeLit: C('#ffffff', 1.0), plumeShade: C('#a8bcd8', 0.85), plume: [0.5, 0.45, 0.6], glow: 0,
    hills: C('#a6c4e2', 0.9), hillsH: 0.085, stars: 0, aurora: 0, moon: false, crater: false, weather: 'snow', weatherN: 0.55,
    exposure: 0.94, contrast: 1.06, saturation: 1.08, vignette: 0.2, shadows: C('#e9f1ff'), highlights: C('#fffaf2'), bloom: 0.55,
  },
  crater: {
    sunAz: 0.5, sunEl: 1.18, sun: C('#ffe2b8'), sunI: 2.0, disc: 1, discCol: C('#fff1d8', 9), shadow: 0.9,
    zenith: C('#4d8fd0'), mid: C('#a8d0ea'), horizon: C('#4a1d10', 0.85), horizonSun: C('#6b2a12', 0.95), ground: C('#a83408', 1.2), fogPow: 2, fog: 0.0062,
    hemiSky: C('#a9c6f0'), hemiGround: C('#e08a62'), hemiI: 1.55, envI: 1.25, rim: C('#b8d4ff', 0.42),
    clouds: { cover: 0.52, density: 0.95, scale: 0.0005, seed: 3.1, base: 620, top: 1900, wisp: 0.2 }, cloudLit: C('#fff4e2', 1.05), cloudShade: C('#8fb4d8', 0.85), cirrus: 0.2,
    volcano: null, plumeLit: C('#fff'), plumeShade: C('#888'), plume: [0, 0, 0], glow: 0,
    hills: C('#000'), hillsH: 0, stars: 0, aurora: 0, moon: false, crater: true, weather: 'embers', weatherN: 0.9,
    exposure: 1.08, contrast: 1.07, saturation: 1.08, vignette: 0.36, shadows: C('#ecf1ff'), highlights: C('#fff4ea'), bloom: 0.85,
  },
};

const VERT = /* glsl */`varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }`;
const FRAG = /* glsl */`
varying vec3 vD; ${GLSL_ENV}
uniform vec3 uZen, uMid, uGround, uDisc, uLit, uShade, uPLit, uPShade, uHill, uSunC; uniform vec4 uSk; uniform vec4 uPl; uniform vec4 uVo; uniform vec4 uCr;
uniform sampler2D uClouds; uniform sampler2D uVolc; uniform sampler2D elCrust; uniform sampler2D elCrustN;
// uSk: cirrus, hills height, stars, aurora · uPl: wind, size, density, glow · uVo: azimuth, window x, window y, crater elevation · uCr: radius, rim height, 0, 0
vec4 cloudsAt(float az, float el, vec3 dir) {
  float v = sqrt(clamp(el / 1.5707963, 0.0, 1.0));
  vec2 wob = (texture2D(elNoise, vec2(az * 0.8, v * 2.0) + elTime * vec2(0.0016, 0.0011)).rg - 0.5) * 0.010;
  vec4 c = texture2D(uClouds, vec2(az / 6.2831853 + 0.5 + elTime * 0.00007, v) + wob * vec2(0.5, 1.0));
  vec3 col = uLit * c.r * c.r * 1.35 + uShade * c.g * c.g;
  col = mix(col, elFogAt(dir), c.b * 0.62);
  return vec4(col, c.a);
}
void main() {
  vec3 d = normalize(vD); float az = atan(d.x, d.z), el = asin(clamp(d.y, -1.0, 1.0));
  vec3 fogc = elFogAt(d);
#ifdef EL_CRATER
  // the shaft of the volcano: a real cylinder around the scene, so it moves past while you climb
  vec3 ro = vec3(clamp(cameraPosition.x, -uCr.x * 0.6, uCr.x * 0.6), cameraPosition.y, clamp(cameraPosition.z, -uCr.x * 0.6, uCr.x * 0.6));
  float a = dot(d.xz, d.xz), b = dot(ro.xz, d.xz), cc = dot(ro.xz, ro.xz) - uCr.x * uCr.x; float t = (-b + sqrt(max(b * b - a * cc, 0.0))) / max(a, 1e-5);
  vec3 hp = ro + d * t; float wa = atan(hp.x, hp.z);
  float ragged = (texture2D(elNoise, vec2(wa * 0.318, 0.2)).r - 0.5) * 70.0 + (texture2D(elNoise, vec2(wa * 1.592, 0.6), 2.5).a - 0.5) * 20.0;
  float rimH = uCr.y + ragged;
  if (hp.y > rimH) {
    float e = clamp((d.y - 0.35) / 0.65, 0.0, 1.0); vec3 sky = mix(uMid, uZen, e * e);
    vec4 c = cloudsAt(az, el, d); vec3 cl = uLit * c.r * c.r * 1.35 + uShade * c.g * c.g; sky = mix(sky, cl, c.a * 0.92);
    float mu = max(dot(d, elSunDir), 0.0); sky += uSunC * (0.30 * pow(mu, 10.0) + 0.5 * pow(mu, 120.0));
  #ifndef EL_ENV
    sky += uDisc * smoothstep(0.9990, 0.9994, mu);
  #endif
    sky = mix(sky, uMid * 1.05, 0.25 * smoothstep(60.0, 0.0, hp.y - rimH));
    gl_FragColor = vec4(sky, 1.0);
  } else {
    vec2 q = vec2(wa * uCr.x, hp.y); // unrolled wall
    float step3 = texture2D(elNoise, vec2(q.x * 0.0011, q.y * 0.012 + 0.1)).r; // ledges
    vec4 big = texture2D(elCrust, q * vec2(0.0058, 0.0036) + step3 * 0.10); vec4 bn = texture2D(elCrustN, q * vec2(0.0058, 0.0036) + step3 * 0.10) - 0.5019;
    vec4 sm = texture2D(elCrust, q * vec2(0.021, 0.013)); vec4 sn = texture2D(elCrustN, q * vec2(0.021, 0.013)) - 0.5019;
    float flu = texture2D(elNoise, vec2(q.x * 0.0052, q.y * 0.0009)).a; // fluted basalt
    vec3 inw = vec3(-sin(wa), 0.0, -cos(wa)), tn = vec3(cos(wa), 0.0, -sin(wa));
    vec3 n = normalize(inw - tn * (bn.r * 2.6 + sn.r * 1.6) - vec3(0.0, 1.0, 0.0) * (bn.g * 3.2 + sn.g * 1.6));
    float strata = texture2D(elNoise, vec2(0.4, q.y * 0.0066 + step3 * 0.09)).g;
    vec3 alb = mix(vec3(0.060, 0.050, 0.052), vec3(0.34, 0.235, 0.18), clamp(sm.a * 0.4 + strata * 0.55 - 0.17 + (flu - 0.5) * 0.5, 0.0, 1.0)) * (0.35 + 0.65 * smoothstep(0.0, 0.22, big.r)) * (0.5 + 0.5 * smoothstep(0.0, 0.2, sm.r));
    float hh = max(hp.y, 0.0); float up = clamp(hh / uCr.y, 0.0, 1.0);
    // light falls in from the disc of sky; the sunny side of the rim catches the sun
    float cold = (0.22 + 1.6 * up * up) * (0.55 + 0.45 * n.y);
    vec3 n2 = normalize(inw - tn * (bn.r * 1.7 + sn.r * 0.45) - vec3(0.0, 1.0, 0.0) * (bn.g * 1.9 + sn.g * 0.45)); // broad facets only: fine ones turn to fur in raking sun
    float lit = max(dot(n2, elSunDir) + 0.16, 0.0) * 0.86 * smoothstep(rimH - 120.0 * (0.35 + 0.9 * max(dot(-inw, -normalize(vec3(elSunDir.x, 0.0, elSunDir.z))), 0.0)), rimH, hp.y);
    vec3 w = alb * (uMid * cold * 1.5 + elSunColor * lit * 0.55) + alb * vec3(1.0, 0.27, 0.05) * (3.4 * exp(-hh / 42.0) * (0.55 - 0.45 * n.y));
    float ck = (1.0 - smoothstep(0.02, 0.085, big.r)) * smoothstep(0.50, 0.70, texture2D(elNoise, q * 0.0041).r + 0.26 * exp(-hh / 45.0));
    w += elHeat(ck * (0.34 + 0.42 * exp(-hh / 70.0)));
    float dist = distance(hp, ro); w = mix(w, elFogColor * mix(vec3(1.0), uMid * 1.5, up * 0.75), (1.0 - exp(-dist * 0.0036)) * (0.88 - 0.35 * up));
    w = mix(w, fogc, exp(-hh / 14.0) * 0.8);
    gl_FragColor = vec4(w, 1.0);
  }
#else
  float e = max(d.y, 0.0);
  vec3 col = mix(uMid, uZen, 1.0 - exp(-e * 2.3)); col = mix(fogc, col, 1.0 - exp(-e * 7.5));
  float mu = max(dot(d, elSunDir), 0.0);
  col += uSunC * (0.055 * pow(mu, 5.0) + 0.16 * pow(mu, 48.0));
  #ifdef EL_STARS
  if (d.y > 0.0) {
    vec3 ad = abs(d); vec2 fu = ad.x > ad.y && ad.x > ad.z ? d.zy / ad.x : ad.y > ad.z ? d.xz / ad.y + 3.0 : d.xy / ad.z + 7.0;
    float st = 0.0; vec3 sc = vec3(0.0);
    for (int i = 0; i < 2; i++) {
      float k = i == 0 ? 42.0 : 95.0; vec2 g = floor(fu * k), f = fract(fu * k); vec3 h = fract(sin(vec3(dot(g, vec2(127.1, 311.7)), dot(g, vec2(269.5, 183.3)), dot(g, vec2(419.2, 371.9)))) * 43758.5453);
      vec2 o = f - (0.25 + 0.5 * h.xy); float m = pow(h.z, i == 0 ? 18.0 : 9.0); float tw = 0.7 + 0.3 * sin(elTime * (1.5 + h.x * 4.0) + h.y * 40.0);
      float r = length(o) / (i == 0 ? 0.034 + 0.05 * m : 0.06 + 0.03 * m); sc += exp(-r * r * 1.6) * m * tw * mix(vec3(0.65, 0.8, 1.0), vec3(1.0, 0.86, 0.7), h.x) * (i == 0 ? 5.0 : 2.2);
    }
    vec3 mwn = normalize(vec3(0.55, 0.42, -0.72)); float mw = 1.0 - abs(dot(d, mwn)); vec3 m1 = normalize(cross(mwn, vec3(0.0, 1.0, 0.0))); vec2 mq = vec2(dot(d, m1), dot(d, mwn)) * 0.42; float mn = texture2D(elNoise, mq).r * 0.6 + texture2D(elNoise, mq * 2.6).a * 0.4;
    float band = smoothstep(0.72, 1.0, mw + (mn - 0.5) * 0.25); vec3 mway = mix(vec3(0.10, 0.13, 0.26), vec3(0.34, 0.28, 0.34), mn) * band * (0.35 + mn);
    col += (sc * (0.75 + band) + mway * 0.30) * uSk.z * smoothstep(0.02, 0.22, d.y);
  }
  #endif
  #ifdef EL_AURORA
  if (d.y > 0.04) {
    vec3 au = vec3(0.0); float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 18; i++) {
      float h = 1.0 + (float(i) + jit) * 0.027; vec2 p = d.xz / (d.y + 0.10) * h * 0.55;
      p += (elSoft(p * 0.07 + elTime * 0.0030).rg - 0.5) * 2.2;
      float r = texture2D(elNoise, p * vec2(0.10, 0.17) + vec2(elTime * 0.0011, 0.0)).r; float cur = exp(-elSq((r - 0.5) * 15.0)) * smoothstep(0.30, 0.62, texture2D(elNoise, p * 0.06 + 0.6, 2.0).g); float ray = 0.25 + 1.5 * pow(texture2D(elNoise, p * vec2(0.62, 0.62) + elTime * 0.006).r, 2.0);
      float k = (float(i) + jit) / 18.0; au += cur * ray * mix(vec3(0.10, 1.0, 0.48), vec3(0.16, 0.42, 1.0), smoothstep(0.25, 0.95, k)) * exp(-k * 2.1);
    }
    col += au * 0.17 * uSk.w * smoothstep(0.04, 0.30, d.y) * smoothstep(1.02, 0.55, d.y);
  }
  #endif
  if (uSk.x > 0.0 && d.y > 0.03) {
    // high thin ice clouds, the only layer that visibly streams
    vec2 p = d.xz / (d.y + 0.18); vec2 w = (texture2D(elNoise, p * 0.05 + elTime * 0.0004).rg - 0.5) * 0.9;
    float c = texture2D(elNoise, (p + w) * vec2(0.055, 0.16) + elTime * vec2(0.0011, 0.0004)).r * 0.62 + texture2D(elNoise, (p + w * 1.6) * vec2(0.15, 0.52) + elTime * 0.0012).g * 0.38;
    c = smoothstep(0.47, 0.80, c) * uSk.x * smoothstep(0.03, 0.30, d.y);
    col = mix(col, uLit * (0.72 + 0.5 * pow(mu, 6.0)), c * 0.75);
  }
  #ifdef EL_MOON
  { vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), elSunDir)), my = cross(elSunDir, mx); vec2 m = vec2(dot(d, mx), dot(d, my)) / 0.047; float r = length(m);
    if (mu > 0.9 && r < 1.0) { float cr = texture2D(elNoise, m * 0.11 + 0.23).b, ma = texture2D(elNoise, m * 0.06 + 0.61).r; float z = sqrt(1.0 - r * r); float sh = 0.35 + 0.65 * smoothstep(-0.15, 0.8, dot(vec3(m, z), normalize(vec3(-0.55, 0.35, 0.75))));
      col = mix(col, uDisc * sh * (0.55 + 0.5 * smoothstep(0.42, 0.58, ma) + 0.25 * cr) * 0.62, smoothstep(1.0, 0.96, r)); }
    col += uDisc * (0.045 * exp(-max(r - 1.0, 0.0) * 0.55) + 0.02 * pow(mu, 30.0)); }
  #elif !defined(EL_ENV)
  col += uDisc * smoothstep(0.99955, 0.99984, mu) + uSunC * (0.5 * pow(mu, 700.0) + 0.9 * pow(mu, 5200.0));
  #endif
  #ifdef EL_CLOUDS
  if (d.y > 0.0) { vec4 c = cloudsAt(az, el, d); vec3 cc = c.rgb;
    cc += uSunC * pow(mu, 9.0) * 0.16 * (1.0 - c.a * 0.6); col = mix(col, cc, c.a); }
  #endif
  if (uSk.y > 0.0 && d.y < 0.2 && d.y > -0.02) {
    float w = max(fwidth(el), 1e-4);
    for (int i = 0; i < 2; i++) { float fi = float(i); float h = texture2D(elNoise, vec2(az * (0.4775 + 0.159 * fi * 2.0), 0.23 + fi * 0.41)).r * 0.75 + texture2D(elNoise, vec2(az * (1.592 + 0.3183 * fi), 0.7 - fi * 0.2)).a * 0.25;
      float top = uSk.y * (1.0 - 0.42 * fi) * smoothstep(0.30, 0.95, h) * 1.35 - 0.002; float cov = smoothstep(top + w, top - w, el);
      col = mix(col, mix(uHill * (1.0 - 0.22 * fi), fogc, 0.62 - 0.25 * fi + 0.38 * smoothstep(top * 1.05, 0.0, el)), cov); }
  }
  #ifdef EL_VOLCANO
  float da = mod(az - uVo.x + 3.14159265, 6.2831853) - 3.14159265;
  vec2 wq = vec2(da, el - uVo.w);
  vec4 vo = vec4(0.0);
  if (abs(da) < uVo.y && el > 0.0 && el < uVo.z) { vo = texture2D(uVolc, vec2(da / uVo.y * 0.5 + 0.5, el / uVo.z));
    vo.a *= smoothstep(1.0, 0.80, abs(da) / uVo.y); float haze = 0.30 + 0.60 * exp(-el * 13.0); vec3 vc = vo.rgb; float hotv = smoothstep(0.7, 2.2, vc.r); vo.rgb = mix(vc, fogc, haze * (1.0 - hotv * 0.65)); }
  if (uPl.z > 0.0 && wq.y > -0.03 && abs(da) < 1.4) {
    // the smoke column: puffs get bigger and slower as they rise and lean with the wind
    float s = max(wq.y + 0.03, 0.0); float cx = uPl.x * s * (0.35 + 1.5 * s); float w = 0.040 * uPl.y + s * 0.62 * uPl.y; float ux = (da - cx) / w; float v = log(s + 0.055) * 2.1;
    vec2 p = vec2(ux * 0.24, v * 0.165 - elTime * 0.0055); vec2 wv = (texture2D(elNoise, p * 0.7 + elTime * 0.0012).rg - 0.5) * 0.16; p += wv;
    float n1 = texture2D(elNoise, p).b, n2 = texture2D(elNoise, p * 2.7 + 0.3).b; float dn = n1 * 0.70 + n2 * 0.34;
    vec2 L = normalize(vec2(sin(atan(elSunDir.x, elSunDir.z) - uVo.x), 0.55 + elSunDir.y)) * vec2(1.0, 0.9) * 0.035;
    float l1 = texture2D(elNoise, p + L).b * 0.70 + texture2D(elNoise, p * 2.7 + 0.3 + L * 2.0).b * 0.34;
    float body = dn + 0.42 - pow(abs(ux), 1.7) * 0.85; float al = smoothstep(0.38, 0.58, body) * uPl.z * smoothstep(1.05, 0.25, s) * smoothstep(0.0, 0.03, s);
    float lit = clamp(0.42 + (dn - l1) * 3.6 + ux * L.x * 7.0, 0.0, 1.0); vec3 pc = mix(uPShade, uPLit, lit);
    pc += vec3(2.2, 0.42, 0.05) * uPl.w * exp(-s * 13.0) * (0.35 + dn) * (0.8 + 0.2 * sin(elTime * 1.3 + dn * 9.0));
    pc = mix(pc, fogc, 0.24); al = clamp(al, 0.0, 0.97); col = mix(col, pc, al);
  }
  col += vec3(1.0, 0.24, 0.04) * uPl.w * 0.32 * exp(-length(wq * vec2(1.0, 0.8)) * 7.0);
  col = mix(col, vo.rgb, smoothstep(0.0, 1.0, vo.a));
  #endif
  if (d.y < 0.0) col = fogc;
  #ifdef EL_ENV
  col = mix(col, uGround, smoothstep(0.02, -0.12, d.y));
  #endif
  gl_FragColor = vec4(col, 1.0);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface EnvOptions {
  /** Where the volcano stands on the horizon, radians: 0 = +z, π/2 = +x. Default 0.3. */
  volcanoAzimuth?: number;
  /** Turns the sun, radians, same directions. Default depends on the preset. */
  sunAzimuth?: number;
  /** No volcano on the horizon (when the mode builds its own). */
  noVolcano?: boolean;
  /** Thicker or thinner fog. Default 1. */
  fog?: number;
  /** 0..1 snow on upward faces. Default 0.9 for 'snow', else 0. */
  snow?: number;
  /** Things in the air: replaces the preset's choice. */
  weather?: WeatherName; weatherAmount?: number;
  /** Crater only: radius of the shaft and height of its rim above y = 0. */
  craterRadius?: number; craterHeight?: number;
}

interface Baked { key: string; clouds: THREE.WebGLRenderTarget | null; volcano: THREE.WebGLRenderTarget | null }
const cache: Baked[] = []; // the last few skies stay, so going back to the island is instant
function baked(key: string, make: () => Baked): Baked {
  let i = cache.findIndex((b) => b.key === key);
  if (i < 0) { cache.push(make()); i = cache.length - 1; }
  const b = cache.splice(i, 1)[0]; cache.push(b);
  while (cache.length > 3) { const old = cache.shift()!; old.clouds?.dispose(); old.volcano?.dispose(); }
  return b;
}

export class Sky {
  readonly sun = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
  weather: WeatherName = 'none'; weatherAmount = 0;
  private mesh: THREE.Mesh | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private range = 30;
  private readonly center = new THREE.Vector3();
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3(); private readonly tmp = new THREE.Vector3();
  private manual = 0;

  constructor(private readonly scene: THREE.Scene, private readonly q: QualitySettings) {
    const s = this.sun; s.castShadow = q.shadows; s.shadow.mapSize.setScalar(q.shadowMapSize); s.name = 'sun';
    s.shadow.bias = -0.0004; s.shadow.normalBias = 0.035; s.shadow.radius = q.tier === 'low' ? 1.2 : 2.0;
    this.setShadowRange(30);
    scene.add(s, s.target, this.hemi);
  }
  setShadowRange(units: number): void {
    this.range = units; const c = this.sun.shadow.camera;
    c.left = c.bottom = -units; c.right = c.top = units; c.near = 1; c.far = 220; c.updateProjectionMatrix();
    this.sun.shadow.normalBias = 0.035 * (units / 30) * (2048 / this.sun.shadow.mapSize.x);
  }
  /** The sharp shadow area is a square around this point. Moves in whole texels, so edges do not crawl. */
  followShadow(t: THREE.Vector3, range?: number): void {
    if (range && range !== this.range) this.setShadowRange(range);
    this.manual = 2; this.place(t);
  }
  private place(t: THREE.Vector3): void {
    const d = env.sunDir.value, texel = (2 * this.range) / this.sun.shadow.mapSize.x;
    this.right.set(d.z, 0, -d.x).normalize(); this.up.crossVectors(d, this.right);
    const x = Math.round(t.dot(this.right) / texel) * texel, y = Math.round(t.dot(this.up) / texel) * texel, z = t.dot(d);
    this.center.set(0, 0, 0).addScaledVector(this.right, x).addScaledVector(this.up, y).addScaledVector(d, z);
    this.sun.target.position.copy(this.center); this.sun.position.copy(this.center).addScaledVector(d, 110);
    this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
  }
  /** Until somebody calls followShadow, the shadow stays in front of the camera. */
  update(camera: THREE.Camera): void {
    if (this.manual > 0) return;
    const e = camera.matrixWorld.elements;
    this.place(this.tmp.set(e[12] - e[8] * this.range * 0.45, e[13] - e[9] * this.range * 0.45, e[14] - e[10] * this.range * 0.45));
  }

  set(preset: EnvPreset, o: EnvOptions = {}): void {
    const p = DEFS[preset], az = o.sunAzimuth ?? p.sunAz, vAz = o.volcanoAzimuth ?? 0.3;
    env.sunDir.value.set(Math.sin(az) * Math.cos(p.sunEl), Math.sin(p.sunEl), Math.cos(az) * Math.cos(p.sunEl));
    env.sunColor.value.copy(p.sun).multiplyScalar(p.sunI);
    env.skyColor.value.copy(p.hemiSky).multiplyScalar(p.hemiI + 0.25);
    env.rim.value.copy(p.rim); env.fogColor.value.copy(p.horizon); env.fogSun.value.copy(p.horizonSun);
    env.fogP.value.set(p.fog * (o.fog ?? 1), 0, 1, p.fogPow);
    env.snow.value.x = o.snow ?? (preset === 'snow' ? 0.9 : 0);
    this.sun.color.copy(p.sun); this.sun.intensity = p.sunI; this.sun.shadow.intensity = p.shadow;
    this.hemi.color.copy(p.hemiSky); this.hemi.groundColor.copy(p.hemiGround); this.hemi.intensity = p.hemiI;
    this.scene.fog = new THREE.FogExp2(env.fogColor.value, env.fogP.value.x);
    this.scene.background = null; this.scene.environmentIntensity = p.envI;
    this.weather = o.weather ?? p.weather; this.weatherAmount = o.weatherAmount ?? p.weatherN;
    Object.assign(grade, { exposure: p.exposure, contrast: p.contrast, saturation: p.saturation, vignette: p.vignette, bloom: p.bloom });
    grade.shadows.copy(p.shadows); grade.highlights.copy(p.highlights);
    this.place(this.center.clone());
    const volcano = o.noVolcano ? null : p.volcano, low = this.q.tier === 'low';
    this.dropMesh();
    withRenderer((r) => {
      const sizeC = low ? 1536 : this.q.tier === 'medium' ? 2048 : 3072, sizeV = low ? 1024 : 1536;
      const key = `${preset}|${az.toFixed(3)}|${volcano ? vAz.toFixed(3) : '-'}|${sizeC}`;
      const b = baked(key, () => ({
        key, clouds: p.clouds ? bakeClouds(r, p.clouds, env.sunDir.value, sizeC) : null,
        volcano: volcano ? bakeVolcano(r, volcano, env.sunDir.value, env.sunColor.value.clone(), env.skyColor.value.clone(), vAz, sizeV) : null,
      }));
      const defines: Record<string, string> = {};
      if (b.clouds) defines.EL_CLOUDS = ''; if (volcano) defines.EL_VOLCANO = ''; if (p.stars) defines.EL_STARS = '';
      if (p.aurora && !low) defines.EL_AURORA = ''; if (p.moon) defines.EL_MOON = ''; if (p.crater) defines.EL_CRATER = '';
      const uniforms = {
        ...envRefs(), elCrust: env.crust, elCrustN: env.crustN, uClouds: { value: b.clouds?.texture ?? null }, uVolc: { value: b.volcano?.texture ?? null },
        uZen: { value: p.zenith }, uMid: { value: p.mid }, uGround: { value: p.ground }, uDisc: { value: p.discCol.clone().multiplyScalar(p.disc) }, uLit: { value: p.cloudLit }, uShade: { value: p.cloudShade },
        uPLit: { value: p.plumeLit }, uPShade: { value: p.plumeShade }, uHill: { value: p.hills }, uSunC: { value: p.horizonSun },
        uSk: { value: new THREE.Vector4(p.cirrus, p.hillsH, p.stars, p.aurora) }, uPl: { value: new THREE.Vector4(p.plume[0], p.plume[1], p.plume[2], p.glow) },
        uVo: { value: new THREE.Vector4(vAz, VOLCANO_WINDOW.x, VOLCANO_WINDOW.y, Math.atan((volcano?.height ?? 0) * 0.78)) },
        uCr: { value: new THREE.Vector4(o.craterRadius ?? 130, o.craterHeight ?? 210, 0, 0) },
      };
      const make = (extra: Record<string, string>): THREE.ShaderMaterial => new THREE.ShaderMaterial({
        name: 'sky', vertexShader: VERT, fragmentShader: FRAG, uniforms, defines: { ...defines, ...extra }, side: THREE.BackSide,
        transparent: true, blending: THREE.NoBlending, depthWrite: false, fog: false,
      });
      const geo = new THREE.BoxGeometry(2, 2, 2);
      // image light
      const envMat = make({ EL_ENV: '' }), es = new THREE.Scene(); es.add(new THREE.Mesh(geo, envMat)); es.children[0].frustumCulled = false;
      const gen = new THREE.PMREMGenerator(r); const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
      const rt = gen.fromScene(es, 0.02, 0.1, 100) as unknown as THREE.WebGLRenderTarget; r.toneMapping = tm; gen.dispose(); envMat.dispose();
      this.envRT?.dispose(); this.envRT = rt; this.scene.environment = rt.texture;
      this.mesh = new THREE.Mesh(geo, make({}));
      this.mesh.name = 'sky'; this.mesh.frustumCulled = false; this.mesh.renderOrder = -20; // after the solids and the lava: only empty pixels pay
      this.mesh.onBeforeRender = (rr) => grabDepth(rr);
      this.scene.add(this.mesh);
    });
    if (!getRenderer()) console.warn('fx: environment() before new Post(renderer): the sky appears once a renderer is known');
  }
  private dropMesh(): void {
    if (!this.mesh) return;
    this.scene.remove(this.mesh); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh = null;
  }
  dispose(): void {
    this.dropMesh(); this.envRT?.dispose(); this.scene.environment = null;
    this.sun.shadow.map?.dispose(); this.sun.dispose(); this.scene.remove(this.sun, this.sun.target, this.hemi);
  }
}
