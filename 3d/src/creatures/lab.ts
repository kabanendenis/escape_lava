// Sandbox for the creatures: creatures-lab.html?who=dragon|magnus|hand&state=roar&look=wild|tame|0.5&view=front|side|top|hero|ride|face|back&mood=volcano|day&spin=1&ui=0
// window.__lab: sheet({state, times, view, cols, look, mood, …}) draws a contact sheet; shot({...}) freezes one moment.
import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, SMAAEffect } from 'postprocessing';
import { createDragon, loadDragon, type Dragon, type DragonState } from './dragon';

const q = new URLSearchParams(location.search);
declare global { interface Window { __ready?: boolean; __lab: unknown; __game?: Record<string, unknown> } }
window.__ready = false;
if (q.get('ui') === '0') document.body.classList.add('bare');

const canvas = document.getElementById('c') as HTMLCanvasElement, sheetEl = document.getElementById('sheet') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 0.1, 900);
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 4 });
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new EffectPass(camera, new BloomEffect({ intensity: 1.0, luminanceThreshold: 1.0, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.72 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })));

// ---------------------------------------------------------------- moods
const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
const hemi = new THREE.HemisphereLight(0xffffff, 0x222222, 1), rim = new THREE.DirectionalLight(0xffffff, 1);
scene.add(sun, sun.target, hemi, rim, rim.target);
const ground = new THREE.Mesh(new THREE.CircleGeometry(400, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.95 }));
ground.receiveShadow = true; scene.add(ground);
const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, c: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: 'varying vec3 d; uniform vec3 a,b,c; void main(){ float y = normalize(d).y; vec3 k = y > 0. ? mix(b, a, pow(y, .55)) : mix(b, c, pow(-y, .35)); gl_FragColor = vec4(k, 1.); }',
}));
scene.add(sky);
const pmrem = new THREE.PMREMGenerator(renderer);
const envs: Record<string, THREE.Texture> = {};
let mood = '';
function setMood(m: string): void {
  if (m === mood) return; mood = m;
  const u = (sky.material as THREE.ShaderMaterial).uniforms, day = m === 'day';
  u.a.value.set(day ? 0x3f86d6 : 0x141220); u.b.value.set(day ? 0xcfe6f2 : 0x6b3a2c); u.c.value.set(day ? 0x8a7a60 : 0x4a1408);
  sun.color.set(day ? 0xfff0d8 : 0xffb27a); sun.intensity = day ? 3.6 : 2.6; hemi.color.set(day ? 0xbfdcff : 0x4a3a50); hemi.groundColor.set(day ? 0xa08a60 : 0xff5a1c); hemi.intensity = day ? 0.7 : 0.6;
  rim.color.set(day ? 0xffffff : 0xff5a1c); rim.intensity = day ? 0.6 : 2.2;
  (ground.material as THREE.MeshStandardMaterial).color.set(day ? 0x8d9a62 : 0x3a3436);
  scene.fog = new THREE.Fog(day ? 0xcfe6f2 : 0x4a2a22, 120, 520);
  if (!envs[m]) { const s = new THREE.Scene(); s.add(sky.clone()); envs[m] = pmrem.fromScene(s, 0.02).texture; }
  scene.environment = envs[m]; scene.environmentIntensity = day ? 0.55 : 0.8;
}

// ---------------------------------------------------------------- stand-ins
function heroFigure(): THREE.Group {
  const g = new THREE.Group(), m = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  const add = (geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number): THREE.Mesh => { const o = new THREE.Mesh(geo, m(c)); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  add(new THREE.CapsuleGeometry(0.36, 0.45, 6, 12), 0x3b6fd4, 0, 0.98, 0); add(new THREE.BoxGeometry(0.92, 0.86, 0.86, 1, 1, 1), 0xf0c09a, 0, 1.92, 0); add(new THREE.BoxGeometry(1.0, 0.34, 0.94), 0x5a3a22, 0, 2.24, 0);
  for (const s of [-1, 1]) { add(new THREE.CapsuleGeometry(0.14, 0.35, 4, 8), 0x2a3550, s * 0.2, 0.3, 0); add(new THREE.CapsuleGeometry(0.12, 0.4, 4, 8), 0x3b6fd4, s * 0.5, 1.05, 0.05); add(new THREE.BoxGeometry(0.09, 0.14, 0.03), 0x1a1a1a, s * 0.2, 1.92, 0.44); }
  return g;
}
const hero = heroFigure(), rider = heroFigure(); scene.add(hero);
const flame = new THREE.Mesh(new THREE.ConeGeometry(1.5, 9, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 4.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.5, 0.25), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
flame.visible = false;

// ---------------------------------------------------------------- creatures behind one small interface
export interface Subject { root: THREE.Object3D; states: string[]; play(s: string): void; update(dt: number): void; reset(): void; look(t: number): void; size: number; centre: THREE.Vector3; face(out: THREE.Vector3, dir: THREE.Vector3): number; spheres(): readonly { name: string; position: THREE.Vector3; radius: number }[]; fly?: boolean }
const events: string[] = [];
const PATH = new THREE.CatmullRomCurve3([[0, 6, 40], [30, 9, 30], [42, 16, 0], [26, 24, -30], [0, 18, -38], [-22, 8, -28], [-30, 6, 0], [-20, 5, 26]].map((a) => new THREE.Vector3(...(a as [number, number, number]))), true, 'centripetal');
const AIR = ['fly', 'glide', 'hover', 'dive'];

function dragonSubject(): Subject {
  let d: Dragon = null!;
  const tmp = new THREE.Vector3(), dir = new THREE.Vector3(), target = new THREE.Vector3();
  let state = '', t = 0, lookT = 0;
  const s: Subject = {
    root: new THREE.Group(), size: 9, centre: new THREE.Vector3(0, 3.2, 0),
    states: ['stand', 'walk', 'fly', 'glide', 'hover', 'dive', 'takeoff', 'land', 'roar', 'fire', 'claw', 'tail', 'hurt', 'happy', 'stunned', 'sleep', 'airroar', 'airfire', 'airclaw', 'airtail', 'path', 'look', 'change'],
    reset() {
      if (d) d.dispose();
      d = createDragon({ look: lookT, onEvent: (e) => { events.push(`${t.toFixed(2)} ${e}`); if (e === 'fireStart') flame.visible = true; if (e === 'fireStop') flame.visible = false; } });
      s.root.add(d.root); d.mouth.add(flame); flame.visible = false; d.saddle.add(rider); t = 0;
      (window as unknown as { dragon: Dragon }).dragon = d;
    },
    play(n) {
      state = n; t = 0; s.fly = AIR.includes(n) || n.startsWith('air') || n === 'path';
      if (n === 'path') d.play('fly', { blend: 0.01 }); else if (n.startsWith('air')) d.play('hover', { blend: 0.01 }); else if (AIR.includes(n)) d.play(n as DragonState, { blend: 0.01 }); else if (['walk', 'takeoff', 'land', 'stunned', 'sleep'].includes(n)) d.play(n as DragonState, { blend: n === 'sleep' ? 1 : 0.01 });
      // let springs settle first
      const warm = AIR.includes(n) || s.fly || n === 'walk' ? 60 : n === 'sleep' ? 200 : n === 'stunned' ? 60 : 20;
      if (n !== 'takeoff' && n !== 'land') for (let i = 0; i < warm; i++) s.update(1 / 60);
      t = 0; events.length = 0;
      if (n.startsWith('air')) d.play(n.slice(3) as DragonState); else if (['roar', 'fire', 'claw', 'tail', 'hurt', 'happy'].includes(n)) d.play(n as DragonState);
    },
    update(dt) {
      t += dt;
      const lift = s.fly ? 5 : 0;
      if (state === 'path') {
        const L = PATH.getLength(), k = ((t * 15) / L) % 1; PATH.getPointAt((k + 1) % 1, tmp); PATH.getTangentAt((k + 1) % 1, dir); d.moveTo(tmp, dir, 15);
      } else if (state === 'fly') d.moveTo(tmp.set(0, lift, 0), dir.set(0, 0, 1), 11);
      else if (state === 'glide') d.moveTo(tmp.set(0, lift, 0), dir.set(0, -0.15, 1), 13);
      else if (state === 'dive') d.moveTo(tmp.set(0, lift + 2, 0), dir.set(0, -0.8, 0.7), 20);
      else if (state === 'walk') d.moveTo(tmp.set(0, 0, 0), dir.set(0, 0, 1), 4);
      else if (state === 'takeoff') { const up = Math.max(0, t - 0.45); d.moveTo(tmp.set(0, up < 1.2 ? up * up * 2.2 : 3.2 + (up - 1.2) * 2, 0), dir.set(0, 0.6, 0.4), up > 0 ? 5 : 0); }
      else if (state === 'land') { const h = Math.max(0, 0.72 - t); d.moveTo(tmp.set(0, h * h * 7 + h * 1.2, 0), dir.set(0, 0, 1), 0); }
      else d.moveTo(tmp.set(0, lift, 0), dir.set(0, 0, 1), 0);
      if (state === 'look') { target.set(Math.sin(t * 1.3) * 12, 4 + 4 * Math.sin(t * 0.9), 10); d.lookAt(target); }
      if (state === 'change' && t > 0.2 && lookT === 0 && t < 0.3) d.setLook(1, 1.6);
      if (state === 'roar' || state === 'fire' || state.startsWith('air')) d.lookAt(target.set(0, state.startsWith('air') ? 3 : 3.4, 22));
      d.update(dt);
    },
    look(v) { lookT = v; d?.setLook(v); },
    face(out, dirOut) { const h = d.rig.bone('head'); out.set(0, 0.3, 0.8).applyMatrix4(h.matrixWorld); dirOut.set(0, 0, 1).transformDirection(h.matrixWorld); return 3.4; },
    spheres: () => d.hitSpheres,
  };
  return s;
}

const makers: Record<string, { load: () => Promise<void>; make: () => Subject }> = { dragon: { load: loadDragon, make: dragonSubject } };
export const register = (n: string, load: () => Promise<void>, make: (events: string[]) => Subject): void => { makers[n] = { load, make: () => make(events) }; };

let who = q.get('who') ?? 'dragon', subject: Subject = null!, view = q.get('view') ?? 'hero', state = q.get('state') ?? 'stand', spin = q.get('spin') === '1' ? 0.4 : 0, angle = 0;
const parseLook = (s: string | null): number => (s === 'tame' ? 1 : s === 'wild' ? 0 : s === null ? (who === 'dragon' ? 0 : 0.4) : Number(s));

const cp = new THREE.Vector3(), cd = new THREE.Vector3(), c0 = new THREE.Vector3();
function frame(v: string, aspect: number): void {
  const S = subject.size, k = Math.max(1, 1.45 / aspect);
  camera.fov = 38; camera.up.set(0, 1, 0);
  c0.copy(subject.centre); if (subject.fly) c0.y += 5;
  if (state === 'path') { c0.set(0, 14, 0); }
  const dist = S * (subject.fly ? 2.7 : 2.0) * k, a = angle;
  const put = (x: number, y: number, z: number, m = 1): void => { const c = Math.cos(a), s = Math.sin(a); camera.position.set(c0.x + (x * c + z * s) * dist * m, c0.y + y * dist * m, c0.z + (z * c - x * s) * dist * m); camera.lookAt(c0); };
  if (v === 'front') put(0, 0.05, 1); else if (v === 'side') put(1, 0.05, 0); else if (v === 'back') put(0.35, 0.3, -1); else if (v === 'top') { camera.up.set(0, 0, 1); camera.position.set(c0.x, c0.y + dist, c0.z); camera.lookAt(c0); }
  else if (v === 'ride') { subject.root.updateWorldMatrix(true, true); const r = subject.root.children[0] ?? subject.root; cp.set(0, 8.5, -13).applyMatrix4(r.matrixWorld); camera.position.copy(cp); cp.set(0, 4.5, 8).applyMatrix4(r.matrixWorld); camera.lookAt(cp); camera.fov = 62; }
  else if (v.startsWith('face')) { const r = subject.face(cp, cd); const s = v === 'faceside' ? 1.25 : v === 'facefront' ? 0 : 0.62; const b = Math.atan2(cd.x, cd.z) + s; camera.position.set(cp.x + Math.sin(b) * r * 2.4 * k, cp.y + r * 0.25, cp.z + Math.cos(b) * r * 2.4 * k); camera.lookAt(cp); }
  else if (v === 'path') { camera.position.set(0, 46, 92); camera.lookAt(0, 12, 0); }
  else if (v === 'low') put(0.55, -0.06, 0.8, 0.95); else if (v === 'under') put(0.8, -0.35, 0.3, 0.5); else if (v === 'close') put(0.75, 0.2, 0.6, 0.5);
  else put(0.72, 0.16, 0.72, 0.92);
  camera.aspect = aspect; camera.updateProjectionMatrix();
  sun.target.position.copy(c0); rim.target.position.copy(c0);
  sun.position.set(c0.x + S * 1.6, c0.y + S * 3.2, c0.z + S * 2.0); rim.position.set(c0.x - S * 2, c0.y + S * 0.6, c0.z - S * 2.4);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -S * 1.7; sc.right = sc.top = S * 1.7; sc.near = 1; sc.far = S * 8; sc.updateProjectionMatrix();
}

let W = 0, H = 0;
function size(w: number, h: number): void { if (w === W && h === H) return; W = w; H = h; renderer.setPixelRatio(1); composer.setSize(w, h, false); }
let cpu = 0, calls = 0, tris = 0, frames = 0;
function draw(dt: number): void { renderer.info.reset(); composer.render(dt); calls = renderer.info.render.calls; tris = renderer.info.render.triangles; }

interface ShotOpts { who?: string; state?: string; look?: number; mood?: string; view?: string; times?: number[]; cols?: number; hero?: boolean; ride?: boolean; angle?: number; w?: number; h?: number; rows?: ShotOpts[]; cam?: number[]; cells?: string; at?: number }
async function pick(w: string): Promise<void> { if (subject) scene.remove(subject.root); who = w; await makers[w].load(); subject = makers[w].make(); scene.add(subject.root); subject.look(look); subject.reset(); hero.position.set(subject.size * 0.42, 0, subject.size * 0.42); }
let look = parseLook(q.get('look')), paused = false;

function sheet(o: ShotOpts): void {
  paused = true; sheetEl.style.display = 'block'; document.body.classList.add('bare');
  const times = o.times ?? [0, 0.2, 0.4, 0.6, 0.8, 1, 1.3, 1.6], cols = o.cols ?? 4, rows = Math.ceil(times.length / cols);
  sheetEl.width = innerWidth; sheetEl.height = innerHeight; const h = o.h ?? Math.floor(innerHeight / rows);
  if (o.cells) {                                                   // 'roar:1.4 slam:0.95 …', one moment per cell
    const c = o.cells.split(' '), n = o.cols ?? 3, ch = Math.floor(innerHeight / Math.ceil(c.length / n));
    c.forEach((s, i) => { const [st, t] = s.split(':'); strip({ ...o, state: st, times: [Number(t)], at: i % n }, Math.floor(i / n), n, ch); }); return;
  }
  if (o.rows) { sheetEl.width = innerWidth; o.rows.forEach((r, i) => strip({ ...o, ...r }, i, r.times!.length, w0(o))); return; }
  strip(o, 0, cols, h);
}
const w0 = (o: ShotOpts): number => Math.floor(innerHeight / o.rows!.length);
function strip(o: ShotOpts, row: number, cols: number, h: number): void {
  const times = o.times ?? [0, 0.2, 0.4, 0.6, 0.8, 1, 1.3, 1.6], w = Math.floor(innerWidth / cols), g = sheetEl.getContext('2d')!;
  look = o.look ?? look; state = o.state ?? state; setMood(o.mood ?? mood); angle = o.angle ?? 0; hero.visible = o.hero ?? false; rider.visible = o.ride ?? false;
  subject.look(look); subject.reset(); subject.play(state); size(w, h);
  let t = 0; g.font = '600 13px system-ui';
  times.forEach((to, i) => {
    while (t < to - 1e-4) { subject.update(1 / 60); t += 1 / 60; }
    const v = (o.view ?? view).split(','); frame(v[i % v.length], w / h); if (o.cam) { const k = o.cam; camera.up.set(0, 1, 0); camera.position.set(k[0], k[1], k[2]); camera.lookAt(k[3], k[4], k[5]); } draw(1 / 60);
    const x = ((o.at ?? 0) + (i % cols)) * w, y = (row + Math.floor(i / cols)) * h; g.drawImage(canvas, x, y, w, h); g.fillStyle = '#fff'; g.fillText(`${state} ${to.toFixed(2)}s`, x + 6, y + 16);
  });
}

window.__lab = { sheet, pick, events, info: () => ({ calls, tris, cpu }), subject: () => subject, THREE, renderer };
window.__game = {
  state: () => ({ who, state, look, events: events.slice(-8), spheres: subject.spheres().map((s) => [s.name, ...s.position.toArray().map((x) => +x.toFixed(2)), +s.radius.toFixed(2)]) }),
  perf: () => ({ cpuMsPerUpdate: +(cpu / Math.max(frames, 1)).toFixed(4), calls, tris }), perfReset: () => { cpu = 0; frames = 0; },
};

setMood(q.get('mood') ?? 'volcano');
if (!makers[who]) await import('./lab-magnus').then((m) => m.install(register)).catch((e: unknown) => console.error(e));
await pick(who);
rider.visible = view === 'ride'; subject.play(state);
const ui = document.getElementById('ui')!;
const button = (label: string, fn: () => void): void => { const b = document.createElement('button'); b.textContent = label; b.onclick = fn; ui.append(b); };
for (const s of subject.states) button(s, () => { state = s; subject.reset(); subject.play(s); });
for (const v of ['hero', 'front', 'side', 'back', 'top', 'face', 'ride']) button(`◦ ${v}`, () => { view = v; rider.visible = v === 'ride'; });
button('wild/tame', () => { look = look > 0.5 ? 0 : 1; subject.look(look); }); button('volcano/day', () => setMood(mood === 'day' ? 'volcano' : 'day')); button('spin', () => { spin = spin ? 0 : 0.4; });
let last = performance.now();
function loop(now: number): void {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.05); last = now; if (paused) return;
  const a = performance.now(); subject.update(dt); cpu += performance.now() - a; frames++;
  angle += spin * dt; size(innerWidth, innerHeight); frame(view, innerWidth / innerHeight); draw(dt);
}
requestAnimationFrame(loop);
window.__ready = true;
