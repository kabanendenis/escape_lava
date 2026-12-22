// Stand-in effects for the sandbox only: fireballs, smoke, steam, embers, sky. The game uses src/fx.
import * as THREE from 'three';

const MAX = 700;
const VERT = /* glsl */`
#include <common>
attribute vec4 iPos; attribute vec4 iA; // kind, age 0..1, seed, spin
varying vec2 vU; flat varying vec4 vA; varying float vFade; uniform float uTime;
void main() { vU = uv * 2.0 - 1.0; vA = iA; vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0); float a = iA.w + iA.z * 6.28; mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a)); mv.xy += m * vU * iPos.w; vFade = smoothstep(0.3, 2.5, -mv.z); gl_Position = projectionMatrix * mv; }`;
const FRAG = /* glsl */`
uniform sampler2D tNoise; uniform vec3 uSmoke; uniform vec3 uSunV; varying vec2 vU; flat varying vec4 vA; varying float vFade;
void main() {
  float r = length(vU); if (r > 1.0) discard; float age = vA.y;
  if (vA.x > 2.5) { float g = pow(1.0 - r, 2.0); gl_FragColor = vec4(vec3(6.0, 1.9, 0.35) * g * (1.0 - age * age) * vFade, 0.0); }
  else {
    float n = texture(tNoise, vU * 0.13 + vA.z * 7.0 + age * 0.05).r, n2 = texture(tNoise, vU * 0.31 + vA.z * 3.0 - age * 0.12).b, d = 1.0 - r + (n - 0.55) * 1.0 + (n2 - 0.5) * 0.35;
    float a = smoothstep(0.08, 0.5, d) * smoothstep(1.0, 0.55, r + (n2 - 0.5) * 0.5); vec3 N = normalize(vec3(vU + (n - 0.5), sqrt(max(0.05, 1.0 - r * r)))); float l = 0.42 + 0.58 * max(0.0, dot(N, uSunV));
    if (vA.x < 0.5) { float heat = clamp(1.05 - age * 1.9 + (n - 0.5) * 1.7 + (n2 - 0.5) * 0.6 - r * 0.4, 0.0, 1.0); vec3 fire = mix(vec3(0.7, 0.05, 0.01), vec3(4.2, 1.15, 0.14), smoothstep(0.1, 0.7, heat)); fire = mix(fire, vec3(8.0, 4.4, 1.3), smoothstep(0.72, 1.0, heat)); vec3 c = mix(uSmoke * 0.22 * l, fire, smoothstep(0.02, 0.35, heat)); a *= 1.0 - smoothstep(0.55, 1.0, age); gl_FragColor = vec4(c * a * vFade, a * vFade); }
    else { vec3 c = (vA.x < 1.5 ? uSmoke * 0.17 : uSmoke * 1.05) * l; a *= (1.0 - age) * smoothstep(0.0, 0.1, age) * (vA.x < 1.5 ? 0.62 : 0.4); gl_FragColor = vec4(c * a * vFade, a * vFade); }
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export const enum Puff { Fire, Smoke, Steam, Ember }
export class LabFx {
  mesh: THREE.Mesh; private geo = new THREE.InstancedBufferGeometry(); private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private p: { k: Puff; x: number; y: number; z: number; vx: number; vy: number; vz: number; s: number; g: number; t: number; l: number; seed: number; sp: number }[] = []; private mat: THREE.ShaderMaterial;
  private warm = 3;
  constructor(noise: THREE.Texture, private sun: THREE.Vector3) {
    const q = new THREE.PlaneGeometry(2, 2); this.geo.index = q.index; this.geo.setAttribute('position', q.getAttribute('position')); this.geo.setAttribute('uv', q.getAttribute('uv')); this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.geo.setAttribute('iPos', this.a); this.geo.setAttribute('iA', this.b);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { tNoise: { value: noise }, uSmoke: { value: new THREE.Color(0.75, 0.78, 0.82) }, uSunV: { value: new THREE.Vector3() }, uTime: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 9;
  }
  puff(k: Puff, x: number, y: number, z: number, s: number, l: number, v = 1, grow = 1): void { if (this.p.length >= MAX) return; const r = (): number => Math.random() - 0.5; this.p.push({ k, x: x + r() * s, y: y + r() * s, z: z + r() * s, vx: r() * v * 2, vy: r() * v + (k === Puff.Ember ? 2 : 1), vz: r() * v * 2, s: s * (0.7 + Math.random() * 0.6), g: grow, t: 0, l: l * (0.7 + Math.random() * 0.6), seed: Math.random(), sp: r() * 1.5 }); }
  explosion(x: number, y: number, z: number, r: number): void {
    for (let i = 0; i < 16; i++) this.puff(Puff.Fire, x, y, z, r * 0.42, 0.75, r * 2.2, 1.6); for (let i = 0; i < 9; i++) this.puff(Puff.Smoke, x, y + r * 0.4, z, r * 0.55, 2.6, r * 0.8, 1.4); for (let i = 0; i < 46; i++) { this.puff(Puff.Ember, x, y, z, 0.13, 1.5, r * 5, 0); const e = this.p[this.p.length - 1]; if (e) e.vy = 4 + Math.random() * 12; }
  }
  update(dt: number, cam: THREE.Camera): void {
    let n = 0; const A = this.a.array as Float32Array, B = this.b.array as Float32Array;
    for (let i = this.p.length - 1; i >= 0; i--) { const p = this.p[i]; p.t += dt; if (p.t >= p.l) { this.p[i] = this.p[this.p.length - 1]; this.p.pop(); continue; } const d = Math.exp(-dt * (p.k === Puff.Ember ? 0.7 : 2.6)); p.vx *= d; p.vz *= d; p.vy = p.k === Puff.Ember ? p.vy - 5 * dt : p.vy * d + 1.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    const c = cam.position; this.p.sort((a, b) => (b.x - c.x) ** 2 + (b.y - c.y) ** 2 + (b.z - c.z) ** 2 - (a.x - c.x) ** 2 - (a.y - c.y) ** 2 - (a.z - c.z) ** 2);
    for (const p of this.p) { const q = p.t / p.l; A.set([p.x, p.y, p.z, p.s * (1 + p.g * Math.sqrt(q))], n * 4); B.set([p.k, q, p.seed, p.t * p.sp], n * 4); n++; }
    this.geo.instanceCount = n; this.mesh.visible = n > 0 || this.warm-- > 0; this.a.needsUpdate = this.b.needsUpdate = true; (this.mat.uniforms.uSunV.value as THREE.Vector3).copy(this.sun).transformDirection(cam.matrixWorldInverse);
  }
}
export function makeSky(noise: THREE.Texture, sun: THREE.Vector3, zenith: THREE.Color, horizon: THREE.Color, sunCol: THREE.Color, time: THREE.IUniform<number>): THREE.Mesh {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { tNoise: { value: noise }, uSun: { value: sun }, uZ: { value: zenith }, uH: { value: horizon }, uC: { value: sunCol }, uTime: time },
    vertexShader: `varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`uniform sampler2D tNoise; uniform vec3 uSun; uniform vec3 uZ; uniform vec3 uH; uniform vec3 uC; uniform float uTime; varying vec3 vD;
void main() { vec3 d = normalize(vD); float y = max(d.y, 0.0), s = max(dot(d, uSun), 0.0); vec3 c = mix(uH, uZ, 1.0 - exp(-y * 3.4)); c += uC * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.4) + uC * 14.0 * smoothstep(0.9994, 0.9998, s);
  if (d.y > 0.015) { vec2 p = d.xz / (d.y + 0.12) * 0.075 + uTime * 0.0006; float n = texture(tNoise, p).r * 0.62 + texture(tNoise, p * 2.7 + 0.3).r * 0.28 + texture(tNoise, p * 7.0).b * 0.13, a = smoothstep(0.5, 0.78, n) * smoothstep(0.015, 0.16, d.y); float th = texture(tNoise, p + uSun.xz * 0.012).r; vec3 cl = mix(uC * 0.55 + uH * 0.35, uZ * 0.75 + 0.12, clamp((th - 0.42) * 2.4, 0.0, 1.0)); c = mix(c, cl, a * 0.85); }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const k = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m); k.frustumCulled = false; k.renderOrder = 10; k.name = 'lab-sky'; return k;
}
