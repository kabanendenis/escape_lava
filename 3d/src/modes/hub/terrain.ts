// The island itself: one height function, a mesh painted by it, and the sea around it.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, hashString, lerp, smooth } from '../../core/math';
import { GLSL_ENV, env, envRefs } from '../../fx/shared';
import { BED, PADS, PATHS, RIVER, SEA, VOLCANO, type Pad } from './layout';

// ---- Noise ----
const hash = (x: number, y: number): number => { let h = (x * 374761393 + y * 668265263 + hashString('island')) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function noise(x: number, y: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi);
  return lerp(lerp(hash(xi, yi), hash(xi + 1, yi), u), lerp(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v) * 2 - 1;
}
const fbm = (x: number, y: number): number => noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3 + 3) * 0.17;

interface Pt { x: number; z: number }
/** Distance to a polyline, and how far along it (0..1) the nearest point is. */
export function toLine(x: number, z: number, line: Pt[], out: { d: number; t: number } = { d: 0, t: 0 }): { d: number; t: number } {
  out.d = Infinity; const n = line.length - 1;
  for (let i = 0; i < n; i++) {
    const a = line[i], b = line[i + 1], dx = b.x - a.x, dz = b.z - a.z, k = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz));
    const d = Math.hypot(x - a.x - dx * k, z - a.z - dz * k); if (d < out.d) { out.d = d; out.t = (i + k) / n; }
  }
  return out;
}
const _l = { d: 0, t: 0 };

/** How much land there is here: 1 deep inland, 0 at the shore, negative at sea. */
export function land(x: number, z: number): number {
  const wob = fbm(x * 0.035, z * 0.035) * 9 + noise(x * 0.11, z * 0.11) * 2;
  const south = (57 + wob - Math.hypot(x, (z - 3) * 1.12)) / 14;
  const north = (59 + wob - Math.hypot(x - VOLCANO.x, z - VOLCANO.z)) / 12;
  const a = Math.max(south, north), b = Math.min(south, north);
  return Math.min(1.4, a + Math.max(0, 1 - (a - b)) * 0.25);
}
function raw(x: number, z: number): number {
  const l = land(x, z);
  if (l < 0) return Math.max(-4.5, l * 3.2);
  let h = 0.15 + Math.min(1, l) * 2.2 + smooth(clamp(l - 0.35)) * (1.2 + fbm(x * 0.045 + 3, z * 0.045) * 2.2 + noise(x * 0.16, z * 0.16) * 0.35);
  const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (d < VOLCANO.r) {
    const a = Math.atan2(z - VOLCANO.z, x - VOLCANO.x), k = 1 - d / VOLCANO.r, c = Math.cos(a), sn = Math.sin(a);
    const ridge = (Math.abs(noise(c * 3.1 + 5, sn * 3.1)) * 0.6 + Math.abs(noise(c * 8, sn * 8 + 9)) * 0.4) * 10 * k * (1 - k) * 3;
    const cone = VOLCANO.h * 1.3 * Math.pow(k, 1.55) - ridge + fbm(x * 0.12, z * 0.12) * 2.6 * k;
    const lip = VOLCANO.h - 5 + noise(c * 2.6 + 2, sn * 2.6) * 3.4; // the broken edge of the crater
    h += cone; const inner = smooth(clamp((VOLCANO.crater + 3.6 - d) / 3.4)); // 1 inside the shaft
    h = lerp(Math.min(h, lip), VOLCANO.floor - 2.5, inner);
  }
  return h;
}
const padBlend = (p: Pad, x: number, z: number): number => 1 - smooth(clamp((Math.hypot(x - p.x, z - p.z) - p.r) / p.soft));
/** Height of each path, sampled once so that the way up is even. */
const profiles = PATHS.map((line) => {
  const N = 40, at = (t: number): Pt => { const f = t * (line.length - 1), i = Math.min(line.length - 2, Math.floor(f)), k = f - i; return { x: lerp(line[i].x, line[i + 1].x, k), z: lerp(line[i].z, line[i + 1].z, k) }; };
  let h = Array.from({ length: N + 1 }, (_, i) => { const p = at(i / N); return padded(p.x, p.z, raw(p.x, p.z)); });
  for (let r = 0; r < 14; r++) h = h.map((v, i) => (i === 0 || i === N ? v : (h[i - 1] + v * 2 + h[i + 1]) / 4));
  return h;
});
function padded(x: number, z: number, h: number): number { for (const p of PADS) h = lerp(h, p.h, padBlend(p, x, z)); return h; }

export function heightAt(x: number, z: number): number {
  let h = raw(x, z);
  if (h < SEA - 0.2) return h;
  for (let i = 0; i < PATHS.length; i++) {
    const l = toLine(x, z, PATHS[i], _l); if (l.d > 7) continue;
    const prof = profiles[i], f = l.t * (prof.length - 1), a = Math.floor(f), target = lerp(prof[a], prof[Math.min(prof.length - 1, a + 1)], f - a);
    h = lerp(h, target, 1 - smooth(clamp((l.d - 1.9) / 4.6)));
  }
  h = padded(x, z, h);
  const r = toLine(x, z, RIVER, _l); if (r.d < 8.5) h -= (1 - smooth(clamp((r.d - 2.4) / 4.6))) * 3 * clamp(1 - padBlendNear(x, z));
  return h;
}
const padBlendNear = (x: number, z: number): number => { let m = 0; for (const p of PADS) m = Math.max(m, padBlend(p, x, z)); return m; };

/** 0..1 snow on the ground: the ski side of the volcano, its top, and a round of it under the New Year tree. */
export function snowAt(x: number, z: number, h: number): number {
  const ski = smooth(clamp((38 - Math.hypot(x - 40, z - 42) + fbm(x * 0.08, z * 0.08) * 8) / 10));
  const tree = smooth(clamp((9.5 - Math.hypot(x, z - 8) + noise(x * 0.4, z * 0.4) * 1.6) / 2.4));
  const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z), east = clamp((x - VOLCANO.x + 6) / 16);
  return Math.max(ski, tree, d > VOLCANO.crater + 3 ? smooth(clamp((h - 21 + fbm(x * 0.1, z * 0.1) * 6) / 6)) * east : 0);
}
export const pathAt = (x: number, z: number): number => { let m = 0; for (const p of PATHS) m = Math.max(m, 1 - smooth(clamp((toLine(x, z, p, _l).d + noise(x * 0.5, z * 0.5) * 0.5 - 1.5) / 1.1))); return m; };

export const SIZE = 210, CELLS = 176, CENTER_Z = 22;
const C = (h: string): THREE.Color => new THREE.Color(h);
const SAND = C('#e9cf98'), WET = C('#b99a68'), GRASS = C('#6fae3a'), GRASS2 = C('#4c8a30'), DRY = C('#a9b24a'), EARTH = C('#a8794c'), ROCK = C('#6e6560'), DARK = C('#3a3233'), ASH = C('#2b2527'), SNOW = C('#f3f8ff'), STONE = C('#9a9088'), HOT = C('#8a3a1c');

export function buildTerrain(ctx: Ctx, material: (o: { vertexColors: boolean }) => THREE.Material): THREE.Mesh {
  const g = new THREE.PlaneGeometry(SIZE, SIZE, CELLS, CELLS).rotateX(-Math.PI / 2).translate(0, 0, CENTER_Z);
  const p = g.getAttribute('position') as THREE.BufferAttribute, n = p.count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
  g.computeVertexNormals();
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), up = nor.getY(i), v = noise(x * 0.09, z * 0.09), w = noise(x * 0.7 + 4, z * 0.7);
    const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z), burnt = smooth(clamp((VOLCANO.r * 0.86 - d + v * 7) / 12));
    c.copy(GRASS).lerp(GRASS2, clamp(0.5 + v * 0.9)).lerp(DRY, clamp(w * 0.35 + 0.05));
    c.lerp(DARK, burnt).lerp(ASH, smooth(clamp((y - 24) / 12))); if (d < VOLCANO.crater + 5) c.lerp(HOT, smooth(clamp((VOLCANO.floor + 4 - y) / 5)));
    c.lerp(burnt > 0.4 ? DARK : ROCK, smooth(clamp((0.82 - up) / 0.16)));
    c.lerp(SAND, 1 - smooth(clamp((y - 1.0 - v * 0.35) / 0.5))).lerp(WET, 1 - smooth(clamp((y - 0.1) / 0.35)));
    const path = pathAt(x, z); if (path > 0) c.lerp(burnt > 0.5 ? STONE : EARTH, path * 0.8);
    const s = snowAt(x, z, y); if (s > 0) c.lerp(SNOW, s * smooth(clamp((up - 0.55) / 0.2)) * (1 - path * 0.35));
    const river = toLine(x, z, RIVER, _l).d; if (river < 7) c.lerp(ASH, 1 - smooth(clamp((river - 3) / 4)));
    const k = 0.94 + w * 0.08; col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(g, material({ vertexColors: true }));
  mesh.receiveShadow = true; mesh.castShadow = false; ctx.scene.add(mesh);
  ctx.physics.mesh(g, new THREE.Matrix4(), { surface: 'grass', noGrab: true });
  ctx.physics.box({ x: 0, y: BED - 0.5, z: CENTER_Z }, { x: 500, y: 1, z: 500 }, undefined, { surface: 'sand', noGrab: true });
  return mesh;
}

/** The sea: colour by depth, foam that breathes along the shore, sun glitter. One plane, no reflections pass. */
export function buildSea(ctx: Ctx, dark: number): THREE.Mesh {
  const N = 256, data = new Uint8Array(N * N), SPAN = 260;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) data[j * N + i] = Math.round(clamp((heightAt((i / (N - 1) - 0.5) * SPAN, (j / (N - 1) - 0.5) * SPAN + CENTER_Z) + 4) / 6) * 255);
  const depth = new THREE.DataTexture(data, N, N, THREE.RedFormat); depth.magFilter = depth.minFilter = THREE.LinearFilter; depth.needsUpdate = true;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { ...envRefs(), t: env.time,  dep: { value: depth },  deep: { value: C('#0a5d93') }, shallow: { value: C('#37d3cd') }, night: { value: dark } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */`
      ${GLSL_ENV}
      varying vec3 w; uniform float t, night; uniform sampler2D dep; uniform vec3 deep, shallow;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      float wave(vec2 p){ return n(p*.22+vec2(t*.16,t*.1))*.6+n(p*.55-vec2(t*.22,-t*.17))*.28+n(p*1.4+vec2(t*.4,-t*.3))*.12; }
      void main(){
        vec2 uv=(w.xz-vec2(0.,${CENTER_Z.toFixed(1)}))/${SPAN.toFixed(1)}+.5;
        float edge=max(abs(uv.x-.5),abs(uv.y-.5)); float land=mix(texture2D(dep,clamp(uv,0.,1.)).r*6.-4.,-4.,smoothstep(.36,.49,edge));
        float d=clamp(-land/3.6,0.,1.);
        float dist=length(cameraPosition-w), fade=1./(1.+dist*.012);
        float e=.35; float a=wave(w.xz); vec3 nn=normalize(vec3((a-wave(w.xz+vec2(e,0)))*2.2*fade,1.,(a-wave(w.xz+vec2(0,e)))*2.2*fade));
        vec3 v=normalize(cameraPosition-w); vec3 r=reflect(-v,nn); vec3 sky=mix(elFogAt(normalize(vec3(r.x,.02,r.z))),elSkyColor,clamp(r.y*1.6,0.,1.)); float fr=pow(1.-max(dot(nn,v),0.),4.);
        vec3 c=mix(shallow,deep,smoothstep(0.,1.,d)); c*=mix(.86,1.12,a)*mix(1.,.16,night);
        c=mix(c,sky,clamp(fr*.85+.05,0.,.9));
        float sp=pow(max(dot(r,elSunDir),0.),260.); c+=elSunColor*sp*1.4;
        float ca=pow(1.-abs(n(w.xz*.9+vec2(t*.3,0.))*2.-1.),9.)*pow(1.-abs(n(w.xz*.8-vec2(0.,t*.27))*2.-1.),4.); c+=vec3(.75,1.,.95)*ca*(1.-d)*.35*(1.-night);
        float shore=land+.12*sin(t*.9+n(w.xz*.12)*9.); float f1=smoothstep(-.62,-.05,shore+(n(w.xz*1.3+t*.25)-.5)*.5);
        float line=smoothstep(.09,.0,abs(fract((shore*.9-t*.11))-.5)-.02)*smoothstep(-1.7,-.5,shore)*step(.42,n(w.xz*.8+t*.1));
        float foam=clamp(max(f1,line*.75),0.,1.); c=mix(c,vec3(1.)*(1.-night*.6),foam*.85);
        float alpha=mix(.62,.97,smoothstep(0.,.55,d)); alpha=max(alpha,foam*.9)*smoothstep(.35,-.02,land);
        c=elFog(c,w-cameraPosition); c=mix(c,elFogAt(-v),smoothstep(500.,2200.,dist)); alpha=max(alpha,smoothstep(80.,260.,dist));
        gl_FragColor=vec4(c,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  mat.addEventListener('dispose', () => depth.dispose());
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000, 1, 1).rotateX(-Math.PI / 2).translate(0, SEA, CENTER_Z), mat);
  mesh.renderOrder = 1; ctx.scene.add(mesh);
  return mesh;
}
