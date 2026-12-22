// State shared by every effect: one clock, one set of uniforms, baked noise, a copy of the scene depth.
// One scene is alive at a time (the app destroys a mode before it starts the next one), so module singletons are safe.
import * as THREE from 'three';
import { bakeNoise } from './noise';

export interface U<T> { value: T }
const u = <T>(value: T): U<T> => ({ value });

/** The light that rises from the lava. Read by every patched material. `new Fx` resets it, the first lava of a scene drives it. */
export const lavaUniforms = {
  /** World height of the lava surface. */
  level: u(-1000),
  /** Linear colour of the light. */
  color: u(new THREE.Color(1.0, 0.3, 0.055)),
  /** 0 = no lava light at all. About 1 = strong. */
  strength: u(0),
  /** Where the lava is: centre x, z and half sizes x, z. The light fades out within `reach` outside. */
  area: u(new THREE.Vector4(0, 0, 1e5, 1e5)),
  /** Units over which the light fades with height, and outside `area`. */
  reach: u(9),
};

export const env = {
  time: u(0),
  noise: u<THREE.Texture | null>(null),
  crust: u<THREE.Texture | null>(null),
  crustN: u<THREE.Texture | null>(null),
  sunDir: u(new THREE.Vector3(0.4, 0.8, 0.3)),
  sunColor: u(new THREE.Color(1, 1, 1)),
  skyColor: u(new THREE.Color(0.4, 0.6, 1)),
  /** Rim light: colour already multiplied by strength. */
  rim: u(new THREE.Color(0.2, 0.3, 0.4)),
  fogColor: u(new THREE.Color(0.6, 0.7, 0.8)),
  fogSun: u(new THREE.Color(1, 0.8, 0.6)),
  /** density, height falloff base, max opacity, sun lobe power */
  fogP: u(new THREE.Vector4(0.004, 0, 1, 6)),
  /** amount, normal threshold, sparkle, noise scale */
  snow: u(new THREE.Vector4(0, 0.55, 1, 0.35)),
};

export const depth = {
  tex: u<THREE.Texture | null>(null),
  on: u(0),
  /** 1/width, 1/height, near, far */
  p: u(new THREE.Vector4(1, 1, 0.1, 1000)),
};

/** What post.ts needs to know about the current scene. Written by sky.ts. */
export const grade = {
  exposure: 1,
  contrast: 1.04,
  saturation: 1.06,
  vignette: 0.28,
  shadows: new THREE.Color(1, 1, 1),
  highlights: new THREE.Color(1, 1, 1),
  bloom: 0.75,
};

const V = 'uniform ';
export const GLSL_ENV = /* glsl */`
${V}float elTime; ${V}sampler2D elNoise; ${V}vec3 elSunDir; ${V}vec3 elSunColor; ${V}vec3 elSkyColor;
${V}vec3 elFogColor; ${V}vec3 elFogSun; ${V}vec4 elFogP;
// Soft, large-scale noise with one fetch: a small mip level with rounded steps between its texels.
vec4 elSoft(vec2 uv) { vec2 q = uv * 64.0 - 0.5, i = floor(q), f = q - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return textureLod(elNoise, (i + f + 0.5) / 64.0, 3.0); }
float elSq(float x) { return x * x; } // pow() of a negative number is NaN on some GPUs
vec3 elFogAt(vec3 dir) {
  float s = max(dot(normalize(vec3(dir.x, dir.y * 0.35, dir.z)), normalize(vec3(elSunDir.x, elSunDir.y * 0.35, elSunDir.z))), 0.0);
  return mix(elFogColor, elFogSun, pow(s, elFogP.w) * 0.85);
}
vec3 elFog(vec3 col, vec3 toPoint) {
  float d = length(toPoint);
  float f = 1.0 - exp(-elFogP.x * elFogP.x * d * d);
  return mix(col, elFogAt(toPoint / max(d, 1e-4)), f * elFogP.z);
}
// Black-body ramp for molten rock. t: 0 cold, .3 dull red, .55 orange, .8 yellow, 1 white-hot. Linear HDR.
vec3 elHeat(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = vec3(5.6 * t * t * t, 0.0, 0.0);
  c.r += 0.26 * smoothstep(0.06, 0.45, t);
  c.g = 1.85 * pow(max(t - 0.24, 0.0) * 1.316, 2.9);
  c.b = 0.55 * pow(max(t - 0.66, 0.0) * 2.94, 3.0);
  return c;
}
`;
export const GLSL_DEPTH = /* glsl */`
${V}highp sampler2D elDepthTex; ${V}float elDepthOn; ${V}vec4 elDepthP;
// Distance along the view axis to the solid scene behind this pixel.
float elSceneZ() {
  float d = texture2D(elDepthTex, gl_FragCoord.xy * elDepthP.xy).r;
  return elDepthP.z * elDepthP.w / (elDepthP.w - d * (elDepthP.w - elDepthP.z));
}
`;
export const envRefs = (): Record<string, U<unknown>> => ({
  elTime: env.time, elNoise: env.noise, elSunDir: env.sunDir, elSunColor: env.sunColor, elSkyColor: env.skyColor,
  elFogColor: env.fogColor, elFogSun: env.fogSun, elFogP: env.fogP,
});
export const depthRefs = (): Record<string, U<unknown>> => ({ elDepthTex: depth.tex, elDepthOn: depth.on, elDepthP: depth.p });

// ---------------------------------------------------------------- tone mapping, the same on every tier
export const GLSL_TONEMAP = /* glsl */`
vec3 elCurve(vec3 x) { return clamp((x * (2.35 * x + 0.05)) / (x * (2.25 * x + 0.62) + 0.13), 0.0, 1.0); }
// Filmic, but the hue is mostly kept: orange stays orange and only the very hottest parts run to yellow-white.
vec3 elTonemap(vec3 c) {
  c = max(c, 0.0);
  float peak = max(max(c.r, c.g), max(c.b, 1e-5));
  float m = elCurve(vec3(peak)).r;
  vec3 hue = c * (m / peak);
  vec3 film = elCurve(c);
  vec3 o = mix(hue, film, 0.42);
  return mix(o, vec3(m), 0.55 * smoothstep(5.0, 22.0, peak));
}
`;
let chunksDone = false;
function patchChunks(): void {
  if (chunksDone) return;
  chunksDone = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  // renderer.toneMapping = CustomToneMapping gives `low` the same picture as the composer.
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    `${GLSL_TONEMAP}\nvec3 CustomToneMapping( vec3 color ) { color = elTonemap( color * toneMappingExposure ); float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) ); return clamp( mix( vec3( l ), color, 1.08 ), 0.0, 1.0 ); }`,
  );
  // Shadows fade out at the border of the shadow map instead of ending in a line.
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace(
    'return mix( 1.0, shadow, shadowIntensity );',
    'vec2 elE = abs( shadowCoord.xy * 2.0 - 1.0 ); shadow = mix( shadow, 1.0, smoothstep( 0.82, 1.0, max( elE.x, elE.y ) ) );\n\t\t\treturn mix( 1.0, shadow, shadowIntensity );',
  );
}
patchChunks();

// ---------------------------------------------------------------- renderer
let renderer: THREE.WebGLRenderer | null = null;
const waiting: ((r: THREE.WebGLRenderer) => void)[] = [];
/** `new Post(renderer)` calls this. Everything that has to be baked on the GPU waits for it. */
export function setRenderer(r: THREE.WebGLRenderer): void {
  if (renderer === r) return;
  renderer = r;
  const n = bakeNoise(r);
  env.noise.value = n.noise; env.crust.value = n.crust; env.crustN.value = n.crustN;
  for (const f of waiting.splice(0)) f(r);
}
export const getRenderer = (): THREE.WebGLRenderer | null => renderer;
export function withRenderer(f: (r: THREE.WebGLRenderer) => void): void { if (renderer) f(renderer); else waiting.push(f); }

// ---------------------------------------------------------------- scene depth
// Solid things are drawn first. The first of our see-through layers then copies the depth buffer once per view,
// so lava can glow where it touches rock and smoke can fade into the ground.
let depthRT: THREE.WebGLRenderTarget | null = null;
let armed = false;
export function setupDepth(w: number, h: number): void {
  if (depthRT && (depthRT.width !== w || depthRT.height !== h)) { depthRT.depthTexture?.dispose(); depthRT.dispose(); depthRT = null; }
  if (!depthRT) {
    const t = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    depthRT = new THREE.WebGLRenderTarget(w, h, { depthTexture: t, format: THREE.RedFormat, type: THREE.UnsignedByteType });
  }
  depth.tex.value = depthRT.depthTexture;
}
export function dropDepth(): void {
  depth.on.value = 0; depth.tex.value = null; armed = false;
  depthRT?.depthTexture?.dispose(); depthRT?.dispose(); depthRT = null;
}
/** Post calls it before each view. */
export function armDepth(camera: THREE.PerspectiveCamera): void {
  if (!depthRT) return;
  armed = true; depth.on.value = 0;
  depth.p.value.set(1 / depthRT.width, 1 / depthRT.height, camera.near, camera.far);
}
/** Called from onBeforeRender of lava, sky and particles: whoever is first does the copy. */
export function grabDepth(r: THREE.WebGLRenderer): void {
  if (!armed || !depthRT) return;
  const rt = r.getRenderTarget();
  if (!rt || rt.width !== depthRT.width || rt.height !== depthRT.height) return;
  armed = false;
  r.initRenderTarget(depthRT);
  const gl = r.getContext() as WebGL2RenderingContext;
  // three keeps framebuffers in its private property store; the composer library reads it the same way.
  const props = (r as unknown as { properties: { get(o: unknown): Record<string, WebGLFramebuffer | undefined> } }).properties;
  const src = props.get(rt), from = (rt.samples > 0 ? src.__webglMultisampledFramebuffer : src.__webglFramebuffer) ?? null;
  const to = props.get(depthRT).__webglFramebuffer ?? null;
  const st = r.state as unknown as { bindFramebuffer(t: number, f: WebGLFramebuffer | null): void };
  st.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
  st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
  gl.blitFramebuffer(0, 0, rt.width, rt.height, 0, 0, rt.width, rt.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  st.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  st.bindFramebuffer(gl.DRAW_FRAMEBUFFER, from);
  st.bindFramebuffer(gl.FRAMEBUFFER, from);
  depth.on.value = 1;
}

export function resetShared(): void {
  lavaUniforms.level.value = -1000; lavaUniforms.strength.value = 0; lavaUniforms.reach.value = 9;
  lavaUniforms.area.value.set(0, 0, 1e5, 1e5); lavaUniforms.color.value.setRGB(1.0, 0.3, 0.055);
  env.snow.value.x = 0; env.time.value = 0;
}
