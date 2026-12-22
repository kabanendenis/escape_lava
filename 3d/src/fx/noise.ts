// Tileable noise, baked once on the GPU in a few milliseconds.
import * as THREE from 'three';

/** Runs a fragment shader into a target. Used for all one-time bakes. `tiles` splits heavy work so a slow GPU never trips its watchdog. */
export function runBake(r: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, frag: string, uniforms: Record<string, { value: unknown }> = {}, tiles = 1, layers = 0): void {
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: { ...uniforms, uLayer: { value: 0 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; precision highp sampler3D; in vec2 vUv; uniform float uLayer; layout(location=0) out vec4 o;\n${frag}`,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.Camera();
  const keep = r.getRenderTarget(), auto = r.autoClear, sh = r.shadowMap.enabled;
  r.autoClear = false; r.shadowMap.enabled = false;
  for (let l = 0; l < Math.max(1, layers); l++) {
    mat.uniforms.uLayer.value = l; mat.uniformsNeedUpdate = true;
    for (let i = 0; i < tiles; i++) {
      const y0 = Math.floor((target.height * i) / tiles), y1 = Math.floor((target.height * (i + 1)) / tiles);
      if (tiles > 1) { target.scissorTest = true; target.scissor.set(0, y0, target.width, y1 - y0); }
      target.texture.mipmapsAutoUpdate = i === tiles - 1;
      r.setRenderTarget(target, layers ? l : 0);
      r.render(scene, cam);
      if (tiles > 1) r.getContext().flush();
    }
  }
  target.scissorTest = false; target.scissor.set(0, 0, target.width, target.height);
  r.setRenderTarget(keep); r.autoClear = auto; r.shadowMap.enabled = sh;
  mat.dispose(); geo.dispose();
}

export const GLSL_TILE = /* glsl */`
vec2 hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float hash1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float gnoise(vec2 x, float per, float seed) {
  vec2 i = floor(x), f = x - i; vec2 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(normalize(hash2(mod(i + o, per) + seed) * 2.0 - 1.0 + 1e-4), f - o)
  return mix(mix(G(vec2(0, 0)), G(vec2(1, 0)), w.x), mix(G(vec2(0, 1)), G(vec2(1, 1)), w.x), w.y);
}
float fbm(vec2 uv, float per, int oct, float seed) {
  float a = 0.5, s = 0.0; for (int i = 0; i < oct; i++) { s += a * gnoise(uv * per, per, seed + float(i) * 17.0); per *= 2.0; a *= 0.5; } return s;
}
float worley(vec2 x, float per, float seed) {
  vec2 i = floor(x), f = x - i; float d = 9.0;
  for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) { vec2 g = vec2(b, a); vec2 r = g + hash2(mod(i + g, per) + seed) - f; d = min(d, dot(r, r)); }
  return sqrt(d);
}
// xyz: distance to the nearest border, cell id, distance to the cell centre
vec3 plates(vec2 x, float per, float seed, float jitter) {
  vec2 n = floor(x), f = x - n, mg = vec2(0.0), mr = vec2(0.0); float md = 9.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j); vec2 r = g + 0.5 + (hash2(mod(n + g, per) + seed) - 0.5) * jitter - f; float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; } }
  float b = 9.0;
  for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) { vec2 g = mg + vec2(i, j); vec2 r = g + 0.5 + (hash2(mod(n + g, per) + seed) - 0.5) * jitter - f; if (dot(mr - r, mr - r) > 1e-5) b = min(b, dot(0.5 * (mr + r), normalize(r - mr))); }
  return vec3(b, hash1(mod(n + mg, per) + seed + 3.0), sqrt(md));
}
`;

const NOISE = /* glsl */`${GLSL_TILE}
void main() {
  float a = fbm(vUv, 4.0, 6, 1.0), b = fbm(vUv, 4.0, 6, 91.0);
  float w = 0.0, amp = 0.55, per = 5.0; for (int i = 0; i < 4; i++) { w += amp * (1.0 - worley(vUv * per, per, 40.0 + float(i))); per *= 2.0; amp *= 0.5; }
  float r = 0.0; amp = 0.55; per = 5.0; for (int i = 0; i < 5; i++) { r += amp * (1.0 - abs(gnoise(vUv * per, per, 60.0 + float(i) * 7.0)) * 2.6); per *= 2.0; amp *= 0.5; }
  o = vec4(0.5 + a * 1.15, 0.5 + b * 1.15, clamp(w * 1.25 - 0.18, 0.0, 1.0), clamp(r * 0.95, 0.0, 1.0));
}`;
// r: distance to a border of the big plates · g: border of the small cracks · b: plate id · a: ropy surface height
const CRUST = /* glsl */`${GLSL_TILE}
void main() {
  vec2 w = vec2(fbm(vUv, 6.0, 5, 5.0), fbm(vUv, 6.0, 5, 25.0));
  vec2 j = vec2(fbm(vUv, 28.0, 3, 8.0), fbm(vUv, 28.0, 3, 33.0));
  vec3 p = plates(vUv * 6.0 + w * 0.95 + j * 0.16, 6.0, 11.0, 0.92);
  vec3 q = plates(vUv * 19.0 + w * 2.0 + j * 0.7, 19.0, 71.0, 1.0);
  // pahoehoe ropes: bent parallel wrinkles, different on every plate
  float an = p.y * 6.2831; vec2 d = vec2(cos(an), sin(an));
  float rope = fbm(vUv + w * 0.05, 10.0, 3, 50.0);
  float wr = abs(fract(dot(vUv, floor(d * 5.0 + 0.5)) * 9.0 + rope * 3.2) * 2.0 - 1.0);
  float ropes = sqrt(max(1.0 - wr * wr, 0.0));
  float rough = fbm(vUv, 24.0, 5, 77.0) * 0.9 + 0.5;
  float hgt = mix(rough, ropes, 0.30 * smoothstep(0.62, 0.8, p.y));
  o = vec4(clamp(p.x * 1.7, 0.0, 1.0), clamp(q.x * 1.9, 0.0, 1.0), p.y, clamp(hgt, 0.0, 1.0));
}`;
// Slopes, so a lit surface needs one fetch instead of three. rg: plates and cracks · ba: fine surface
const CRUSTN = /* glsl */`
uniform sampler2D src; uniform float px;
float big(vec2 u) { vec4 c = textureLod(src, u, 0.0); return smoothstep(0.03, 0.34, c.r) * (0.75 + 0.5 * c.b) + 0.22 * smoothstep(0.0, 0.2, c.g); }
float fine(vec2 u) { vec4 c = textureLod(src, u, 0.0); return c.a; }
void main() {
  vec2 e = vec2(px * 1.5, 0.0);
  vec2 a = vec2(big(vUv + e.xy) - big(vUv - e.xy), big(vUv + e.yx) - big(vUv - e.yx));
  vec2 b = vec2(fine(vUv + e.xy) - fine(vUv - e.xy), fine(vUv + e.yx) - fine(vUv - e.yx));
  o = vec4(a * 1.6, b * 1.1) + 0.5;
}`;

export interface Baked { noise: THREE.Texture; crust: THREE.Texture; crustN: THREE.Texture }
export function tileTarget(size: number, aniso = 4): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(size, size, {
    depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, colorSpace: THREE.NoColorSpace,
  });
}
export function bakeNoise(r: THREE.WebGLRenderer): Baked {
  const n = tileTarget(512, 1), c = tileTarget(1024, 4), g = tileTarget(1024, 4);
  runBake(r, n, NOISE); runBake(r, c, CRUST); runBake(r, g, CRUSTN, { src: { value: c.texture }, px: { value: 1 / 1024 } });
  return { noise: n.texture, crust: c.texture, crustN: g.texture };
}
