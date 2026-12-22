// The dragon's three materials. All of them are MeshStandardMaterial with small additions that keep the
// original #include lines, so fx/materials patchMaterial can be applied before or after them.
import * as THREE from 'three';

export interface DragonTextures { wild: THREE.Texture; tame: THREE.Texture; normal: THREE.Texture; mask: THREE.Texture; wing: THREE.Texture }

export interface DragonUniforms {
  uTime: { value: number };
  /** 0 wild … 1 tame */
  uLook: { value: number };
  /** Lava cracks and wing veins, 1 = calm, 2+ = furious. */
  uHeat: { value: number };
  /** Fire inside: strength, and how far up the neck it has climbed (0 chest … 1 mouth). */
  uFire: { value: THREE.Vector2 };
  uFlash: { value: number };
  uBillow: { value: THREE.Vector2 };
  uGaze: { value: THREE.Vector4 };
  uPupil: { value: number };
  uSun: { value: THREE.Vector3 };
  uTameTex: { value: THREE.Texture | null };
  uMaskTex: { value: THREE.Texture | null };
  uWingTex: { value: THREE.Texture | null };
}

export function dragonUniforms(t: DragonTextures): DragonUniforms {
  return {
    uTime: { value: 0 }, uLook: { value: 0 }, uHeat: { value: 1 }, uFire: { value: new THREE.Vector2() }, uFlash: { value: 0 },
    uBillow: { value: new THREE.Vector2() }, uGaze: { value: new THREE.Vector4() }, uPupil: { value: 0.5 }, uSun: { value: new THREE.Vector3(0.3, 0.9, 0.2) },
    uTameTex: { value: t.tame }, uMaskTex: { value: t.mask }, uWingTex: { value: t.wing },
  };
}

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

/** Adds shader code around the standard chunks without removing them, and keeps an earlier hook working. */
export function extend(mat: THREE.Material, key: string, uniforms: object, fn: (s: Shader) => void): void {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey;
  const had = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile');
  mat.onBeforeCompile = (s, r) => { if (had) prev.call(mat, s, r); Object.assign(s.uniforms, uniforms); fn(s as Shader); };
  mat.customProgramCacheKey = () => (had ? prevKey.call(mat) : '') + key;
}
export const after = (src: string, chunk: string, code: string): string => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);
export const before = (src: string, chunk: string, code: string): string => src.replace(`#include <${chunk}>`, `${code}\n#include <${chunk}>`);

const LAVA = /* glsl */`
  vec3 lavaRamp(float h) { return mix(vec3(0.75, 0.035, 0.004), mix(vec3(1.0, 0.22, 0.02), vec3(1.0, 0.72, 0.26), smoothstep(0.55, 1.0, h)), smoothstep(0.0, 0.55, h)); }
`;
/** The change of look sweeps from the nose to the tail. */
const LOOK = /* glsl */`
  uniform float uLook, uTime, uHeat, uFlash; uniform vec2 uFire;
  varying vec3 vRest;
  float lookAt01(float n) { float w = (5.9 - vRest.z) / 14.5 * 0.8 + abs(vRest.x) * 0.02 + n * 0.1; return smoothstep(0.0, 0.10, uLook * 1.12 - w); }
  float lookEdge(float k) { return k * (1.0 - k) * 4.0; }
`;

export function bodyMaterial(t: DragonTextures, u: DragonUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: t.wild, normalMap: t.normal, roughness: 1, metalness: 0 });
  m.name = 'dragon-body';
  extend(m, 'dragon-body', u, (s) => {
    s.vertexShader = after(s.vertexShader, 'common', 'attribute vec2 aux; varying vec2 vAux; varying vec3 vRest;');
    s.vertexShader = after(s.vertexShader, 'begin_vertex', 'vAux = aux; vRest = position;');
    let f = s.fragmentShader;
    f = after(f, 'common', `${LOOK}${LAVA} varying vec2 vAux; uniform sampler2D uTameTex, uMaskTex;`);
    f = after(f, 'map_fragment', /* glsl */`
      vec3 dMask = texture2D(uMaskTex, vMapUv).rgb;
      float dLook = lookAt01(dMask.g);
      diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uTameTex, vMapUv).rgb, dLook);`);
    f = after(f, 'roughnessmap_fragment', 'roughnessFactor = mix(dMask.g, 0.25 + dMask.g * 0.75, dLook);');
    f = after(f, 'emissivemap_fragment', /* glsl */`
      float pulse = 0.78 + 0.22 * sin(uTime * 2.1 + vRest.z * 1.3 - vRest.y);
      float crack = dMask.r;
      totalEmissiveRadiance += lavaRamp(crack * pulse) * crack * crack * (1.0 - dLook) * 3.4 * uHeat * pulse;
      totalEmissiveRadiance += vec3(1.0, 0.55, 0.12) * lookEdge(dLook) * 1.6;
      // fire climbing the neck, seen through the skin, then lighting the open mouth
      float climb = 1.0 - vAux.y;
      float wave = smoothstep(-0.30, 0.0, uFire.y - climb) * mix(1.0, 0.55, smoothstep(0.0, 0.5, uFire.y - climb));
      float inner = vAux.x * vAux.x * wave * uFire.x;
      totalEmissiveRadiance += lavaRamp(clamp(inner * 1.25, 0.0, 1.0)) * inner * 5.0 * (0.85 + 0.15 * sin(uTime * 23.0 + climb * 9.0));
      totalEmissiveRadiance += vec3(1.0, 0.16, 0.03) * vAux.x * step(vAux.y, 0.001) * (0.35 * (1.0 - dLook) + 0.05);
      float rimE = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      totalEmissiveRadiance += vec3(0.85, 0.13, 0.025) * rimE * rimE * rimE * (1.0 - dLook) * 0.42;      // obsidian never vanishes in the dark
      totalEmissiveRadiance += vec3(1.0, 0.92, 0.8) * uFlash;`);
    f = before(f, 'aomap_fragment', 'reflectedLight.indirectDiffuse *= dMask.b; reflectedLight.indirectSpecular *= dMask.b;');
    s.fragmentShader = f;
  });
  return m;
}

export function wingMaterial(u: DragonUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, side: THREE.DoubleSide });
  m.name = 'dragon-wing';
  m.defines = { ...m.defines, USE_UV: '' };
  extend(m, 'dragon-wing', u, (s) => {
    s.vertexShader = after(s.vertexShader, 'common', 'attribute vec2 aux; varying vec2 vAux; varying vec3 vRest; uniform vec2 uBillow; uniform float uTime;');
    s.vertexShader = after(s.vertexShader, 'begin_vertex', /* glsl */`
      vAux = aux; vRest = position;
      float bil = (position.x > 0.0 ? uBillow.x : uBillow.y) * (1.0 - aux.y);
      transformed += normal * aux.x * (bil + 0.03 * sin(uTime * 9.0 + position.x * 2.0 + position.z * 3.0));`);
    let f = s.fragmentShader;
    f = after(f, 'common', `${LOOK}${LAVA} varying vec2 vAux; uniform sampler2D uWingTex; uniform vec3 uSun;`);
    f = after(f, 'map_fragment', /* glsl */`
      vec3 wTex = texture2D(uWingTex, vUv).rgb;
      float dLook = lookAt01(wTex.b);
      float tipT = smoothstep(1.5, 8.5, abs(vRest.x));
      vec3 wildC = mix(vec3(0.20, 0.022, 0.020), vec3(0.055, 0.012, 0.016), tipT * 0.8 + wTex.r * 0.6);
      vec3 tameC = mix(vec3(0.05, 0.42, 0.40), vec3(0.95, 0.42, 0.09), smoothstep(0.25, 0.95, wTex.b * 0.35 + (1.0 - tipT) * 0.75));
      tameC = mix(tameC, vec3(0.02, 0.24, 0.26), wTex.r * 0.55);
      wildC *= 0.8 + 0.5 * wTex.b; tameC *= 0.85 + 0.3 * wTex.b;
      diffuseColor.rgb = mix(wildC, tameC, dLook) * (1.0 - 0.35 * wTex.g);`);
    f = after(f, 'emissivemap_fragment', /* glsl */`
      float pulse = 0.7 + 0.3 * sin(uTime * 2.1 - abs(vRest.x) * 0.9);
      totalEmissiveRadiance += lavaRamp(wTex.g * 0.8 * pulse) * wTex.g * wTex.g * (1.0 - dLook) * 0.7 * uHeat * (1.0 - 0.6 * tipT);
      totalEmissiveRadiance += vec3(1.0, 0.55, 0.12) * lookEdge(dLook) * 1.6 + vec3(1.0, 0.92, 0.8) * uFlash;`);
    // sunlight coming through the skin
    f = after(f, 'lights_fragment_end', /* glsl */`
      vec3 thru = mix(vec3(1.0, 0.10, 0.03), mix(vec3(0.10, 0.85, 0.65), vec3(1.0, 0.50, 0.10), smoothstep(0.25, 0.95, wTex.b * 0.35 + (1.0 - tipT) * 0.75)), dLook) * (1.0 - 0.75 * wTex.r) * (1.0 - 0.6 * wTex.g);
      #if NUM_DIR_LIGHTS > 0
        for (int i = 0; i < 1; i++) {
          float back = saturate(-dot(geometryNormal, directionalLights[i].direction));
          float to = pow(saturate(-dot(geometryViewDir, directionalLights[i].direction)), 3.0);
          reflectedLight.directDiffuse += thru * directionalLights[i].color * back * (0.16 + 0.45 * to);
        }
      #endif
      reflectedLight.indirectDiffuse += thru * 0.05 * saturate(1.0 - abs(dot(geometryNormal, geometryViewDir)));`);
    s.fragmentShader = f;
  });
  return m;
}

export function eyeMaterial(u: DragonUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0 });
  m.name = 'dragon-eye';
  extend(m, 'dragon-eye', u, (s) => {
    s.vertexShader = after(s.vertexShader, 'common', 'attribute vec3 gaze; varying vec3 vGaze; varying vec3 vRest;');
    s.vertexShader = after(s.vertexShader, 'begin_vertex', 'vGaze = gaze; vRest = position;');
    let f = s.fragmentShader;
    f = after(f, 'common', `${LOOK}${LAVA} varying vec3 vGaze; uniform vec4 uGaze; uniform float uPupil;`);
    f = after(f, 'map_fragment', /* glsl */`
      vec2 e = vGaze.xy;                                   // +x is toward the nose side of the eye frame
      vec2 g = vGaze.z > 0.0 ? uGaze.xy : uGaze.zw;
      vec2 p = e - g;
      float r = length(p);
      float aa = fwidth(r) + 0.004;
      float dLook = smoothstep(0.05, 0.25, uLook * 1.12);
      float iris = 1.0 - smoothstep(0.66 - aa, 0.66 + aa, r);
      float ringD = smoothstep(0.48, 0.66, r) * iris;
      float ang = atan(p.y, p.x);
      float rays = 0.5 + 0.5 * sin(ang * 17.0 + sin(ang * 7.0) * 1.5);
      // slit when wild, round and wide when tame
      vec2 slit = p / vec2(mix(0.07 + 0.22 * uPupil, 0.20 + 0.20 * uPupil, dLook), mix(0.52, 0.25 + 0.20 * uPupil, dLook));
      float pr = length(slit); float pa = fwidth(pr) + 0.01;
      float pupil = 1.0 - smoothstep(1.0 - pa, 1.0 + pa, pr);
      vec3 white = mix(vec3(0.16, 0.035, 0.02), vec3(0.93, 0.90, 0.82), dLook);
      vec3 inC = mix(vec3(1.0, 0.72, 0.10), vec3(1.0, 0.80, 0.22), dLook), outC = mix(vec3(0.95, 0.16, 0.01), vec3(0.05, 0.60, 0.52), dLook);
      vec3 ic = mix(inC, outC, smoothstep(0.20, 0.60, r + rays * 0.05 - p.y * 0.12)) * (0.82 + 0.3 * rays * smoothstep(0.15, 0.4, r));
      ic *= 1.0 - 0.75 * ringD * ringD;
      vec3 col = mix(white, ic, iris);
      col = mix(col, vec3(0.012, 0.006, 0.01), pupil * iris);
      float shade = smoothstep(0.75, 0.05, e.y);           // the brow's shadow on the eyeball
      col *= 0.45 + 0.55 * shade;
      float hl = 1.0 - smoothstep(0.115, 0.14, length(p - vec2(-0.17 * vGaze.z, 0.24)));
      hl += (1.0 - smoothstep(0.05, 0.07, length(p - vec2(0.18 * vGaze.z, -0.20)))) * 0.6;
      diffuseColor.rgb = mix(col, vec3(1.0), saturate(hl));
      vec3 eGlow = ic * iris * (1.0 - pupil) * (1.0 - dLook) * 0.85 * (0.55 + 0.45 * uHeat) + vec3(1.0, 0.95, 0.85) * saturate(hl) * 0.9 + col * dLook * 0.12;`);
    f = after(f, 'emissivemap_fragment', 'totalEmissiveRadiance += eGlow * (0.5 + 0.5 * shade) + vec3(1.0, 0.92, 0.8) * uFlash;');
    s.fragmentShader = f;
  });
  return m;
}
