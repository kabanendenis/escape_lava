// Magnus: basalt boulders over a white-hot core. Shared by the giant and his separate hands.
import * as THREE from 'three';
import { after, extend } from './dragon-materials';

export interface MagnusTextures { rock: THREE.Texture; lava: THREE.Texture }
export interface MagnusUniforms {
  uTime: { value: number };
  /** 0 sleepy ember … 1 furious. */
  uMood: { value: number };
  /** How far the boulders drift off the body. */
  uPuff: { value: number };
  /** Extra light in the furnace (mouth and crater). */
  uFurnace: { value: number };
  uFrozen: { value: number };
  uFlash: { value: number };
  /** World height of the lava, for the glow it throws on the undersides. */
  uFloor: { value: number };
  uGaze: { value: THREE.Vector4 };
  uPupil: { value: number };
  uRockTex: { value: THREE.Texture }; uLavaTex: { value: THREE.Texture };
}
export const magnusUniforms = (t: MagnusTextures): MagnusUniforms => ({
  uTime: { value: 0 }, uMood: { value: 0.4 }, uPuff: { value: 0 }, uFurnace: { value: 0 }, uFrozen: { value: 0 }, uFlash: { value: 0 }, uFloor: { value: 0 },
  uGaze: { value: new THREE.Vector4() }, uPupil: { value: 0.5 }, uRockTex: { value: t.rock }, uLavaTex: { value: t.lava },
});

const COMMON = /* glsl */`
  uniform float uTime, uMood, uPuff, uFurnace, uFrozen, uFlash, uFloor;
  vec3 hot(float h) {
    vec3 c = mix(vec3(0.16, 0.008, 0.002), vec3(0.95, 0.075, 0.006), smoothstep(0.0, 0.38, h));
    c = mix(c, vec3(1.0, 0.34, 0.03), smoothstep(0.34, 0.66, h));
    return mix(c, vec3(1.0, 0.80, 0.38), smoothstep(0.66, 1.0, h));
  }
`;

export function rockMaterial(u: MagnusUniforms, detail = 1): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0 });
  m.name = 'magnus-rock';
  m.defines = { ...m.defines, USE_UV: '' };
  extend(m, `magnus-rock${detail}`, u, (s) => {
    s.vertexShader = after(s.vertexShader, 'common', `${COMMON} attribute vec4 rockTone; attribute vec4 drift; varying vec4 vTone; varying float vUp; varying float vH;`);
    s.vertexShader = after(s.vertexShader, 'begin_vertex', /* glsl */`
      vTone = rockTone;
      float bob = sin(uTime * 1.3 + drift.w * 11.0) * (1.0 - uFrozen);
      transformed += drift.xyz * (uPuff * (1.0 + 0.5 * drift.w) + (0.10 + 0.12 * uMood) * bob) * ${detail.toFixed(2)};`);
    s.vertexShader = after(s.vertexShader, 'defaultnormal_vertex', 'vUp = (transpose(mat3(viewMatrix)) * transformedNormal).y;');
    s.vertexShader = after(s.vertexShader, 'project_vertex', `vH = (modelMatrix * vec4(transformed, 1.0)).y - uFloor;`);
    let f = s.fragmentShader;
    f = after(f, 'common', `${COMMON} varying vec4 vTone; varying float vUp; varying float vH; uniform sampler2D uRockTex, uLavaTex;`);
    f = after(f, 'map_fragment', /* glsl */`
      vec3 rk = texture2D(uRockTex, vUv * ${(1 / detail).toFixed(2)}).rgb;
      float tooth = step(0.15, vTone.a);
      vec3 stone = mix(vec3(0.034, 0.030, 0.036), vec3(0.105, 0.084, 0.082), vTone.g * 0.75 + rk.b * 0.35);
      stone = mix(stone, vec3(0.30, 0.255, 0.23), smoothstep(0.55, 0.95, vUp) * (0.25 + 0.5 * rk.b));      // ash on top
      stone = mix(stone, vec3(0.60, 0.43, 0.24) * (0.7 + 0.5 * rk.b), tooth);
      stone = mix(stone, mix(vec3(0.05, 0.22, 0.42), vec3(0.50, 0.86, 1.0), smoothstep(-0.2, 0.9, vUp) * 0.75 + rk.b * 0.35), uFrozen * 0.88);
      diffuseColor.rgb = stone * (0.25 + 0.75 * vTone.r);`);
    f = after(f, 'roughnessmap_fragment', 'roughnessFactor = mix(0.92 - 0.25 * rk.b, 0.28, max(uFrozen * 0.8, tooth * 0.5));');
    f = after(f, 'normal_fragment_maps', /* glsl */`
      // the box-projected uv has no stored tangents: build the frame from derivatives
      vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vUv), s1 = dFdy(vUv);
      vec3 q1p = cross(q1, normal), q0p = cross(normal, q0); vec3 tT = q1p * s0.x + q0p * s1.x, tB = q1p * s0.y + q0p * s1.y;
      float dt = max(dot(tT, tT), dot(tB, tB)); dt = dt == 0.0 ? 0.0 : inversesqrt(dt);
      vec2 nm = (rk.rg * 2.0 - 1.0) * (1.0 - 0.75 * tooth);
      normal = normalize(normal + (tT * nm.x + tB * nm.y) * dt * 0.95);`);
    f = after(f, 'emissivemap_fragment', /* glsl */`
      float pulse = 0.72 + 0.28 * sin(uTime * (1.4 + 2.2 * uMood) + vTone.g * 6.0);
      float ember = vTone.b * vTone.b * (0.75 + 0.35 * pulse) * (0.55 + 0.6 * uMood);
      float ck = texture2D(uLavaTex, vUv * ${(detail < 1 ? 1.9 : 0.55).toFixed(3)}).r * smoothstep(0.42, 0.62, vTone.g) * (1.0 - tooth);
      ck *= smoothstep(0.10, 0.75, uMood) * pulse;
      float h = max(ember, ck * 0.85) * (1.0 - uFrozen);
      totalEmissiveRadiance += hot(h) * h * 2.4 + vec3(1.0, 0.93, 0.82) * uFlash + (0.3 + diffuseColor.rgb * 9.0) * vec3(0.30, 0.055, 0.008) * smoothstep(0.35, -0.9, vUp) * exp(-max(vH, 0.0) * 0.035) * (1.0 - uFrozen) + tooth * vec3(0.10, 0.06, 0.025) * (1.0 - uFrozen)
        + uFrozen * diffuseColor.rgb * vec3(0.10, 0.42, 0.75);`);
    f = f.replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= 0.35 + 0.65 * vTone.r;\n#include <aomap_fragment>');
    s.fragmentShader = f;
  });
  return m;
}

export function coreMaterial(u: MagnusUniforms, detail = 1): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  m.name = 'magnus-core';
  extend(m, `magnus-core${detail}`, u, (s) => {
    s.vertexShader = after(s.vertexShader, 'common', 'attribute vec2 aux; varying vec2 vAux; varying vec3 vRest; varying vec3 vN0;');
    s.vertexShader = after(s.vertexShader, 'begin_vertex', 'vAux = aux; vRest = position; vN0 = normal;');
    let f = s.fragmentShader;
    f = after(f, 'common', `${COMMON} varying vec2 vAux; varying vec3 vRest; varying vec3 vN0; uniform sampler2D uLavaTex;`);
    f = after(f, 'map_fragment', /* glsl */`
      // lava runs down the body; two projections blended by the rest normal
      vec3 p = vRest * ${(0.055 / detail).toFixed(4)}; vec3 w = pow(abs(normalize(vN0)), vec3(5.0)); w /= w.x + w.y + w.z;
      vec2 run = vec2(0.0, uTime * 0.035 * (1.0 - uFrozen));
      vec3 t1 = texture2D(uLavaTex, p.xy + run).rgb * w.z + texture2D(uLavaTex, p.zy + run).rgb * w.x + texture2D(uLavaTex, p.xz).rgb * w.y;
      vec3 t2 = texture2D(uLavaTex, p.xy * 1.9 - run * 0.6 + 0.37).rgb * (w.z + w.y) + texture2D(uLavaTex, p.zy * 1.9 - run * 0.6 + 0.37).rgb * w.x;
      float h = 0.24 + 0.62 * t1.g * t2.g * 2.0 + 0.18 * uMood;
      h -= smoothstep(0.20, 0.55, t1.b) * 0.30 * (1.0 - uMood * 0.5);                       // cooling skin
      h += (0.10 + 0.10 * uMood) * sin(uTime * (1.4 + 2.2 * uMood) + vRest.y * 0.12);
      h = mix(h, 0.60 + 0.22 * uFurnace + 0.45 * (t1.g - 0.5), vAux.x);
      h = clamp(h, 0.0, 1.15) * (1.0 - uFrozen);
      float gain = 0.75 + 0.75 * h * h + vAux.x * (0.25 + 0.75 * uFurnace) + 0.35 * uMood;
      diffuseColor.rgb = hot(h) * gain + mix(vec3(0.0), vec3(0.01, 0.13, 0.27) + vec3(0.08, 0.30, 0.42) * t1.b, uFrozen) + vec3(1.0, 0.93, 0.82) * uFlash;`);
    s.fragmentShader = f;
  });
  return m;
}

export function magnusEyeMaterial(u: MagnusUniforms): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  m.name = 'magnus-eye';
  extend(m, 'magnus-eye', u, (s) => {
    s.vertexShader = after(s.vertexShader, 'common', 'attribute vec3 gaze; varying vec3 vGaze;');
    s.vertexShader = after(s.vertexShader, 'begin_vertex', 'vGaze = gaze;');
    s.fragmentShader = after(after(s.fragmentShader, 'common', `${COMMON} varying vec3 vGaze; uniform vec4 uGaze; uniform float uPupil;`), 'map_fragment', /* glsl */`
      vec2 e = vGaze.xy, p = e - (vGaze.z > 0.0 ? uGaze.xy : uGaze.zw);
      float r = length(p), aa = fwidth(r) + 0.006, R = 0.20 + 0.20 * uPupil;
      float fl = 0.5 + 0.5 * sin(atan(p.y, p.x) * 5.0 + uTime * 5.0 + r * 9.0);
      vec3 c = mix(vec3(1.0, 0.74, 0.22) * 1.35, vec3(1.0, 0.30, 0.03) * 1.25, smoothstep(0.42, 0.95, length(e) + fl * 0.06));
      c = mix(c, vec3(0.75, 0.10, 0.01) * 1.2, (1.0 - smoothstep(R + 0.02, R + 0.17, r)) * 0.9);
      c = mix(c, vec3(0.035, 0.006, 0.002), 1.0 - smoothstep(R - aa, R + aa, r));
      c += vec3(1.6, 1.3, 0.9) * (1.0 - smoothstep(0.075, 0.075 + aa * 1.5, length(p - vec2(-0.13, 0.16))));
      c *= 0.55 + 0.45 * smoothstep(0.85, 0.1, e.y);
      c = mix(c, vec3(0.20, 0.42, 0.55) * (0.4 + step(R, r)), uFrozen * 0.9);
      diffuseColor.rgb = c + vec3(1.0, 0.93, 0.82) * uFlash;`);
  });
  return m;
}
