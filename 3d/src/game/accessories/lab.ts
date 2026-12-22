// Developer sandbox for the wardrobe, never shipped. Open wardrobe-lab.html
//   ?cells=knight,mage                        which palette patch sits where, in loud colours
//   ?sheet=skins&only=cyber,magma&turn=0,2.6,3.14   contact sheet; also sheet=plain | hats | garlands | auras | trails | armour | weapons | shields
//   &clip=Running_A&speed=9&up=0              pose, and how it moves through the world (capes, wings)
//   &cols=3&far=1&env=volcano&skin=cyber&hero=knight&zoom=1&beat=0.1&level=12
//   &ghost=1&flash=0.6&dissolve=0.4           what a fight does to them
//   ?rack=weapon | shield                    the things alone, large
//   ?stage=weapon&skin=&with=&weapon=&level=  the shop's stage, `t` seconds after the thing was put on
//   ?perf=8                                   that many fully dressed heroes, prints draw calls and triangles
import * as THREE from 'three';
import { Assets, rigOf, type HeroId } from '../../core/assets';
import { ARMOUR_TIERS, DECORATIONS, SKINS, WEAPONS, type DecorDef } from '../../core/catalog';
import type { QualitySettings } from '../../core/types';
import { Fx, patchMaterial, type EnvPreset } from '../../fx/fx';
import { Post } from '../../fx/post';
import { SHIELDS, shieldModel, weaponModel } from '../armoury';
import { dress, type Outfit } from '../cosmetics';
import { Showroom, type Focus } from '../showroom';
import { debugPaint } from './paint';

const q = new URLSearchParams(location.search), win = window as unknown as Record<string, unknown>; win.__ready = false;
const num = (k: string, d: number) => Number(q.get(k) ?? d), list = (k: string) => q.get(k)?.split(',').filter(Boolean) ?? [];
const quality: QualitySettings = { tier: 'high', maxPixelRatio: 1, shadows: true, shadowMapSize: 2048, msaa: 4, bloom: true, particles: 1, detail: 1 };
Assets.patch = patchMaterial;
const renderer = new THREE.WebGLRenderer({ antialias: false }); renderer.shadowMap.enabled = true; renderer.info.autoReset = false; document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, innerWidth / innerHeight, 0.1, 400), assets = new Assets(), post = new Post(renderer, quality), fx = new Fx(scene, quality);
const views = [{ camera, x: 0, y: 0, w: 1, h: 1 }], labels: { el: HTMLElement; at: THREE.Vector3 }[] = [], live: { o: Outfit; m: THREE.AnimationMixer }[] = [];
const tag = (text: string, at: THREE.Vector3) => { const el = document.createElement('div'); el.className = 'l'; el.textContent = text; document.body.append(el); labels.push({ el, at }); };
const size = () => { renderer.setSize(innerWidth, innerHeight); post.setSize(innerWidth, innerHeight, 1); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };

/** Poses a hero and lets the cloth settle as if it had been moving for a second and a half. */
function stand(o: Outfit, x: number, y: number, z: number, turn: number, clip: string, phase: number): void {
  const h = new THREE.Group(), speed = num('speed', clip.startsWith('Running') ? 9 : 0), up = num('up', clip === 'Jump_Idle' ? 6 : 0); h.add(o.model); scene.add(h); h.rotation.y = turn;
  const m = new THREE.AnimationMixer(o.model), c = assets.clips(rigOf(o.hero)).get(clip) ?? assets.clips(rigOf(o.hero)).get('Idle_A')!; m.clipAction(c).play(); m.setTime(phase * c.duration);
  walk.push((i, dt) => { h.position.set(x - Math.sin(turn) * speed * i * dt, y - up * i * dt, z - Math.cos(turn) * speed * i * dt); h.updateMatrixWorld(true); o.update(dt); }); live.push({ o, m }); if (q.has('ghost')) o.ghost(true); o.flash(num('flash', 0)); if (q.has('dissolve')) o.dissolve(num('dissolve', 0));
}

const walk: ((stepsLeft: number, dt: number) => void)[] = [];
function settle(): void { for (let i = 90; i >= 0; i--) { for (const w of walk) w(i, 1 / 60); fx.update(1 / 60, camera); } walk.length = 0; }

async function sheet(kind: string): Promise<void> {
  await assets.load(['heroes', 'skeletons', 'weapons']); fx.environment((q.get('env') ?? 'volcano') as EnvPreset); renderer.shadowMap.type = THREE.PCFShadowMap;
  const only = list('only'), turns = (list('turn').length ? list('turn') : ['0', '2.55', '3.1416']).map(Number), clip = q.get('clip') ?? 'Idle_A', skin = q.get('skin') ?? 'hero_knight', hero = (q.get('hero') ?? undefined) as HeroId | undefined, phase = num('t', 0.3), extra = list('with');
  type Cell = { name: string; make: () => Outfit; turns: number[] }; let cells: Cell[] = []; const pick = (id: string) => !only.length || only.includes(id);
  const decor = (slot: string) => (DECORATIONS as readonly DecorDef[]).filter((d) => d.slot === slot && pick(d.id)).map((d): Cell => ({ name: d.id, turns, make: () => dress(assets, { skin, hero, decorations: [d.id, ...extra], fx }) }));
  if (kind === 'skins' || kind === 'plain') cells = SKINS.filter((s) => s.plain === (kind === 'plain') && pick(s.id)).map((s) => ({ name: s.id, turns, make: () => dress(assets, { skin: s.id, decorations: extra, armour: num('level', 0), fx }) }));
  else if (kind === 'armour') cells = ARMOUR_TIERS.filter((a) => pick(a.id)).map((a) => ({ name: `${a.id} ${a.from}`, turns, make: () => dress(assets, { skin, armour: a.from }) }));
  else if (kind === 'weapons') cells = WEAPONS.filter((w) => pick(w.id)).map((w) => ({ name: w.id, turns: list('turn').length ? turns : [0.35], make: () => { const o = dress(assets, { skin, hero }), m = weaponModel(assets, w.id); if (m) o.model.getObjectByName('handslotr')!.add(m); return o; } }));
  else if (kind === 'shields') cells = SHIELDS.map((id) => ({ name: id, turns: [0.2], make: () => { const o = dress(assets, { skin, hero }); o.model.getObjectByName('handslotl')!.add(shieldModel(assets, id)); return o; } }));
  else cells = decor(kind.replace(/s$/, ''));
  const per = Math.max(...cells.map((c) => c.turns.length)), cols = num('cols', Math.max(1, Math.round(9 / per))), step = num('step', kind === 'weapons' ? 2.6 : 2.5), row = num('row', 3.5), rows = Math.ceil(cells.length / cols), W = cols * per * step;
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W + 3, 0.3, 2.6), patchMaterial(new THREE.MeshStandardMaterial({ color: 0x4a4340, roughness: 0.92 })));
  cells.forEach((c, i) => { const y = -Math.floor(i / cols) * row, x0 = -W / 2 + (i % cols) * per * step; if (i % cols === 0) { const f = floor.clone(); f.position.set(0, y - 0.15, 0); f.receiveShadow = true; scene.add(f); } c.turns.forEach((t, k) => stand(c.make(), x0 + (k + 0.5) * step, y, 0, t, clip, phase)); tag(c.name, new THREE.Vector3(x0 + (per * step) / 2, y - 0.12, 1.32)); });
  const cy = 1.25 - ((rows - 1) * row) / 2, tan = Math.tan((camera.fov * Math.PI) / 360), need = Math.max((rows * row * 0.5) / tan, (W * 0.5) / (tan * camera.aspect)) / num('zoom', 1), d = q.has('far') ? 15 : need; camera.position.set(0, cy + d * num('pitch', 0.10), d); camera.lookAt(0, cy, 0); if (q.has('far')) { camera.fov = 58; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  fx.sun.position.set(-14, 24, 26); fx.sun.target.position.set(0, cy, 0); const sc = fx.sun.shadow.camera; Object.assign(sc, { left: -W, right: W, top: W, bottom: -W }); sc.updateProjectionMatrix(); settle();
}

/** The things themselves, upright, without a hero: every weapon or shield large enough to judge. */
async function rack(kind: string): Promise<void> {
  await assets.load(['weapons']); fx.environment((q.get('env') ?? 'volcano') as EnvPreset); const only = list('only'), weapons = kind === 'weapon', ids = (weapons ? WEAPONS.map((w) => w.id).filter((i) => i !== 'none') : [...SHIELDS]).filter((i) => !only.length || only.includes(i));
  const cols = num('cols', Math.min(8, ids.length)), rows = Math.ceil(ids.length / cols), dx = num('step', weapons ? 1.75 : 1.4), dy = weapons ? 3.6 : 1.6;
  ids.forEach((id, i) => { const m = weapons ? weaponModel(assets, id)! : shieldModel(assets, id), x = ((i % cols) - (Math.min(cols, ids.length) - 1) / 2) * dx, y = -Math.floor(i / cols) * dy; m.position.set(x, y, 0); m.rotation.y = num('turn', 0.35); scene.add(m); tag(id, new THREE.Vector3(x, y - (weapons ? 1.3 : 0.8), 0)); });
  const cy = (weapons ? 0.6 : 0) - ((rows - 1) * dy) / 2, tan = Math.tan((camera.fov * Math.PI) / 360), d = Math.max((rows * dy * 0.54) / tan, (cols * dx * 0.55) / (tan * camera.aspect)) / num('zoom', 1); camera.position.set(0, cy, d); camera.lookAt(0, cy, 0); fx.sun.position.set(-14, 24, 26); fx.sun.target.position.set(0, cy, 0);
}

let show: Showroom | null = null;
async function stage(kind: Focus): Promise<void> {
  await assets.load(['heroes', 'skeletons', 'weapons']); fx.environment((q.get('env') ?? 'sunset') as EnvPreset); show = new Showroom({ assets, engine: { renderer }, audio: { sfx() {} } } as unknown as ConstructorParameters<typeof Showroom>[0]);
  views[0].camera = show.camera; show.camera.aspect = innerWidth / innerHeight; show.camera.updateProjectionMatrix(); show.focus(kind); show.show({ skin: 'hero_mage', decorations: [], weapon: 'none', armour: 0 }); for (let i = 0; i < 20; i++) show.update(1 / 60);
  const t0 = performance.now(); show.show({ skin: q.get('skin') ?? 'hero_knight', decorations: list('with'), weapon: q.get('weapon') ?? 'none', armour: num('level', 0) }); for (let i = 0; i < num('t', 2) * 60; i++) show.update(1 / 60); win.__dress = Math.round(performance.now() - t0);
}

async function perf(n: number): Promise<void> {
  await assets.load(['heroes', 'skeletons', 'weapons']); fx.environment('volcano'); const named = SKINS.filter((s) => !s.plain), hats = ['frost_hat', 'pumpkin_hat', 'ember_beanie', 'beach_hat'], gar = ['new_year_garland', 'witch_garland', 'sun_garland'], aura = ['guardian_aura', 'winter_aura', 'phantom_aura', 'solar_aura'], t0 = performance.now();
  for (let i = 0; i < n; i++) { const o = dress(assets, { skin: named[i % 13].id, decorations: [hats[i % 4], gar[i % 3], aura[i % 4], 'ember_trail'], armour: 70, fx }); o.model.getObjectByName('handslotr')!.add(weaponModel(assets, 'sword_flame')!); stand(o, (i % 4) * 3 - 4.5, 0, -Math.floor(i / 4) * 3, 0, 'Running_A', i / n); }
  win.__dress = Math.round(performance.now() - t0); camera.position.set(0, 4, 17); camera.lookAt(0, 1.2, 0); settle();
}

async function cellsView(ids: HeroId[]): Promise<void> {
  await assets.load(['heroes', 'skeletons']); scene.background = new THREE.Color(0x303640); scene.add(new THREE.HemisphereLight(0xffffff, 0x999999, 3.4));
  ids.forEach((id, i) => {
    const y = -i * 3; let rows: ReturnType<typeof debugPaint> = [];
    [0, Math.PI, 0.9].forEach((a, k) => { const h = assets.hero(id); rows = debugPaint(h); h.position.set(-3.4 + k * 2.3, y, 0); h.rotation.y = a; const m = new THREE.AnimationMixer(h); m.clipAction(assets.clips(rigOf(id)).get('Idle_A')!).play(); m.setTime(0.4); scene.add(h); });
    rows.forEach((l, k) => { const el = document.createElement('div'); el.className = 'l'; el.textContent = `${l.cell}  ${l.count}`; el.style.cssText = `left:${innerWidth * (0.70 + 0.10 * ((k / 13) | 0))}px;top:${(innerHeight / ids.length) * i + 14 + (k % 13) * 26}px;background:${l.color};color:#000;padding:2px 6px;transform:none;font-size:15px;text-shadow:none`; document.body.append(el); });
  });
  camera.position.set(0, 1.4 - (ids.length - 1) * 1.5, ids.length * 6.9); camera.lookAt(0, 1.4 - (ids.length - 1) * 1.5, 0);
}

const v = new THREE.Vector3(); let cpu = 0, frames = 0;
function frame(): void {
  const dt = q.has('live') || q.has('perf') ? 1 / 60 : 0; const t0 = performance.now(); if (dt) for (const x of live) { x.m.update(dt); x.o.update(dt); } fx.update(1 / 60, camera); cpu += performance.now() - t0; frames++;
  if (show && dt) show.update(dt); post.render(show?.scene ?? scene, views, 1 / 60); win.__info = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length, dress: win.__dress, outfitMs: +(cpu / frames).toFixed(3) };
  for (const l of labels) { v.copy(l.at).project(camera); l.el.style.left = `${((v.x + 1) * innerWidth) / 2}px`; l.el.style.top = `${((1 - v.y) * innerHeight) / 2}px`; }
  requestAnimationFrame(frame);
}
size(); addEventListener('resize', size);
const job = q.has('stage') ? stage(q.get('stage') as Focus) : q.has('cells') ? cellsView(list('cells') as HeroId[]) : q.has('perf') ? perf(num('perf', 8)) : q.has('rack') ? rack(q.get('rack')!) : sheet(q.get('sheet') ?? 'skins');
job.catch((e: unknown) => console.error(e)).finally(() => { frame(); let n = 0; const wait = () => { if (++n > 6) win.__ready = true; else requestAnimationFrame(wait); }; wait(); });
