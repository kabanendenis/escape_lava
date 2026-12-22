// Sandbox of the block world: voxel-lab.html?seed=1&theme=volcano&view=ground|air|cave|house|crater&demo=flood|explode|house|tide&walk=1&clean=1&cam=x,y,z,yaw,pitch
import * as THREE from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';
import { VoxelWorld, blockName } from '..';
import { B, DEFS, HARDNESS, isTorch } from '../blocks';
import { newMoveResult } from '../physics';
import type { ThemeName } from '../terrain';
import { LabFx, Puff, makeSky } from './labfx';

const q = new URLSearchParams(location.search), W = window as unknown as { __ready: boolean; __game: unknown }; W.__ready = false;
const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
if (q.has('clean')) document.body.classList.add('clean');
const canvas = el('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); renderer.info.autoReset = false;
renderer.shadowMap.enabled = !q.has('noshadow'); renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(68, 1, 0.08, 900);
const theme = (q.get('theme') ?? 'volcano') as ThemeName, seed = Number(q.get('seed') ?? 1), demo = q.get('demo') ?? '';
const MOOD = {
  day: { sun: new THREE.Vector3(0.62, 0.6, 0.5), sunCol: new THREE.Color(1.0, 0.86, 0.66), k: 4.4, zen: new THREE.Color(0.07, 0.25, 0.66), hor: new THREE.Color(0.5, 0.68, 0.86), fog: 0.0021, sky: new THREE.Color(0.3, 0.46, 0.76), bounce: new THREE.Color(0.24, 0.18, 0.11) },
  sunset: { sun: new THREE.Vector3(0.72, 0.3, 0.42), sunCol: new THREE.Color(1.0, 0.56, 0.26), k: 5.2, zen: new THREE.Color(0.07, 0.17, 0.36), hor: new THREE.Color(0.95, 0.5, 0.27), fog: 0.0042, sky: new THREE.Color(0.3, 0.38, 0.56), bounce: new THREE.Color(0.3, 0.17, 0.1) },
}[q.get('mood') === 'sunset' ? 'sunset' : 'day'];
MOOD.sun.normalize(); scene.fog = new THREE.FogExp2(MOOD.hor.clone().multiplyScalar(0.92), MOOD.fog);
const sun = new THREE.DirectionalLight(MOOD.sunCol, MOOD.k); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 1.6; sun.shadow.normalBias = 0.06; sun.shadow.bias = -0.0004;
const sc = sun.shadow.camera; sc.left = sc.bottom = -58; sc.right = sc.top = 58; sc.near = 1; sc.far = 260; scene.add(sun, sun.target);

const T0 = performance.now();
const world = await VoxelWorld.create({ renderer, terrain: { seed, theme }, sun: MOOD.sun, tile: Number(q.get('tile') ?? 128) as 64 | 128, fancyLeaves: !q.has('plain') }, (p) => { el('load').textContent = `${Math.round(p * 100)} %`; });
scene.add(world.group); world.setAmbient(MOOD.sky, MOOD.bounce);
const noise = world.uniforms.tNoise.value as THREE.Texture, fx = new LabFx(noise, MOOD.sun); scene.add(fx.mesh, makeSky(noise, MOOD.sun, MOOD.zen, MOOD.hor, MOOD.sunCol.clone().multiplyScalar(1.6), world.uniforms.uTime));
const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
composer.addPass(new RenderPass(scene, camera)); composer.addPass(new EffectPass(camera, new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.1, luminanceSmoothing: 0.35, intensity: 0.85, radius: 0.72 }), new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), new VignetteEffect({ offset: 0.28, darkness: 0.5 }), new SMAAEffect()));
const size = (): void => { const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setPixelRatio(Math.min(devicePixelRatio, Number(q.get('pr') ?? 1.5))); composer.setSize(w, h); }; size(); window.addEventListener('resize', size);

// ---- player ----
const s = world.spots as NonNullable<typeof world.spots>, pos = new THREE.Vector3(s.spawn.x + 0.5, s.spawn.y + 1.25, s.spawn.z + 0.5), vel = new THREE.Vector3(), half = { x: 0.45, y: 1.2, z: 0.45 }, eye = 0.95, mv = newMoveResult(), delta = new THREE.Vector3();
let yaw = 0, pitch = 0, fly = !q.has('walk'), grounded = false, bump = 0, slot = 0, dig = 0, digKey = '', digging = false, wait = 0;
const lookAt = (x: number, y: number, z: number): void => { const dx = x - pos.x, dy = y - (pos.y + eye), dz = z - pos.z; yaw = Math.atan2(-dx, -dz); pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
/** Stand at a distance where the spot can be seen best. */
const orbit = (p: { x: number; y: number; z: number }, dist: number, up2: number, aimUp: number): void => { let best = -1; const o = new THREE.Vector3(), d2 = new THREE.Vector3(); for (let k = 0; k < 16; k++) { const a = 0.75 + k * 0.4, x = p.x + Math.cos(a) * dist, z = p.z + Math.sin(a) * dist, y = Math.max(p.y + up2, world.heightAt(x, z, p.y + 14) + 2); if (world.isSolid(x, y + eye, z) || world.isSolid(x, y, z)) continue; let sc2 = -k * 0.4 - Math.abs(y - p.y - up2); for (let j = -4; j <= 4; j++) { o.set(x, y + eye, z); d2.set(p.x + j * 0.9 - x, p.y + aimUp - y - eye, p.z - j * 0.9 - z); const r = world.raycast(o, d2, dist); sc2 += Math.min(r.t, dist - 5); } if (sc2 > best) { best = sc2; pos.set(x, y, z); } } lookAt(p.x, p.y + aimUp, p.z); };
const view = (name: string): void => {
  fly = true; const h = (x: number, z: number): number => world.heightAt(x, z);
  if (name === 'vista') vista();
  else if (name === 'ground') { const a = s.spawn; pos.set(a.x + 0.5, h(a.x, a.z) + 1.4, a.z + 0.5); lookAt(s.crater.x + 8, 40, s.crater.z); }
  else if (name === 'air') { pos.set(176, 74, 182); lookAt(84, 20, 86); }
  else if (name === 'top') { pos.set(96, 190, 130); lookAt(96, 0, 92); }
  else if (name === 'crater') { pos.set(s.crater.x + 26, s.crater.y + 22, s.crater.z + 24); lookAt(s.crater.x, s.crater.y - 2, s.crater.z); }
  else if (name === 'cave') { pos.set(s.cave.x + 0.5, s.cave.y + 1.2, s.cave.z + 0.5); caveLook(); }
  else if (name === 'house') orbit(s.house, 17, 5, 3);
  else if (name === 'ruins') orbit(s.ruins, 17, 5, 2);
  else if (name === 'tower') orbit(s.tower, 19, 7, 6);
};
/** Walk around the lowland and find the place with the widest view of the volcano. */
function vista(): void { let best = -1; const o = new THREE.Vector3(), d = new THREE.Vector3(), b = new THREE.Vector3(); for (let k = 0; k < 500; k++) { const a = (k * 2.4) % 6.283, R = 44 + (k % 50) * 0.9, x = Math.floor(s.crater.x + Math.cos(a) * R * 1.35) + 0.5, z = Math.floor(s.crater.z + Math.sin(a) * R * 1.35) + 0.5; if (x < 20 || z < 20 || x > 172 || z > 172) continue; const y = h2(x, z); if (y < 12 || y > 34) continue; o.set(x, y + 2.2, z); let v = a > 0 && a < 1.6 ? 90 : 0; for (let i = -7; i <= 7; i++) for (let j = -1; j < 4; j++) { const q2 = a + Math.PI + i * 0.09; d.set(Math.cos(q2), j * 0.12, Math.sin(q2)); v += Math.min(46, world.raycast(o, d, 46).t); } if (v > best) { best = v; b.set(x, y + 1.25, z); } } pos.copy(b); lookAt(s.crater.x, 38, s.crater.z); }
const h2 = (x: number, z: number): number => world.heightAt(x, z);
/** Turn towards the most lava and crystal that can be seen. */
function caveLook(): void { let best = -1; const d = new THREE.Vector3(), o = new THREE.Vector3(pos.x, pos.y + eye, pos.z); for (let a = 0; a < 6.28; a += 0.2) { let sc2 = 0; for (let e = -0.7; e < 0.5; e += 0.15) for (let b = -0.5; b <= 0.5; b += 0.12) { d.set(-Math.sin(a + b) * Math.cos(e), Math.sin(e), -Math.cos(a + b) * Math.cos(e)); const r = world.raycast(o, d, 40); sc2 += Math.min(16, r.t) * 0.12; if (r.id === B.crystal || r.id === B.crystal_ore) sc2 += 4; for (let t = 1; t < r.t; t += 1) if (world.lavaAt(Math.floor(o.x + d.x * t), Math.floor(o.y + d.y * t), Math.floor(o.z + d.z * t))) { sc2 += t > 2.5 ? 6 : 0; break; } } if (sc2 > best) { best = sc2; yaw = a; pitch = -0.14; } } }
view(q.get('view') ?? (demo === 'house' || demo === 'explode' ? 'house' : 'ground')); if (q.has('walk')) { fly = false; }
if (q.has('cam')) { const c = (q.get('cam') as string).split(',').map(Number); pos.set(c[0], c[1], c[2]); yaw = c[3] ?? 0; pitch = c[4] ?? 0; fly = true; }

const HOT = [B.grass, B.stone_bricks, B.planks, B.glass, B.sand, B.obsidian, B.ice, B.torch, B.ladder_px, B.tnt, B.sponge, B.crystal, B.wool_red, B.lantern];
const bar = el('bar'); HOT.forEach((id, i) => { const d = document.createElement('div'); d.textContent = blockName(id); if (!i) d.className = 'on'; bar.append(d); }); const pick = (i: number): void => { slot = (i + HOT.length) % HOT.length;[...bar.children].forEach((c, k) => c.classList.toggle('on', k === slot)); };
el('help').textContent = 'WASD move · Space/Shift up/down · F fly/walk\nleft mouse dig · right place · wheel choose\nT light TNT · L pour lava · K stop · U/J tide · R remove lava';
const keys = new Set<string>(), dir = new THREE.Vector3(), eyeV = new THREE.Vector3();
window.addEventListener('keydown', (e) => { if (e.repeat) return; keys.add(e.code); if (e.code === 'KeyF') fly = !fly; if (e.code === 'KeyT') act('tnt'); if (e.code === 'KeyL') act('lava'); if (e.code === 'KeyK') world.stopSources(); if (e.code === 'KeyR') world.removeLava(); if (e.code === 'KeyU') world.rise(world.seaLevel + 3, 0.5); if (e.code === 'KeyJ') world.rise(world.seaLevel - 3, 1); if (/^Digit/.test(e.code)) pick(Number(e.code.slice(5)) - 1); });
window.addEventListener('keyup', (e) => keys.delete(e.code)); const look = (x: number, y: number): void => { yaw -= x * 0.0024; pitch = Math.max(-1.55, Math.min(1.55, pitch - y * 0.0024)); };
window.addEventListener('el-look', (e) => { const d = (e as CustomEvent<{ x: number; y: number }>).detail; look(d.x, d.y); }); window.addEventListener('mousemove', (e) => { if (document.pointerLockElement) look(e.movementX, e.movementY); });
canvas.addEventListener('mousedown', (e) => { if (!document.pointerLockElement) canvas.requestPointerLock?.()?.catch?.(() => {}); if (e.button === 0) digging = true; else act('place'); }); window.addEventListener('mouseup', () => { digging = false; }); window.addEventListener('contextmenu', (e) => e.preventDefault()); window.addEventListener('wheel', (e) => pick(slot + Math.sign(e.deltaY)));
function aim(): ReturnType<VoxelWorld['raycast']> { dir.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); eyeV.set(pos.x, pos.y + eye, pos.z); return world.raycast(eyeV, dir, fly ? 40 : 6); }
function act(what: string): void {
  const r = aim(); if (!r.hit) return; const x = r.x + r.nx, y = r.y + r.ny, z = r.z + r.nz;
  if (what === 'place') { if (r.id === B.tnt) world.igniteTnt(r.x, r.y, r.z); else world.place(HOT[slot], x, y, z, r.nx, r.ny, r.nz); } else if (what === 'tnt') { if (r.id === B.tnt) world.igniteTnt(r.x, r.y, r.z); else world.cubes.primeTnt(x, y, z, 1.4, 4.2); } else if (what === 'lava') world.pour(x, y + 2, z, 12);
}

// ---- events ----
let booms = 0; const counts: Record<string, number> = {};
world.on.onExplode = (x, y, z, r) => { booms++; fx.explosion(x, y, z, r); shake = Math.min(0.6, shake + 0.35); };
world.on.onLava = (what, x, y, z) => { counts[what] = (counts[what] ?? 0) + 1; if (what === 'steam' || what === 'freeze' || what === 'soak') for (let i = 0; i < 3; i++) fx.puff(Puff.Steam, x + 0.5, y + 1, z + 0.5, 0.7, 1.6, 0.8); else if (what === 'burnout' || what === 'ignite') { fx.puff(Puff.Smoke, x + 0.5, y + 1, z + 0.5, 0.6, 2, 0.5); fx.puff(Puff.Ember, x + 0.5, y + 1, z + 0.5, 0.1, 1.2, 2, 0); } else if (what === 'bake' && Math.random() < 0.3) fx.puff(Puff.Smoke, x + 0.5, y + 1, z + 0.5, 0.4, 1.4, 0.4); };
world.on.onPickup = (id) => { counts[`+${DEFS[id].name}`] = (counts[`+${DEFS[id].name}`] ?? 0) + 1; }; world.on.onBreak = (id, x, y, z) => { if (!fly && !isTorch(id)) world.cubes.drop(id, x, y, z); };
let shake = 0;

// ---- scripted demos ----
const script: { t: number; f: () => void }[] = []; let demoT = 0; const hy = (x: number, z: number): number => world.heightAt(x, z);
if (demo === 'flood') { // break the crater rim towards the meadow: the lake runs down the river bed
  const a = s.river[0], b = s.river[3]; world.pour(s.crater.x, s.crater.y + 1, s.crater.z, 160); for (const p of [a, b]) world.pour(p.x, p.y + 2, p.z, 50); script.push({ t: 9, f: () => world.rise(16, 0.35) });
} else if (demo === 'explode') {
  const { x, y, z } = s.house; for (let i = 0; i < 9; i++) { const X = x + 7 + (i % 3) * 2, Z = z - 4 + i; world.set(X, hy(X, Z), Z, B.tnt); } world.fill(x - 1, y, z - 1, x + 1, y + 1, z + 1, B.tnt); world.pour(x + 9, y + 9, z - 9, 40);
  script.push({ t: 2.5, f: () => world.igniteTnt(x + 7, hy(x + 7, z - 4) - 1, z - 4, 0.6) });
} else if (demo === 'house') { // a hole in the roof: the lava falls into the room, eats the floor and leaves by the door
  const { x, y, z } = s.house; world.fill(x - 1, y + 5, z - 1, x, y + 14, z, 0); world.pour(x, y + 13, z, 45); world.pour(x + 2, y + 13, z - 8, 25);
}
else if (demo === 'tide') script.push({ t: 1, f: () => world.rise(24, 0.5) });

// ---- loop ----
const perf = { cpu: [] as number[], main: [] as number[], calls: 0, tris: 0, worst: 0 }; let last = performance.now(), acc = 0, frames = 0, shown = 0, manual = false;
function fixed(dt: number): void {
  demoT += dt; for (let i = script.length - 1; i >= 0; i--) if (demoT >= script[i].t) script.splice(i, 1)[0].f();
  const f = Number(keys.has('KeyW')) - Number(keys.has('KeyS')), r = Number(keys.has('KeyD')) - Number(keys.has('KeyA')), sy = Math.sin(yaw), cy = Math.cos(yaw), sp = fly ? (keys.has('ControlLeft') ? 45 : 16) : 7, l = Math.hypot(f, r) || 1, wx = (-sy * f + cy * r) / l * sp, wz = (-cy * f - sy * r) / l * sp;
  if (fly) { pos.x += wx * dt; pos.z += wz * dt; pos.y += (Number(keys.has('Space')) - Number(keys.has('ShiftLeft'))) * sp * dt; vel.set(0, 0, 0); }
  else {
    const lava = world.lavaDepth(pos.x, pos.y - half.y, pos.z) > 0.3, climb = world.onLadder(pos); vel.x += (wx - vel.x) * Math.min(1, dt * (grounded ? 14 : 4)); vel.z += (wz - vel.z) * Math.min(1, dt * (grounded ? 14 : 4)); vel.y -= 26 * dt; if (climb) vel.y = f > 0 ? 4 : keys.has('Space') ? 4 : -1.5; if (lava) { vel.multiplyScalar(0.9); if (keys.has('Space')) vel.y = 5; }
    if (grounded && keys.has('Space')) { vel.y = 9.6; grounded = false; } delta.copy(vel).multiplyScalar(dt); world.moveBox(pos, half, delta, 1.05, mv); bump = Math.max(0, bump + mv.stepped); pos.set(mv.x, mv.y, mv.z); if (mv.hitY) vel.y = 0; if (mv.hitX) vel.x = 0; if (mv.hitZ) vel.z = 0; grounded = mv.grounded;
  }
  world.cubes.magnet.set(pos.x, pos.y - 0.4, pos.z); wait -= dt;
  const h = aim(); if (h.hit) { const k = `${h.x},${h.y},${h.z}`; if (k !== digKey) { digKey = k; dig = 0; } if (digging && wait <= 0) { dig += dt / Math.max(0.05, HARDNESS[h.id]) * (fly ? 4 : 1); if (Math.random() < 0.25) world.cubes.chip(h.id, h.px, h.py, h.pz, h.nx, h.ny, h.nz); if (dig >= 1) { world.break(h.x, h.y, h.z); dig = 0; wait = 0.08; } } else dig = 0; if (!q.has('clean')) { world.cursor.aim(h.x, h.y, h.z, dig); if (keys.has('KeyG')) world.cursor.preview(HOT[slot], h.x + h.nx, h.y + h.ny, h.z + h.nz); else world.cursor.clearPreview(); } } else world.cursor.clearAim();
  world.fixedUpdate(dt);
}
const snap = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
function frame(now: number): void {
  const t0 = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; if (!manual) { acc = Math.min(acc + dt, 0.1); while (acc >= 1 / 60) { fixed(1 / 60); acc -= 1 / 60; } }
  bump *= Math.exp(-dt * 14); shake *= Math.exp(-dt * 5); camera.rotation.set(pitch + (Math.random() - 0.5) * shake * 0.06, yaw + (Math.random() - 0.5) * shake * 0.06, 0, 'YXZ'); camera.position.set(pos.x, pos.y + eye - bump, pos.z); camera.updateMatrixWorld();
  if (Math.random() < 0.3) { const x = pos.x + (Math.random() - 0.5) * 50, z = pos.z + (Math.random() - 0.5) * 50, y = Math.floor(pos.y) - 6; for (let k = 0; k < 12; k++) if (world.lavaAt(Math.floor(x), y + k, Math.floor(z))) { fx.puff(Puff.Ember, x, y + k + 1, z, 0.07, 2.6, 1.4, 0); break; } }
  world.update(dt, acc * 60, camera, pos); perf.main.push(world.stats.mainMs); if (perf.main.length > 4000) perf.main.shift(); fx.update(dt, camera);
  // Shadow box around the point the player looks at, snapped to texels so that it does not shimmer.
  const tx = 116 / sun.shadow.mapSize.x; sun.target.position.copy(pos).addScaledVector(dir.set(-Math.sin(yaw), 0, -Math.cos(yaw)), 26); right.set(MOOD.sun.z, 0, -MOOD.sun.x).normalize(); up.crossVectors(MOOD.sun, right); snap.copy(sun.target.position); const a = snap.dot(right), b = snap.dot(up); snap.addScaledVector(right, Math.round(a / tx) * tx - a).addScaledVector(up, Math.round(b / tx) * tx - b); sun.target.position.copy(snap); sun.position.copy(snap).addScaledVector(MOOD.sun, 130); sun.target.updateMatrixWorld();
  renderer.info.reset(); composer.render(dt); const ms = performance.now() - t0; perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles; perf.cpu.push(ms); if (perf.cpu.length > 4000) perf.cpu.shift(); perf.worst = Math.max(perf.worst, ms); frames++;
  if (now - shown > 400) { const st = world.stats; el('read').textContent = `fps ${(frames * 1000 / (now - shown)).toFixed(0)}   cpu ${ms.toFixed(1)} ms\ndraws ${perf.calls}   tris ${(perf.tris / 1000).toFixed(0)}k\nworld ${st.quads * 2 / 1000 | 0}k tris in ${st.sections} sections\ngenerate ${st.genMs.toFixed(0)} ms   ready ${st.loadMs.toFixed(0)} ms\nmesh ${st.meshMs.toFixed(2)} ms (max ${st.meshWorst.toFixed(1)})  edit→screen ${st.editMs.toFixed(0)} ms\nlava ${st.activeLava} active  ${st.simMs.toFixed(2)} ms   light ${st.lightMs.toFixed(1)} ms\nmain ${st.mainMs.toFixed(2)} ms (max ${st.mainWorst.toFixed(1)})  cubes ${st.cubes}\npos ${pos.x.toFixed(1)} ${pos.y.toFixed(1)} ${pos.z.toFixed(1)}  look ${yaw.toFixed(2)} ${pitch.toFixed(2)}`; shown = now; frames = 0; }
  if (!W.__ready && world.idle) { W.__ready = true; el('load').style.opacity = '0'; setTimeout(() => el('load').remove(), 400); world.resetPeaks(); perf.worst = 0; perf.cpu.length = perf.main.length = 0; }
  requestAnimationFrame(frame);
}
await renderer.compileAsync(scene, camera); console.log(`[shot] ready after ${(performance.now() - T0).toFixed(0)} ms`, JSON.stringify(world.stats)); last = performance.now(); requestAnimationFrame(frame);
W.__game = {
  world, B, view, act, pos, setLook: (y: number, p: number) => { yaw = y; pitch = p; }, lookAt, hold: (v: boolean) => { digging = v; },
  state: () => ({ pos: pos.toArray().map((v) => +v.toFixed(2)), yaw: +yaw.toFixed(3), pitch: +pitch.toFixed(3), fly, grounded, booms, counts, spots: s, stats: world.stats, sea: world.seaLevel }),
  perfReset: () => { perf.cpu.length = perf.main.length = 0; perf.worst = 0; world.resetPeaks(); }, perf: () => { const mn = [...perf.main].sort((x, y) => x - y), at = (k: number): number => +(mn[Math.floor(mn.length * k)] ?? 0).toFixed(2); const c = [...perf.cpu].sort((x, y) => x - y); return { mainP50: at(0.5), mainP95: at(0.95), mainP99: at(0.99), cpuAvg: +(c.reduce((x, y) => x + y, 0) / c.length).toFixed(2), cpuP95: +c[Math.floor(c.length * 0.95)].toFixed(2), cpuWorst: +perf.worst.toFixed(2), calls: perf.calls, tris: perf.tris, ...Object.fromEntries(Object.entries(world.stats).map(([k, v]) => [k, +v.toFixed(2)])) }; },
  ff: async (sec: number) => { manual = true; for (let i = 0; i < sec * 60; i++) { fixed(1 / 60); if (i % 6 === 5) await new Promise((r) => setTimeout(r, 3)); if (i % 30 === 29) await new Promise((r) => requestAnimationFrame(r)); } manual = false; return demoT; },
};
