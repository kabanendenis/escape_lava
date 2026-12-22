// Developer sandbox for everything in src/fx. fx-lab.html?scene=coast|fall|climb|board|split|materials&preset=islandDay&q=high
// More: &cam=x,y,z,tx,ty,tz  &t=seconds of simulation before the first frame  &open=0.3  &heat=0.6  &clean=1  &bench=1
// KayKit models are read from /kaykit/ when the dev server offers them; without them the lab uses plain shapes.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Rng } from '../core/math';
import type { QualitySettings, QualityTier, View } from '../core/types';
import { Fx, hitState, instanceHits, patchMaterial, rockMaterial, type BurstName, type EmitterName, type EnvPreset } from './fx';
import { Post } from './post';
import { BURSTS, EMITTERS } from './recipes';

const Q: Record<QualityTier, QualitySettings> = {
  low: { tier: 'low', maxPixelRatio: 1, shadows: true, shadowMapSize: 1024, msaa: 0, bloom: false, particles: 0.45, detail: 0.5 },
  medium: { tier: 'medium', maxPixelRatio: 1, shadows: true, shadowMapSize: 1024, msaa: 2, bloom: true, particles: 0.7, detail: 0.75 },
  high: { tier: 'high', maxPixelRatio: 1.25, shadows: true, shadowMapSize: 2048, msaa: 4, bloom: true, particles: 1, detail: 1 },
  ultra: { tier: 'ultra', maxPixelRatio: 2, shadows: true, shadowMapSize: 4096, msaa: 4, bloom: true, particles: 1, detail: 1 },
};
const P = new URLSearchParams(location.search), num = (k: string, d: number): number => (P.has(k) ? Number(P.get(k)) : d);
const sceneName = P.get('scene') ?? 'coast', preset = (P.get('preset') ?? 'islandDay') as EnvPreset, q = Q[(P.get('q') ?? 'high') as QualityTier];
const win = window as unknown as Record<string, unknown>; win.__ready = false; if (P.get('clean')) document.body.className = 'clean';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: q.tier === 'low', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, q.maxPixelRatio)); renderer.setSize(innerWidth, innerHeight, false);
const post = new Post(renderer, q), scene = new THREE.Scene(), fx = new Fx(scene, q);
const cam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 900), cam2 = cam.clone();
const orbit = new OrbitControls(cam, canvas); orbit.enableDamping = true;
let views: View[] = [{ camera: cam, x: 0, y: 0, w: 1, h: 1 }];
const rng = new Rng(7), ticks: ((dt: number, t: number) => void)[] = [];
const look = (x: number, y: number, z: number, a: number, b: number, c: number): void => { cam.position.set(x, y, z); orbit.target.set(a, b, c); orbit.update(); };

// ------------------------------------------------------------ models
const FOREST = '/kaykit/assets-kaykit-3d-environments/assets/kaykit/forest-nature-pack-1.0/Assets/gltf/Color1/', PLAT = '/kaykit/assets-kaykit-3d-environments/assets/kaykit/platformer-pack-1.0/Assets/gltf/';
const HERO = '/kaykit/KayKit-Character-Pack-Adventures-1.0/addons/kaykit_character_pack_adventures/Characters/gltf/';
const loader = new GLTFLoader(); const cache = new Map<string, Promise<THREE.Object3D>>();
function load(url: string): Promise<THREE.Object3D> {
  let p = cache.get(url);
  if (!p) cache.set(url, p = loader.loadAsync(url).then((g) => { g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; patchMaterial(m.material as THREE.Material); } }); g.scene.animations = g.animations; return g.scene; }, () => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2).translate(0, 1, 0), patchMaterial(new THREE.MeshStandardMaterial({ color: '#6f8f5a' }))); m.castShadow = m.receiveShadow = true; const g = new THREE.Group(); g.add(m); return g;
  }));
  return p;
}
async function put(url: string, x: number, y: number, z: number, s = 1, ry = 0): Promise<THREE.Object3D> { const o = SkeletonUtils.clone(await load(url)); o.position.set(x, y, z); o.scale.setScalar(s); o.rotation.y = ry; scene.add(o); return o; }
const forest = (n: string, x: number, y: number, z: number, s = 1, r = rng.range(0, 6.28)): Promise<THREE.Object3D> => put(`${FOREST}${n}_Color1.gltf`, x, y, z, s, r);
const plat = (n: string, c: string, x: number, y: number, z: number, r = 0): Promise<THREE.Object3D> => put(`${PLAT}${c}/${n}${c === 'neutral' ? '' : `_${c}`}.gltf`, x, y, z, 1, r);
async function hero(name: string, x: number, y: number, z: number, ry = 0, clip = 'Idle'): Promise<THREE.Object3D> {
  const o = await put(`${HERO}${name}.glb`, x, y, z, 1, ry); const box = new THREE.Box3().setFromObject(o), h = box.max.y - box.min.y; o.scale.setScalar(2.4 / h);
  const src = await load(`${HERO}${name}.glb`), c = src.animations.find((a) => a.name === clip) ?? src.animations[0]; if (c) { const m = new THREE.AnimationMixer(o); m.clipAction(c).play(); ticks.push((dt) => m.update(dt)); }
  // only the default gear
  o.traverse((n) => { if (/Offhand|2H_|Badge|Rectangle|Spike|Throwable|_Mug|Knife_/i.test(n.name)) n.visible = false; });
  return o;
}
async function scatter(name: string, m: THREE.Matrix4[]): Promise<void> {
  const src = await load(`${FOREST}${name}_Color1.gltf`); src.updateMatrixWorld(true);
  src.traverse((o) => { const s = o as THREE.Mesh; if (!s.isMesh) return; const i = new THREE.InstancedMesh(s.geometry, s.material, m.length); m.forEach((x, k) => i.setMatrixAt(k, x)); i.castShadow = i.receiveShadow = true; i.computeBoundingSphere(); scene.add(i); });
}

// ------------------------------------------------------------ terrain
const n2 = (x: number, z: number): number => Math.sin(x * 0.21 + 1.3) * Math.cos(z * 0.17 - 0.4) * 0.5 + Math.sin(x * 0.53 - z * 0.31) * 0.25 + Math.sin(x * 1.1 + z * 0.9 + 2) * 0.12;
const coast = (x: number, z: number): number => { const r = Math.hypot(x * 0.85, z) + n2(x, z) * 6; const plateau = 1.6 + n2(x * 0.5, z * 0.5) * 0.5; const e = THREE.MathUtils.smoothstep(r, 20, 31); const hill = 9 * Math.exp(-(((x + 9) / 9) ** 2 + ((z - 13) / 8) ** 2)); return THREE.MathUtils.lerp(plateau + hill, -5, e) + n2(x * 2.3, z * 2.3) * 0.35 * e; };
function ground(h: (x: number, z: number) => number, size: number, seg: number, mat: THREE.Material): THREE.Mesh {
  const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, h(p.getX(i), p.getZ(i))); g.computeVertexNormals();
  const c = new Float32Array(p.count * 3), n = g.attributes.normal, grass = new THREE.Color(preset === 'snow' ? '#e8eef6' : '#7fa63c').multiplyScalar(4.2), sand = new THREE.Color('#ffffff').multiplyScalar(1), t = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const k = THREE.MathUtils.smoothstep(n.getY(i), 0.80, 0.95) * THREE.MathUtils.smoothstep(p.getY(i) + n2(p.getX(i) * 2, p.getZ(i) * 2) * 0.8, 0.9, 1.7); t.copy(sand).lerp(grass, k); c.set([t.r, t.g, t.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.Mesh(g, mat); m.receiveShadow = m.castShadow = true; scene.add(m); return m;
}

async function buildCoast(): Promise<void> {
  fx.createLava({ level: 0, open: num('open', 0.3) }); ground(coast, 90, 180, rockMaterial({ vertexColors: true }));
  const jobs: Promise<unknown>[] = []; const mats = new Map<string, THREE.Matrix4[]>(); const add = (n: string, x: number, z: number, s: number): void => { const l = mats.get(n) ?? []; mats.set(n, l); l.push(new THREE.Matrix4().compose(new THREE.Vector3(x, coast(x, z) - 0.05, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, 6.28)), new THREE.Vector3(s, s, s))); };
  for (let i = 0; i < 46; i++) { const a = rng.range(0, 6.28), r = rng.range(9, 21), x = Math.cos(a) * r, z = Math.sin(a) * r; if (coast(x, z) > 1 && !(z < -8 && Math.abs(x) < 9)) add(rng.pick(['Tree_1_A', 'Tree_2_A', 'Tree_3_A', 'Tree_4_A']), x, z, rng.range(0.85, 1.4)); }
  for (let i = 0; i < 260; i++) { const a = rng.range(0, 6.28), r = rng.range(2, 22), x = Math.cos(a) * r, z = Math.sin(a) * r; if (coast(x, z) > 1.1) add(rng.pick(['Grass_1_A', 'Grass_2_B', 'Grass_1_C', 'Bush_1_A']), x, z, rng.range(0.9, 1.6)); }
  for (let i = 0; i < 40; i++) { const a = rng.range(0, 6.28), r = rng.range(19, 30), x = Math.cos(a) * r, z = Math.sin(a) * r; if (coast(x, z) > -1.6) add(rng.pick(['Rock_1_J', 'Rock_2_C', 'Rock_1_K', 'Rock_3_E']), x, z, rng.range(0.6, 1.5)); }
  for (const [n, m] of mats) jobs.push(scatter(n, m));
  for (let i = 0; i < 6; i++) jobs.push(plat(i % 2 ? 'platform_4x4x1' : 'platform_2x2x2', ['blue', 'yellow', 'red'][i % 3], 4 + i * 5.2, 0.6 + i * 0.7, -24 - i * 3.4 + (i % 2) * 2));
  jobs.push(hero('Knight', 2, coast(2, -14), -14, 2.6), hero('Barbarian', -1.5, coast(-1.5, -12), -12, 3.4), plat('flag_A', 'red', -4, coast(-4, -13), -13)); await Promise.all(jobs);
  fx.emitter('embers', { position: new THREE.Vector3(8, 0.2, -24), area: 6, rate: 2 });
  look(13, 5.6, -31, 0, 2.4, -10);
}
async function buildFall(): Promise<void> {
  const cliff = (x: number, z: number): number => { const e = THREE.MathUtils.smoothstep(z + n2(x, z) * 3.2, 2, 9), ch = Math.exp(-((x / 5.5) ** 2)); return THREE.MathUtils.lerp(-3, 16 + n2(x * 0.6, z) * 3 + Math.max(0, z - 9) * 0.35, e) - ch * 2.2 * e + n2(x * 1.9, z * 1.9) * 1.1; };
  fx.createLava({ level: 0, open: num('open', 0.42), flow: [0, -1.4] }); ground(cliff, 110, 200, rockMaterial({ vertexColors: false }));
  const pts: THREE.Vector3[] = []; for (const z of [30, 22, 15, 10.5, 8.2, 6.6]) pts.push(new THREE.Vector3(Math.sin(z * 0.2) * 1.2, cliff(0, z) + 0.9, z)); pts.push(new THREE.Vector3(0.2, 8, 4.4), new THREE.Vector3(0.1, 3, 3.6), new THREE.Vector3(0, -0.4, 3.2));
  fx.createLavafall({ points: pts, width: 6, speed: 5 }); fx.createLavafall({ points: [new THREE.Vector3(17, 15.5, 8.5), new THREE.Vector3(17, 14.5, 5.4), new THREE.Vector3(17.4, 7, 3.6), new THREE.Vector3(17.6, -0.4, 3)], width: 2.2, speed: 6 });
  for (let i = 0; i < 5; i++) await plat('platform_4x4x1', i % 2 ? 'blue' : 'yellow', -14 + i * 5.4, 1.2 + (i % 2) * 1.1, -8 - (i % 3) * 2); await hero('Barbarian', -8.6, 3.35, -10, 0.5); look(-13, 6.5, -17, 1, 6.5, 6);
}
async function buildClimb(): Promise<void> {
  const lava = fx.createLava({ level: 0, shape: 'circle', size: 64, open: num('open', 0.36) }); const rock = rockMaterial({ crackHeight: 11, relief: 0.6, side: THREE.BackSide });
  const g = new THREE.CylinderGeometry(24, 21, 90, 96, 60, true), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i), k = 1 + 0.07 * Math.sin(a * 5 + y * 0.13) + 0.06 * Math.sin(a * 9 - y * 0.31) + 0.035 * Math.sin(a * 21 + y * 0.9); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.translate(0, 38, 0); g.computeVertexNormals();
  const wall = new THREE.Mesh(g, rock); wall.receiveShadow = true; scene.add(wall); const jobs: Promise<unknown>[] = [];
  for (let i = 0; i < 22; i++) { const a = i * 0.62, r = 8 + Math.sin(i * 1.7) * 2; jobs.push(plat(['platform_4x4x1', 'platform_2x2x2', 'platform_4x2x1', 'platform_6x2x1'][i % 4], ['blue', 'yellow', 'green', 'red'][i % 4], Math.cos(a) * r, 2 + i * 1.7, Math.sin(a) * r, a)); }
  for (let i = 0; i < 7; i++) jobs.push(plat('pillar_2x2x8', 'neutral', Math.cos(i * 0.9 + 0.4) * 14, -4 + (i % 3) * 3, Math.sin(i * 0.9 + 0.4) * 14)); jobs.push(hero('Knight', 8, 3, 0, 1.2, 'Running_A'), hero('Rogue', 6.51 * 1.2, 4.7, 5.8 * 1.0, 0.4)); await Promise.all(jobs);
  fx.emitter('embers', { position: new THREE.Vector3(4, 0.5, 4), area: 7, rate: 4 }); if (P.get('rise')) ticks.push((_d, t) => lava.setLevel(t * 0.25)); look(15.5, 6.4, -4.5, 5.4, 4.6, 2.4); win.__lava = lava;
}
async function buildBoard(): Promise<void> {
  fx.createLava({ level: -1.5, shape: 'rect', size: [140, 60], center: [0, 46] }); const floor = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 34).translate(0, -0.5, 0), rockMaterial({ light: '#8c8078' })); floor.receiveShadow = true; scene.add(floor);
  const B = Object.keys(BURSTS) as BurstName[], E = Object.keys(EMITTERS) as EmitterName[], only = P.get('fire'); const at = (i: number, n: number, z: number, y = 1): THREE.Vector3 => new THREE.Vector3(24 - ((i + 0.5) * 48) / n, y, z), names: [string, THREE.Vector3][] = [];
  E.forEach((e, i) => { const row = i % 2, pos = at(i >> 1, Math.ceil(E.length / 2), row ? 12 : 6, 0.4); if (!only || only === e) fx.emitter(e, { position: pos, dir: e === 'dragon_fire' ? new THREE.Vector3(0.5, 0.25, -1) : e === 'board_jet' ? new THREE.Vector3(1, 0.05, 0) : undefined }); names.push([e, pos]); });
  const cells = B.map((b, i) => { const p = at(i % 9, 9, -11 + Math.floor(i / 9) * 6.5, 0.05); names.push([b, p]); return [b, p] as const; }); const every = num('every', 1.4);
  let next = 0.05; ticks.push((_d, t) => { if (t < next) return; next = t + every; for (const [b, p] of cells) if (!only || only === b) { fx.burst(b, b === 'firework' ? p.clone().setY(7) : p.clone().setY(['dust', 'land', 'jump', 'lava_splash', 'portal'].includes(b) ? 0.05 : 1.2), { floor: 0 }); if (b === 'explosion') fx.decal(p, new THREE.Vector3(0, 1, 0), { size: 3 }); } fx.ring(new THREE.Vector3(-26, 0.05, -8), { kind: 'aim', to: 2.2, life: every }); });
  const tr = fx.trail({ color: '#ffd070', life: 0.3 }), tr2 = fx.trail({ color: '#54e0ff', life: 0.5 }), a = new THREE.Vector3(), b = new THREE.Vector3(); ticks.push((_d, t) => { const w = Math.sin(t * 5) * 1.7; a.set(26 + Math.cos(w) * 0.8, 1.5 + Math.sin(w) * 0.8, -11); b.set(26 + Math.cos(w) * 2.8, 1.5 + Math.sin(w) * 2.8, -11.4); tr.push(a, b); a.set(Math.sin(t * 1.5) * 24, 0.35, -15 + Math.cos(t * 3)); b.copy(a); b.x += 0.1; b.z += 0.9; tr2.push(a, b); });
  if (!P.get('clean')) { const box = document.createElement('div'); document.body.append(box); const v = new THREE.Vector3(); const els = names.map(([n, p]) => { const e = document.createElement('div'); e.textContent = n; e.style.cssText = 'position:fixed;font:11px ui-monospace,monospace;color:#fff;text-shadow:0 1px 2px #000;transform:translate(-50%,0)'; box.append(e); return [e, p] as const; }); ticks.push(() => { for (const [e, p] of els) { v.copy(p).setY(0).project(cam); e.style.left = `${(v.x * 0.5 + 0.5) * innerWidth}px`; e.style.top = `${(0.5 - v.y * 0.5) * innerHeight}px`; } }); }
  look(0, 15, -27, 0, 0.5, 0); const fo = names.find(([n]) => n === P.get('focus')); if (fo) { const d = num('dist', 7); look(fo[1].x + d * 0.25, 1 + d * 0.32, fo[1].z - d, fo[1].x, 1.3 + (P.get('focus') === 'firework' ? 5 : 0), fo[1].z); }
}
async function buildMaterials(): Promise<void> {
  fx.createLava({ level: -1.2 }); const floor = new THREE.Mesh(new THREE.BoxGeometry(26, 1, 14).translate(0, -0.5, 0), rockMaterial()); floor.receiveShadow = floor.castShadow = true; scene.add(floor);
  const s = new THREE.SphereGeometry(1.3, 48, 32); [0.15, 0.4, 0.7, 1].forEach((r, i) => { const m = new THREE.Mesh(s, patchMaterial(new THREE.MeshStandardMaterial({ color: ['#d8d8dc', '#c43a2a', '#3a78c4', '#4a9a4a'][i], roughness: r, metalness: i === 0 ? 1 : 0 }))); m.position.set(-9 + i * 3.4, 1.8, 2); m.castShadow = true; scene.add(m); });
  const rk = new THREE.Mesh(new THREE.IcosahedronGeometry(2, 24), rockMaterial({ snow: true })); rk.position.set(6.5, 1.6, 2.4); rk.castShadow = true; scene.add(rk);
  const h1 = await hero('Knight', -6, 0, -3, 3.1), h2 = await hero('Mage', -2.4, 0, -3, 3.1), h3 = await hero('Barbarian', 1.2, 0, -3, 3.1); const s1 = hitState(h1), s2 = hitState(h2); s2.color.set('#ff5030'); ticks.push((_d, t) => { s1.flash = P.has('hold') ? 0.8 : Math.max(0, 1 - ((t * 1.5) % 1) * 3); s2.dissolve = P.has('hold') ? 0.5 : (t * 0.3) % 1.1; }); void h3;
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), patchMaterial(new THREE.MeshStandardMaterial({ color: '#caa24a' })), 12); const M = new THREE.Matrix4(); for (let i = 0; i < 12; i++) im.setMatrixAt(i, M.makeTranslation(4.5 + (i % 4) * 1.4, 0.5 + Math.floor(i / 4) * 1.02, -3.6)); im.castShadow = im.receiveShadow = true; scene.add(im); const ih = instanceHits(im); ticks.push((_d, t) => { for (let i = 0; i < 12; i++) ih.set(i, i % 5 === 0 ? 0.5 + 0.5 * Math.sin(t * 6) : 0, i % 3 === 1 ? (i / 12) * 0.8 : 0); });
  await forest('Tree_1_A', 10.6, 0, -1); look(0, 5, -14, 0, 1.4, 0);
}
const builders: Record<string, () => Promise<void>> = { coast: buildCoast, split: buildCoast, fall: buildFall, climb: buildClimb, board: buildBoard, materials: buildMaterials };

// ------------------------------------------------------------ run
let time = 0, cpuFx = 0, cpuAll = 0, frames = 0; const gl = renderer.getContext() as WebGL2RenderingContext, ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
function step(dt: number): void {
  time += dt; for (const f of ticks) f(dt, time);
  const a = performance.now(); fx.update(dt, cam); cpuFx += performance.now() - a; const b = performance.now(); post.render(scene, views, dt); cpuAll += performance.now() - b; frames++;
}
/** Average GPU milliseconds of whole frames, by timer query. */
win.__gpu = async (n = 40): Promise<number> => {
  if (!ext) return -1; const t: number[] = [];
  for (let i = 0; i < n; i++) { const qy = gl.createQuery()!; gl.beginQuery(ext.TIME_ELAPSED_EXT, qy); step(1 / 60); gl.endQuery(ext.TIME_ELAPSED_EXT); gl.flush(); while (!gl.getQueryParameter(qy, gl.QUERY_RESULT_AVAILABLE)) await new Promise((r) => setTimeout(r, 1)); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) t.push(gl.getQueryParameter(qy, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(qy); }
  t.sort((a, b) => a - b); return +(t[Math.floor(t.length / 3)] ?? -1).toFixed(2);
};
win.__game = { state: () => ({ time, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures, prog: renderer.info.programs?.length }), perfReset: () => { cpuFx = cpuAll = frames = 0; }, perf: () => ({ fxMs: +(cpuFx / frames).toFixed(3), renderMs: +(cpuAll / frames).toFixed(3), calls: renderer.info.render.calls, tris: renderer.info.render.triangles }) };
Object.assign(win, { __fx: fx, __post: post, __scene: scene, __renderer: renderer, __cam: cam, __orbit: orbit, __THREE: THREE, __Q: Q });
let paused = false; win.__pause = (v: boolean): void => { paused = v; }; win.__step = step;

(async () => {
  const t0 = performance.now(); await (builders[sceneName] ?? buildCoast)(); fx.environment(preset, { volcanoAzimuth: num('vaz', 0.3), ...(P.has('saz') ? { sunAzimuth: num('saz', 0) } : {}), ...(P.has('snow') ? { snow: num('snow', 0) } : {}), ...(P.has('weather') ? { weather: P.get('weather') as 'snow' } : {}) });
  post.heat = num('heat', sceneName === 'climb' || sceneName === 'fall' ? 0.8 : 0.4);
  if (P.has('cam')) { const c = P.get('cam')!.split(',').map(Number); look(c[0], c[1], c[2], c[3], c[4], c[5]); } if (P.has('fov')) { cam.fov = num('fov', 58); cam.updateProjectionMatrix(); }
  if (sceneName === 'split' || P.get('views') === '2') { cam2.position.set(-14, 4, -26); cam2.lookAt(0, 2, -8); views = [{ camera: cam, x: 0, y: 0, w: 0.5, h: 1 }, { camera: cam2, x: 0.5, y: 0, w: 0.5, h: 1 }]; }
  // only what the camera could not see yet has to be simulated
  const warm = num('t', 2); for (let i = 0; i < warm * 30; i++) { time += 1 / 30; for (const f of ticks) f(1 / 30, time); fx.update(1 / 30, cam); }
  const rnd = performance.now(); step(1 / 60); gl.finish(); step(1 / 60); P.has('freeze') && (paused = true); console.log(`[shot] built ${(rnd - t0).toFixed(0)} ms, first frame ${(performance.now() - rnd).toFixed(0)} ms`); cpuFx = cpuAll = frames = 0;
  const note = document.getElementById('n')!; let last = performance.now(), nt = 0; const link = (k: string, v: string): string => { const u = new URLSearchParams(location.search); u.set(k, v); return `<a href="?${u}">${v}</a>`; };
  const loop = (now: number): void => {
    requestAnimationFrame(loop); if (paused) { last = now; return; } const dt = Math.min(0.05, (now - last) / 1000); last = now; orbit.update(); step(dt);
    if (now - nt > 500) { nt = now; note.innerHTML = `${Object.keys(builders).map((k) => link('scene', k)).join(' ')}\n${['islandDay', 'sunset', 'volcano', 'night', 'snow', 'crater'].map((k) => link('preset', k)).join(' ')}\n${Object.keys(Q).map((k) => link('q', k)).join(' ')}\nfx ${(cpuFx / frames).toFixed(2)} ms · render ${(cpuAll / frames).toFixed(2)} ms · ${renderer.info.render.calls} calls · ${(renderer.info.render.triangles / 1000).toFixed(0)}k tris`; cpuFx = cpuAll = frames = 0; }
  };
  requestAnimationFrame(loop); await new Promise((r) => setTimeout(r, 300)); win.__ready = true;
})();
addEventListener('resize', () => { post.setSize(innerWidth, innerHeight, devicePixelRatio); });
