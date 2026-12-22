// Developer sandbox for assets.ts and audio.ts, never shipped. Open assets-lab.html
//   ?pack=nature&page=0&match=Tree   grid of models with names     ?heroes=1&clip=Idle_A   all heroes
//   ?hero=knight&clip=Running_A&t=0.3   one hero (t freezes it)    ?held=0   weapons in the hand slot, 24 a page
//   ?check=1   every clip against every hero, every model through part/instanced/merged     ?audio=1   sound board
import * as THREE from 'three';
import { Assets, BONES, HERO_IDS, PACK_IDS, heroData, rigOf, setPartVisible, tintPart, type HeroId, type PackId } from './assets';

const q = new URLSearchParams(location.search), win = window as unknown as Record<string, unknown>;
win.__ready = false;
const $ = (id: string) => document.getElementById(id)!;
$('nav').innerHTML = [...PACK_IDS.filter((p) => p !== 'heroes' && p !== 'skeletons').map((p) => `<a href="?pack=${p}">${p}</a>`), '<a href="?heroes=1">heroes</a>', '<a href="?hero=knight&clip=Running_A">clip</a>', '<a href="?held=0">held</a>', '<a href="?check=1">check</a>', '<a href="?audio=1">audio</a>', '<span id="info"></span>'].join(' ');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a4350);
scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x5a3a28, 1.6));
const sun = new THREE.DirectionalLight(0xffe2bd, 3.2); sun.position.set(6, 14, 10); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.04; sun.shadow.bias = -0.0005;
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, far: 60 }); scene.add(sun);
let camera: THREE.Camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
const mixers: { m: THREE.AnimationMixer; t: number | null }[] = [], labels: { el: HTMLElement; at: THREE.Vector3 }[] = [];
const label = (text: string, at: THREE.Vector3) => { const el = document.createElement('div'); el.className = 'l'; el.textContent = text; document.body.append(el); labels.push({ el, at }); };

const assets = new Assets(), t0 = performance.now();
const info = (s: string) => { $('info').textContent = s; };

function play(hero: THREE.Object3D, clip: string, t: number | null): THREE.AnimationMixer {
  const map = assets.clips(rigOf(heroData(hero).id)), c = map.get(clip) ?? map.get('Idle_A')!;
  const m = new THREE.AnimationMixer(hero); m.clipAction(c).play(); m.setTime(t ?? 0); mixers.push({ m, t });
  return m;
}
function ground(size: number): void { const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x4b5260, roughness: 0.9 })); g.receiveShadow = true; scene.add(g); }
function look(x: number, y: number, z: number, tx: number, ty: number, tz: number, fov = 32): void { const c = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.1, 300); c.position.set(x, y, z); c.lookAt(tx, ty, tz); camera = c; }

async function grid(pack: PackId): Promise<void> {
  await assets.load([pack]);
  const re = new RegExp(q.get('match') ?? '.'), all = assets.names(pack).filter((n) => re.test(n)), cols = 14, rows = 7, page = Number(q.get('page') ?? 0);
  const names = all.slice(page * cols * rows, (page + 1) * cols * rows);
  const w = innerWidth / 100, h = (innerHeight - 30) / 100, cw = w / cols, ch = h / rows, cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2 + 0.3, -h / 2, -50, 50);
  camera = cam; sun.castShadow = false;
  names.forEach((n, i) => {
    const { size, min, geometry } = assets.part(n), o = assets.model(n), k = (Math.min(cw, ch) * 0.62) / Math.max(size.x, size.y, size.z);
    const x = -w / 2 + cw * ((i % cols) + 0.5), y = h / 2 - ch * (Math.floor(i / cols) + 0.5), g = new THREE.Group(), c = new THREE.Vector3(min.x + size.x / 2, min.y + size.y / 2, min.z + size.z / 2);
    o.position.copy(c).multiplyScalar(-1); g.add(o); g.scale.setScalar(k); g.position.set(x, y + 0.05, 0); g.rotation.set(0.45, -0.6, 0); scene.add(g);
    label(`${n} ${geometry.index!.count / 3}`, new THREE.Vector3(x, y - ch * 0.36, 0));
  });
  info(`${pack}: ${all.length} models, page ${page + 1}/${Math.ceil(all.length / cols / rows)}, name + triangles`);
}

async function lineup(): Promise<void> {
  await assets.load(['heroes', 'skeletons']); ground(60);
  HERO_IDS.forEach((id, i) => {
    const h = assets.hero(id), x = ((i % 8) - 3.5) * 2.1 + (i > 7 ? 1 : 0), z = i > 7 ? -3 : 0.6; h.position.set(x, i > 7 ? 1.4 : 0, z); scene.add(h);
    if (i > 7) { const b = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.4, 2.4), new THREE.MeshStandardMaterial({ color: 0x59616f })); b.position.set(x, 0.7, z); b.receiveShadow = true; scene.add(b); }
    if (q.has('hide')) for (const p of q.get('hide')!.split(',')) setPartVisible(h, p, false);
    if (q.has('tint')) tintPart(h, q.get('tint')!, 0xff7a3c);
    play(h, q.get('clip') ?? 'Idle_A', q.has('t') ? Number(q.get('t')) : null);
    label(`${id} ${(heroData(h).mesh.geometry.index!.count / 3) | 0}`, new THREE.Vector3(x, i > 7 ? 1.2 : -0.1, z + 1.25));
  });
  look(0, 5, 21, 0, 1.6, -0.5);
}

async function one(): Promise<void> {
  await assets.load(['heroes', 'skeletons', 'weapons']); ground(40);
  const id = q.get('hero') as HeroId, h = assets.hero(id), clip = q.get('clip') ?? 'Idle_A'; scene.add(h); play(h, clip, q.has('t') ? Number(q.get('t')) : null);
  if (q.has('r')) h.getObjectByName(BONES.handR)!.add(assets.model(q.get('r')!));
  if (q.has('l')) h.getObjectByName(BONES.handL)!.add(assets.model(q.get('l')!));
  if (q.has('hide')) for (const p of q.get('hide')!.split(',')) setPartVisible(h, p, false);
  const s = rigOf(id) === 'large' ? 1.8 : 1; look(3.2 * s, 2.4 * s, 6.4 * s, 0, 1.2 * s, 0);
  info(`${id} · ${clip} · parts ${heroData(h).parts.join(' ')} · clips ${[...assets.clips(rigOf(id)).keys()].join(' ')}`.slice(0, 260));
}

async function held(): Promise<void> {
  await assets.load(['heroes', 'skeletons', 'weapons']); ground(60);
  const page = Number(q.get('held') ?? 0), names = assets.names('weapons').filter((n) => new RegExp(q.get('match') ?? '^(?!ammo|potion|mug|turret|smoke)').test(n)).slice(page * 24, page * 24 + 24);
  names.forEach((n, i) => {
    const big = /_Large$/.test(n) && !/Shield_Large/.test(n), h = assets.hero(big ? 'barbarian_large' : 'knight'), x = ((i % 8) - 3.5) * 2.6, z = (1 - Math.floor(i / 8)) * 4.2; h.position.set(x, 0, z); scene.add(h);
    h.getObjectByName(/shield|bow(?!man)|book|_left/i.test(n) && !/arrow|crossbow/i.test(n) ? BONES.handL : BONES.handR)!.add(assets.model(n));
    play(h, q.get('clip') ?? 'Idle_A', 0.4); label(n, new THREE.Vector3(x, -0.05, z + 1));
  });
  look(0, 15, 24, 0, 0.4, 0, 34); info(`weapons in the hand slot at identity, page ${page}`);
}

async function check(): Promise<void> {
  const warn: string[] = [], old = console.warn; console.warn = (...a: unknown[]) => { warn.push(a.join(' ')); };
  let last = 0, calls = 0; await assets.load([...PACK_IDS], (p) => { if (p < last - 1e-9) warn.push('progress went back'); last = p; calls++; });
  const loadMs = performance.now() - t0; let binds = 0; const parts: Record<string, string> = {};
  for (const id of HERO_IDS) {
    const h = assets.hero(id), m = new THREE.AnimationMixer(h);
    for (const c of assets.clips(rigOf(id)).values()) {
      const a = m.clipAction(c); a.play(); m.update(0.01); a.stop(); binds += c.tracks.length;
      for (const t of c.tracks) { const p = THREE.PropertyBinding.parseTrackName(t.name); if (!THREE.PropertyBinding.findNode(h, p.nodeName)) warn.push(`${id} ${c.name}: ${t.name}`); }
    }
    let meshes = 0; h.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes++; }); if (meshes !== 1) warn.push(`${id}: ${meshes} meshes, expected one`);
    parts[id] = heroData(h).parts.join(' ');
    for (const b of Object.values(BONES)) if (!(h.getObjectByName(b) as THREE.Bone | undefined)?.isBone) warn.push(`${id}: no bone ${b}`);
  }
  const t1 = performance.now(), multi: string[] = [], packs: Record<string, number> = {}; let models = 0;
  for (const p of PACK_IDS) if (p !== 'heroes' && p !== 'skeletons') for (const n of assets.names(p)) {
    const part = assets.part(`${p}/${n}`), i = assets.instanced(`${p}/${n}`, 2), box = new THREE.Box3().setFromObject(assets.model(`${p}/${n}`));
    models++; packs[p] = (packs[p] ?? 0) + 1;
    if (part.materials.length > 1) multi.push(n);
    if (!isFinite(part.size.length()) || i.count !== 2) warn.push(`${n}: bad part`);
    if (box.min.distanceTo(part.min) > 0.02 || box.max.distanceTo(part.max) > 0.02) warn.push(`${n}: part and model differ in size`);
  }
  const partMs = performance.now() - t1;
  const mats = [0, 1, 2].map((x) => new THREE.Matrix4().makeTranslation(x * 4, 0, 0)), merged = assets.merged([{ name: 'platform_4x4x1_blue', matrix: mats[0] }, { name: 'platform_4x4x1_red', matrix: mats[1] }, { name: 'chest_green', matrix: mats[2] }, { name: 'Tree_1_A_Color4', matrix: mats[2] }]);
  const wrong: string[] = []; for (const f of [() => assets.model('platform_4x4_blue'), () => assets.model('Tree1A'), () => assets.hero('wizard' as HeroId), () => new Assets().model('sword_A')]) try { f(); wrong.push('no error!'); } catch (e) { wrong.push((e as Error).message); }
  console.warn = old;
  const res = { loadMs: Math.round(loadMs), partMs: Math.round(partMs), progressCalls: calls, binds, models, packs, multi, mergedMeshes: merged.length, wrong, parts, warnings: warn.length, first: warn.slice(0, 12), chests: [assets.part('chest').size.x, assets.part('blocks/chest').size.x] };
  win.__check = res; $('board').style.display = 'block'; $('board').innerHTML = `<pre>${JSON.stringify(res, null, 1)}</pre>`;
}

const run = q.has('pack') ? () => grid(q.get('pack') as PackId) : q.has('heroes') ? lineup : q.has('hero') ? one : q.has('held') ? held : q.has('audio') ? async () => { await (await import('./audio-lab')).board($('board')); } : q.has('check') ? check : () => grid('platformer');
const clock = new THREE.Timer(), v = new THREE.Vector3();
function frame(): void {
  clock.update(); const dt = Math.min(0.05, clock.getDelta());
  for (const x of mixers) if (x.t === null) x.m.update(dt);
  renderer.render(scene, camera);
  for (const l of labels) { v.copy(l.at).project(camera); l.el.style.left = `${(v.x + 1) * innerWidth / 2}px`; l.el.style.top = `${(1 - v.y) * innerHeight / 2}px`; }
  requestAnimationFrame(frame);
}
const size = () => { renderer.setSize(innerWidth, innerHeight); if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) { (camera as THREE.PerspectiveCamera).aspect = innerWidth / innerHeight; (camera as THREE.PerspectiveCamera).updateProjectionMatrix(); } };
addEventListener('resize', size); size();
run().then(() => { console.log(`[shot] ready in ${Math.round(performance.now() - t0)} ms`); win.__info = renderer.info; }, (e: unknown) => console.error(e)).finally(() => { size(); frame(); requestAnimationFrame(() => { win.__ready = true; }); });
