// The shared look of every solid thing: lava light from below, rim light, fog that matches the sky, snow, hit flash, dissolve.
import * as THREE from 'three';
import { GLSL_ENV, env, envRefs, lavaUniforms } from './shared';
export { lavaUniforms } from './shared';

export interface PatchOptions {
  /** May snow settle on it? Default true; skinned meshes never collect snow. */
  snow?: boolean;
  /** Procedural basalt instead of the texture. Use rockMaterial(). */
  rock?: boolean;
  /** Bigger = finer rock. Default 1. */
  rockScale?: number;
}
/**
 * State of a hit, shared by all meshes of one figure. Set the numbers, nothing else to call.
 * flash 0..1 paints it with `color`; dissolve 0..1 burns it away from the bottom up.
 */
export interface HitState { flash: number; dissolve: number; color: THREE.Color }

const patched = new WeakSet<THREE.Material>();
interface HitUniforms { elHit: { value: THREE.Vector4 }; elHitB: { value: THREE.Vector2 } }
const hits = new WeakMap<THREE.Material, HitUniforms>();
const WHITE = new THREE.Color(1, 1, 1);
// `discard` anywhere in a shader turns off early depth rejection (2.3 ms per frame on the island at 1080p), so only
// materials that really can burn away have it: skinned ones, instanceHits(), and any other from its first dissolve on.
const melts = new WeakSet<THREE.Material>();
/** Compile the burning variant now, while the loading screen is up. Otherwise the first dissolve does it. */
export function canDissolve(m: THREE.Material): void { if (!melts.has(m)) { melts.add(m); m.needsUpdate = true; } }

/** Gives every mesh under `root` one common HitState. Works with shared materials and with skinned meshes. */
export function hitState(root: THREE.Object3D): HitState {
  const s: HitState = { flash: 0, dissolve: 0, color: new THREE.Color(1, 1, 1) };
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.userData.hit = s; });
  return s;
}
/** The same for one InstancedMesh: `set(i, flash, dissolve)`. */
export function instanceHits(mesh: THREE.InstancedMesh): { set(i: number, flash: number, dissolve?: number): void } {
  const src = mesh.geometry, g = new THREE.BufferGeometry();
  for (const k in src.attributes) g.setAttribute(k, src.attributes[k]);
  g.setIndex(src.index); g.boundingBox = src.boundingBox; g.boundingSphere = src.boundingSphere;
  for (const s of src.groups) g.addGroup(s.start, s.count, s.materialIndex);
  const a = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 2), 2).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('elInst', a); mesh.geometry = g; for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) canDissolve(m);
  return { set(i, flash, dissolve = 0) { a.setXY(i, flash, dissolve); a.needsUpdate = true; } };
}

const VERT_PARS = /* glsl */`
varying vec3 vElW;
#ifdef USE_INSTANCING
attribute vec2 elInst; varying vec2 vElInst;
#endif
void main() {`;
const VERT_MAIN = /* glsl */`#include <project_vertex>
  vec4 elW4 = vec4(transformed, 1.0);
  #ifdef USE_BATCHING
  elW4 = batchingMatrix * elW4;
  #endif
  #ifdef USE_INSTANCING
  elW4 = instanceMatrix * elW4; vElInst = elInst;
  #endif
  vElW = (modelMatrix * elW4).xyz;`;

const FRAG_PARS = /* glsl */`
varying vec3 vElW;
#ifdef EL_INST
varying vec2 vElInst;
#endif
${GLSL_ENV}
uniform float elLavaLevel; uniform vec3 elLavaColor; uniform float elLavaStrength; uniform vec4 elLavaArea; uniform float elLavaReach;
uniform vec3 elRim; uniform vec4 elSnow; uniform vec4 elHit; uniform vec2 elHitB;
#ifdef EL_ROCK
uniform sampler2D elCrust; uniform sampler2D elCrustN; uniform float elRockScale; uniform vec3 elRockA; uniform vec3 elRockB; uniform vec4 elRockP;
#endif
float elSnowMask = 0.0; float elBurn = 0.0; vec3 elGlow = vec3(0.0);
float elLavaNear() {
  vec2 d = max(abs(vElW.xz - elLavaArea.xy) - elLavaArea.zw, 0.0);
  return elLavaStrength * exp(-length(d) / elLavaReach);
}
void main() {`;
// after the colour is known: dissolve, snow, rock
const FRAG_COLOR = /* glsl */`
  vec4 elH = elHit; float elDis = elHitB.x;
  #ifdef EL_INST
  elH.a = max(elH.a, vElInst.x); elDis = max(elDis, vElInst.y);
  #endif
  #ifdef EL_DIS
  if (elDis > 0.001) {
    float dn = texture2D(elNoise, vElW.xy * 0.13 + vElW.zz * 0.09).a * 0.65 + texture2D(elNoise, vElW.zy * 0.31).g * 0.35;
    float cut = elDis * 1.25 - 0.12; if (dn < cut) discard;
    elBurn = 1.0 - smoothstep(0.0, 0.11, dn - cut);
  }
  #endif`;
const FRAG_ROCK_COLOR = /* glsl */`
  #ifdef EL_ROCK
  vec3 elGN = normalize(cross(dFdx(vElW), dFdy(vElW)) + vec3(0.0, 1e-9, 0.0));
  #ifndef FLAT_SHADED
  elGN = normalize(vElNw);
  #endif
  vec3 elTw = pow(abs(elGN), vec3(5.0)); elTw /= elTw.x + elTw.y + elTw.z;
  vec3 elRp = vElW * 0.045 * elRockScale;
  vec4 elRx = texture2D(elCrust, elRp.zy), elRy = texture2D(elCrust, elRp.xz), elRz = texture2D(elCrust, elRp.xy);
  vec4 elR = elRx * elTw.x + elRy * elTw.y + elRz * elTw.z;
  vec3 elMac = texture2D(elNoise, vElW.xz * 0.009 + vElW.y * 0.006).rgb;
  float elLay = texture2D(elNoise, vec2(vElW.y * 0.05 + elMac.r * 0.7, 0.3)).g; // strata
  float elCav = mix(1.0, smoothstep(0.0, 0.14, elR.g), 0.10 + 0.55 * smoothstep(0.45, 0.62, elMac.g)) * (0.45 + 0.55 * smoothstep(0.0, 0.10, elR.r));
  diffuseColor.rgb *= mix(elRockA, elRockB, clamp(elR.a * 0.40 + (elLay - 0.5) * 0.8 + (elMac.b - 0.4) * 0.6 + 0.26, 0.0, 1.0)) * (0.45 + 0.55 * elCav);
  {
    // cracks glow where the lava is close underneath
    float hh = vElW.y - elLavaLevel; float heat = elLavaNear() * exp(-max(hh, 0.0) / elRockP.x) * elRockP.y * (1.0 - 0.7 * smoothstep(0.75, 0.97, elGN.y));
    float width = 0.05 + 0.10 * heat; float pulse = 0.75 + 0.35 * sin(elTime * 0.9 + elMac.g * 22.0);
    float ck = (1.0 - smoothstep(width * 0.35, width, elR.r)) * smoothstep(0.52, 0.72, elMac.g + heat * 0.42);
    elGlow += elHeat(clamp(ck * (0.30 + 0.62 * heat) * pulse, 0.0, 0.9)) * step(0.02, heat) * smoothstep(0.02, 0.2, heat);
  }
  #endif`;
const FRAG_NORMAL = /* glsl */`
  #ifdef EL_ROCK
  {
    vec4 nx = texture2D(elCrustN, elRp.zy) - 0.5019, ny = texture2D(elCrustN, elRp.xz) - 0.5019, nz = texture2D(elCrustN, elRp.xy) - 0.5019;
    vec2 a = nx.rg * 0.95 + nx.ba * 0.75, b = ny.rg * 0.95 + ny.ba * 0.75, c = nz.rg * 0.95 + nz.ba * 0.75;
    vec3 g = vec3(0.0, a.y, a.x) * elTw.x + vec3(b.x, 0.0, b.y) * elTw.y + vec3(c.x, c.y, 0.0) * elTw.z;
    vec3 wn = inverseTransformDirection(normal, viewMatrix); g -= wn * dot(g, wn);
    normal = normalize((viewMatrix * vec4(normalize(wn - g * elRockP.z), 0.0)).xyz);
  }
  #endif
  vec3 elN = inverseTransformDirection(normal, viewMatrix);
  #ifdef EL_SNOW
  if (elSnow.x > 0.0) {
    float sn = texture2D(elNoise, vElW.xz * 0.045 * elSnow.w * 2.8 + vElW.y * 0.02).r * 0.6 + texture2D(elNoise, vElW.xz * 0.21).a * 0.4;
    float up = elN.y + (sn - 0.5) * 0.7; float th = mix(1.05, elSnow.y, clamp(elSnow.x, 0.0, 1.0));
    elSnowMask = smoothstep(th - 0.05, th + 0.07, up) * smoothstep(-0.05, 0.25, elN.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.86, 0.95), elSnowMask);
    roughnessFactor = mix(roughnessFactor, 0.72, elSnowMask);
    float sp = texture2D(elNoise, vElW.xz * 1.9 + vElW.y).g * texture2D(elNoise, vElW.zx * 2.3 + normalize(cameraPosition - vElW).xy * 0.35).a;
    elGlow += elSnowMask * elSnow.z * smoothstep(0.50, 0.56, sp) * elSunColor * 0.55 * max(dot(elN, elSunDir), 0.0);
  }
  #endif`;
const FRAG_LIGHT = /* glsl */`
  {
    vec3 elTo = vElW - cameraPosition; vec3 elVd = -normalize(elTo);
    float hh = vElW.y - elLavaLevel, near = elLavaNear();
    if (near > 0.01) {
      float h = max(hh, 0.0);
      float fall = 0.62 * exp(-h / elLavaReach * 2.2) + 0.38 * exp(-h / elLavaReach * 0.8);
      float down = 0.5 - 0.5 * elN.y; float wrap = mix(down * 0.75, 1.0, down * down) * smoothstep(-0.02, 0.25, down);
      float fl = 0.90 + 0.10 * sin(elTime * 2.3 + vElW.x * 0.35 + vElW.z * 0.21) * sin(elTime * 3.7 - vElW.z * 0.4);
      vec3 l = elLavaColor * (near * fall * fl);
      outgoingLight += diffuseColor.rgb * l * (wrap * 2.6);
      // the lava mirrored in smooth faces
      float mir = smoothstep(0.1, -0.6, reflect(-elVd, elN).y) * (1.0 - roughnessFactor * 0.75);
      outgoingLight += l * mir * (0.10 + 0.5 * pow(max(1.0 - max(dot(elN, elVd), 0.0), 0.0), 3.0));
      // the hot waterline
      float hn = texture2D(elNoise, vec2(vElW.x + vElW.z, vElW.y) * 0.16 + elTime * 0.01).r;
      float line = exp(-max(hh - 0.10, 0.0) * mix(5.0, 20.0, clamp(elN.y, 0.0, 1.0)) / (0.35 + hn)) * step(-1.5, hh); // narrow on beaches, tall on walls
      outgoingLight = mix(outgoingLight, outgoingLight * 0.25, clamp(line * 1.4, 0.0, 0.85) * min(near, 1.0));
      outgoingLight += elHeat(0.22 + 0.42 * line * (0.5 + hn)) * line * line * min(near, 1.0) * 0.9;
    }
    float rimF = pow(max(1.0 - max(dot(elN, elVd), 0.0), 0.0), 3.5) * (0.35 + 0.65 * smoothstep(-0.4, 0.7, elN.y));
    #ifdef EL_ROCK
    rimF *= 0.3;
    #endif
    outgoingLight += elRim * rimF * (0.25 + diffuseColor.rgb);
    outgoingLight += elGlow;
    outgoingLight = mix(outgoingLight, elH.rgb * 1.7, clamp(elH.a, 0.0, 1.0) * (0.72 + 0.28 * rimF));
    #ifdef EL_DIS
    outgoingLight += elHeat(0.35 + 0.5 * elBurn) * elBurn;
    #endif
    outgoingLight = elFog(outgoingLight, elTo);
  }
  #include <opaque_fragment>`;

export function patchMaterial<T extends THREE.Material>(mat: T, o: PatchOptions = {}): T {
  if (patched.has(mat)) return mat;
  patched.add(mat);
  const snow = o.snow !== false, rock = !!o.rock;
  const hit: HitUniforms = { elHit: { value: new THREE.Vector4(1, 1, 1, 0) }, elHitB: { value: new THREE.Vector2() } };
  hits.set(mat, hit);
  const before = mat.onBeforeCompile, key = before === THREE.Material.prototype.onBeforeCompile ? '' : mat.customProgramCacheKey();
  const rockU = rock ? {
    elCrust: env.crust, elCrustN: env.crustN, elRockScale: { value: o.rockScale ?? 1 },
    elRockA: { value: mat.userData.rockA }, elRockB: { value: mat.userData.rockB }, elRockP: { value: mat.userData.rockP },
  } : {};
  mat.onBeforeCompile = (s, r) => {
    before.call(mat, s, r);
    if (!s.fragmentShader.includes('#include <opaque_fragment>') || !s.fragmentShader.includes('vec3 outgoingLight')) return;
    const lit = s.fragmentShader.includes('#include <normal_fragment_maps>');
    Object.assign(s.uniforms, envRefs(), {
      elLavaLevel: lavaUniforms.level, elLavaColor: lavaUniforms.color, elLavaStrength: lavaUniforms.strength, elLavaArea: lavaUniforms.area, elLavaReach: lavaUniforms.reach,
      elRim: env.rim, elSnow: env.snow,
    }, hit, rockU);
    s.vertexShader = s.vertexShader.replace('void main() {', VERT_PARS).replace('#include <project_vertex>', VERT_MAIN);
    let f = s.fragmentShader.replace('void main() {', FRAG_PARS).replace('#include <fog_fragment>', '');
    if (rock) {
      s.vertexShader = s.vertexShader.replace('varying vec3 vElW;', 'varying vec3 vElW; varying vec3 vElNw;')
        .replace('#include <project_vertex>', 'vElNw = inverseTransformDirection(normalize(transformedNormal), viewMatrix);\n#include <project_vertex>');
      f = f.replace('varying vec3 vElW;', '#define EL_ROCK\nvarying vec3 vElW; varying vec3 vElNw;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + (elR.a - 0.5) * 0.5 - (1.0 - elCav) * 0.1, 0.3, 1.0);');
    }
    f = f.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${FRAG_COLOR}${FRAG_ROCK_COLOR}`);
    if (lit) {
      const rough = f.includes('#include <roughnessmap_fragment>') ? '' : 'float roughnessFactor = 0.8;\n';
      f = f.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${rough}${FRAG_NORMAL}`);
      f = f.replace('#include <opaque_fragment>', FRAG_LIGHT);
    } else {
      f = f.replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, elH.rgb * 1.7, elH.a); outgoingLight = elFog(outgoingLight + elHeat(0.35 + 0.5 * elBurn) * elBurn, vElW - cameraPosition);\n#include <opaque_fragment>');
    }
    // three defines USE_INSTANCING and USE_SKINNING for the vertex shader only
    const sp = s as unknown as { instancing?: boolean; skinning?: boolean };
    s.fragmentShader = `${sp.instancing ? '#define EL_INST\n' : ''}${sp.skinning || melts.has(mat) ? '#define EL_DIS\n' : ''}${snow && !sp.skinning ? '#define EL_SNOW\n' : ''}${f}`;
  };
  mat.customProgramCacheKey = () => `el3d|${snow ? 1 : 0}${rock ? 1 : 0}${melts.has(mat) ? 'd' : ''}|${key}`;
  // Several objects can share this material and still flash one by one: three only re-sends uniforms when the
  // program changes, so dropping the bound program just before a changed object is drawn is enough.
  mat.onBeforeRender = (r, _scene, _cam, _geo, object) => {
    const ud = object.userData as { hit?: HitState; flash?: number; dissolve?: number; flashColor?: THREE.Color };
    const fl = ud.hit ? ud.hit.flash : ud.flash ?? 0, di = ud.hit ? ud.hit.dissolve : ud.dissolve ?? 0;
    const v = hit.elHit.value, b = hit.elHitB.value;
    if (fl === 0 && di === 0 && v.w === 0 && b.x === 0) return;
    const c = ud.hit?.color ?? ud.flashColor ?? WHITE;
    v.set(c.r, c.g, c.b, fl); b.x = di;
    if (di > 0 && !(object as THREE.SkinnedMesh).isSkinnedMesh) canDissolve(mat);
    (r.state as unknown as { useProgram(p: null): void }).useProgram(null);
  };
  mat.needsUpdate = true;
  return mat;
}

export interface RockOptions {
  /** Dark and light tone. Default: basalt. */
  dark?: THREE.ColorRepresentation; light?: THREE.ColorRepresentation;
  /** Bigger = finer. Default 1. */
  scale?: number;
  /** How strongly cracks glow near the lava, 0..2. Default 1. */
  cracks?: number;
  /** Height over the lava at which the glow is gone (soft). Default 1.6. */
  crackHeight?: number;
  /** Strength of the relief. Default 1. */
  relief?: number;
  flatShading?: boolean; vertexColors?: boolean; snow?: boolean; side?: THREE.Side;
}
/** Volcanic rock for terrain and cliffs. Needs no UVs: it is painted from three sides in world space. Vertex colours multiply it. */
export function rockMaterial(o: RockOptions = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.86, metalness: 0, flatShading: !!o.flatShading, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide });
  m.name = 'rock';
  m.userData.rockA = new THREE.Color(o.dark ?? '#262224'); m.userData.rockB = new THREE.Color(o.light ?? '#7d716a');
  m.userData.rockP = new THREE.Vector4(o.crackHeight ?? 1.6, o.cracks ?? 1, o.relief ?? 1, 0);
  return patchMaterial(m, { rock: true, rockScale: o.scale, snow: o.snow });
}
