// The stage of the shop: a basalt podium in a lava pool, a warm light in front and a cold one behind, and the hero trying things on.
//   const s = new Showroom(app); app.overlay = { scene: s.scene, camera: s.camera, rect, update: (dt) => s.update(dt) };
//   s.show({ skin, decorations, weapon, board, armour }); s.focus('weapon'); s.spin(pixels); … s.dispose()
// It never touches Fx: that one belongs to the world standing still behind the shop. Everything here lives far away from the island,
// because lava light and height fog are worked out from world coordinates.
import * as THREE from 'three';
import type { App } from '../core/app';
import { rigOf } from '../core/assets';
import { decorById, skinById, weaponById, type WeaponClass } from '../core/catalog';
import { clamp, damp } from '../core/math';
import type { SfxName } from '../core/audio';
import { airMaterial, gearMaterial, lookUniforms, type LookUniforms } from './accessories/materials';
import { TRAIL_SHOW } from './accessories/decor';
import { around, hotRock } from './accessories/parts';
import { circle, seeded, Sculpt, type Paint, type V3 } from './accessories/sculpt';
import { Animator } from './anim';
import { weaponModel } from './armoury';
import { dress, type Outfit } from './cosmetics';

export type Focus = 'skin' | 'decoration' | 'weapon' | 'board' | 'armour';
export interface Look { skin: string; decorations: readonly string[]; weapon?: string; board?: string; armour?: number }

const FAR = new THREE.Vector3(6000, 400, 6000), FOV = 28;
/** What the camera looks at: middle height, how much must fit, and the best side of the hero. */
const SHOTS: Record<Focus | 'hat' | 'trail', { y: number; h: number; w: number; yaw: number }> = {
  skin: { y: 1.38, h: 3.9, w: 3.5, yaw: 0.35 }, decoration: { y: 1.25, h: 3.5, w: 3.0, yaw: 0.4 }, hat: { y: 1.72, h: 2.7, w: 2.4, yaw: 0.45 }, trail: { y: 1.15, h: 3.5, w: 4.6, yaw: 1.2 },
  weapon: { y: 1.35, h: 4.0, w: 3.9, yaw: 0.75 }, board: { y: 1.35, h: 4.0, w: 3.9, yaw: 0.95 }, armour: { y: 1.25, h: 3.0, w: 2.6, yaw: 0.3 },
};
const MOVES: Record<WeaponClass, { clip: string; seconds: number; hit: number; sfx: SfxName }[]> = {
  fists: [{ clip: 'Melee_Unarmed_Attack_Punch_A', seconds: 0.8, hit: 0.35, sfx: 'swing_light' }, { clip: 'Melee_Unarmed_Attack_Kick', seconds: 0.9, hit: 0.4, sfx: 'swing_light' }],
  sword: [{ clip: 'Melee_1H_Attack_Slice_Diagonal', seconds: 0.95, hit: 0.32, sfx: 'swing_light' }, { clip: 'Melee_1H_Attack_Slice_Horizontal', seconds: 0.95, hit: 0.32, sfx: 'swing_light' }],
  axe: [{ clip: 'Melee_1H_Attack_Chop', seconds: 1.05, hit: 0.4, sfx: 'swing_heavy' }, { clip: 'Melee_2H_Attack_Spin', seconds: 1.3, hit: 0.4, sfx: 'swing_heavy' }],
  hammer: [{ clip: 'Melee_2H_Attack_Chop', seconds: 1.35, hit: 0.5, sfx: 'swing_heavy' }, { clip: 'Melee_2H_Attack_Spin', seconds: 1.35, hit: 0.4, sfx: 'swing_heavy' }],
  spear: [{ clip: 'Melee_2H_Attack_Stab', seconds: 1.0, hit: 0.35, sfx: 'swing_light' }, { clip: 'Melee_2H_Attack_Slice', seconds: 1.1, hit: 0.35, sfx: 'swing_heavy' }],
};

/** Boards are written by somebody else; the stage works without them. */
interface BoardThing { object: THREE.Object3D; update?(dt: number): void; dispose?(): void }
const boards = import.meta.glob<{ makeBoard?: (id: string) => unknown }>('./boards.ts');

export class Showroom {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
  private readonly app: Pick<App, 'assets' | 'engine' | 'audio'>;
  private readonly look: LookUniforms = lookUniforms(); private readonly popLook: LookUniforms = lookUniforms(); private readonly trash: { dispose(): void }[] = [];
  private readonly stage = new THREE.Group(); private readonly turner = new THREE.Group(); private readonly rider = new THREE.Group(); private readonly pop: THREE.Mesh; private readonly trail: THREE.Mesh;
  private readonly trails = new Map<string, THREE.BufferGeometry>(); private readonly sky: THREE.ShaderMaterial;
  private outfit: Outfit | null = null; private anim: Animator | null = null; private worn = ''; private held = ''; private hand: THREE.Object3D | null = null;
  private board: BoardThing | null = null; private boardId = ''; private boardAsk = 0;
  private now: Look | null = null; private next: Look | null = null; private wait = 0;
  private kind: Focus = 'skin'; private shot: keyof typeof SHOTS = 'skin'; private yaw = 0.35; private yawV = 0; private aim: number | null = 0.35; private hold = 1.4;
  private readonly cam = { y: 1.4, d: 9 }; private placed = false; private t = 0; private popT = 1; private swingIn = 0; private swings = 0; private sound: { at: number; name: SfxName } | null = null; private gone = false;

  constructor(app: Pick<App, 'assets' | 'engine' | 'audio'>) {
    this.app = app; const { scene, stage, look } = this; stage.position.copy(FAR); scene.add(stage);
    // ---- light: warm in front, cold from behind, a glow from the lava below
    const key = new THREE.DirectionalLight('#ffe2bd', 3.3), rim = new THREE.DirectionalLight('#86b8ff', 3.0), sky = new THREE.HemisphereLight('#a8b4e0', '#ff7a35', 0.95);
    key.position.set(-3.4, 6.2, 6.2); rim.position.set(3.6, 4.2, -5.5); stage.add(key, key.target, rim, rim.target, sky); key.target.position.set(0, 1, 0); rim.target.position.set(0, 1.2, 0);
    key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -3.2, right: 3.2, top: 3.6, bottom: -2.4, near: 1, far: 18 }); this.trash.push(key, rim, sky);
    scene.environment = this.studio(); scene.environmentIntensity = 0.75;
    // ---- the crater
    const s = new Sculpt(); crater(s); const solid = s.bake('solid')!, air = s.bake('air')!, stone = gearMaterial(look, false), glow = airMaterial(look); this.trash.push(solid, air, stone, glow);
    const rocks = new THREE.Mesh(solid, stone), sparks = new THREE.Mesh(air, glow); rocks.receiveShadow = true; sparks.frustumCulled = false; sparks.renderOrder = 5; stage.add(rocks, sparks);
    this.sky = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uT: look.uT }, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SKY });
    const dome = new THREE.SphereGeometry(60, 24, 16), back = new THREE.Mesh(dome, this.sky); back.renderOrder = -10; stage.add(back); this.trash.push(dome, this.sky);
    // ---- the flash of light when something new is put on, and what a trail looks like
    const p = new Sculpt(), ring = (r0: number, r1: number, y0: number, y1: number, power: number): void => { const n = 40, arc = (r: number, y: number): V3[] => Array.from({ length: n + 1 }, (_, i) => around((i / n) * 360, y, r)); p.sheet('ring', arc(r0, y0), arc(r1, y1), { c: '#ffd27a', d: '#ff8a2a', power, wide: 0, phase: 0.25, rows: 3, edge: false }); };
    ring(0.95, 1.12, 0.05, 0.05, 3); ring(1.0, 1.0, 0.0, 1.5, 0.9); const popGeo = p.bake('air')!, popMat = airMaterial(this.popLook); this.trash.push(popGeo, popMat);
    this.pop = new THREE.Mesh(popGeo, popMat); this.pop.visible = false; this.pop.renderOrder = 7; stage.add(this.pop);
    this.trail = new THREE.Mesh(popGeo, glow); this.trail.visible = false; this.trail.frustumCulled = false; this.trail.renderOrder = 6; this.rider.add(this.trail);
    this.turner.add(this.rider); stage.add(this.turner);
    scene.updateMatrixWorld(true);
  }

  // ------------------------------------------------------------------------------------------------------ what the shop calls

  /** Put these things on. Fast browsing is fine: only the last look of a moment is built. */
  show(w: Look): void { this.next = { ...w, decorations: [...w.decorations] }; this.wait = this.now ? 0.06 : 0; if (!this.now) this.wear(); }
  focus(kind: Focus): void { const was = this.kind; this.kind = kind; this.frame(this.now, was !== kind); }
  /** Pixels of a drag. */
  spin(dx: number): void { this.aim = null; this.yaw += dx * 0.011; this.yawV = clamp(this.yawV * 0.4 + dx * 0.25, -9, 9); this.hold = 2.6; }

  update(dt: number): void {
    if (this.next && (this.wait -= dt) <= 0) this.wear();
    this.t += dt; this.look.uT.value += dt; this.popLook.uT.value += dt;
    // turning: to the best side of a new thing first, then slowly round, a little faster past the back
    if (this.aim !== null) { const d = wrap(this.aim - this.yaw); this.yaw += d * (1 - Math.exp(-dt * 7)); if (Math.abs(d) < 0.01) this.aim = null; }
    else { this.yaw += this.yawV * dt; this.yawV = damp(this.yawV, 0, 3.2, dt); }
    this.hold -= dt; const calm = this.shot === 'trail' || this.shot === 'board';
    if (this.hold <= 0 && this.aim === null) this.yaw += calm ? Math.cos(this.t * 0.7) * 0.22 * dt : dt * (0.42 + 0.5 * (0.5 - 0.5 * Math.cos(this.yaw))) * clamp(-this.hold, 0, 1);
    this.turner.rotation.y = this.yaw;

    this.popT = Math.min(1, this.popT + dt / 0.55); const k = this.popT, back = 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2; this.rider.scale.setScalar(k < 1 ? 0.80 + 0.20 * back : 1);
    if ((this.pop.visible = k < 1)) { const e = 1 - (1 - k) ** 3; this.pop.scale.set(0.6 + 1.25 * e, 0.4 + 1.1 * e, 0.6 + 1.25 * e); this.popLook.uGlow.value = 2 * (1 - k); this.popLook.uGhost.value = k * 1.4; }
    this.outfit?.flash(Math.max(0, 1 - k * 3.4) * 0.8);

    if (this.kind === 'weapon' && this.anim && (this.swingIn -= dt) <= 0) this.swing();
    if (this.sound && (this.sound.at -= dt) <= 0) { this.app.audio.sfx(this.sound.name, { volume: 0.55 }); this.sound = null; }
    const ride = this.shot === 'board' && this.board; this.rider.position.y = ride ? 0.42 + Math.sin(this.t * 1.9) * 0.06 : 0; this.rider.rotation.z = ride ? Math.sin(this.t * 1.3) * 0.045 : 0;
    this.anim?.update(dt); if (dt > 0) { this.stage.updateMatrixWorld(); this.outfit?.update(dt); } this.board?.update?.(dt);
    this.place(dt);
  }

  dispose(): void {
    if (this.gone) return; this.gone = true; this.boardAsk++; this.undress(); this.dropBoard();
    for (const g of this.trails.values()) g.dispose(); for (const x of this.trash) x.dispose(); this.scene.clear(); this.stage.clear();
  }

  // ------------------------------------------------------------------------------------------------------------------ inside

  /** Heroes with wings need a wider picture. */
  private get wings(): boolean { return skinById(this.now?.skin).look.accessories.includes('wings_fire'); }
  private wear(): void {
    const w = this.next!, old = this.now; this.next = null; this.now = w; const skin = `${w.skin}|${w.armour ?? 0}|${w.decorations.join()}`, weapon = w.weapon ?? 'none', first = !old;
    const changed = skin !== this.worn || weapon !== this.held || (this.kind === 'board' && w.board !== this.boardId);
    if (skin !== this.worn) {
      this.undress(); this.worn = skin; const o = dress(this.app.assets, { skin: w.skin, decorations: w.decorations, armour: w.armour });
      this.outfit = o; this.anim = new Animator(o.model, this.app.assets.clips(rigOf(o.hero))); this.rider.add(o.model); this.held = '';
      const trail = w.decorations.find((id) => id in TRAIL_SHOW); if (trail) { let g = this.trails.get(trail); if (!g) { const s = new Sculpt(); TRAIL_SHOW[trail](s); this.trails.set(trail, (g = s.bake('air')!)); } this.trail.geometry = g; }
      this.trail.userData.id = trail ?? '';
    }
    if (weapon !== this.held || !this.hand) { this.hand?.removeFromParent(); this.held = weapon; this.hand = weaponModel(this.app.assets, weapon); if (this.hand) this.outfit!.model.getObjectByName('handslotr')!.add(this.hand); this.swingIn = 0.15; this.swings = 0; }
    if (w.board !== this.boardId) void this.fetchBoard(w.board ?? '');
    this.frame(w, changed, old);
    if (changed) { this.popT = first ? 1 : 0; if (!first && this.kind === 'skin') this.anim?.once('Cheering', { seconds: 1.5 }); else if (!first && this.kind === 'armour') this.anim?.once('Melee_Block', { seconds: 0.9, hold: 0.3 }); else if (!first && this.kind === 'decoration' && this.shot !== 'trail') this.anim?.once(this.shot === 'hat' ? 'Waving' : 'Interact', { seconds: this.shot === 'hat' ? 1.8 : 1.1 }); }
  }
  /** Chooses the picture for what is being looked at. */
  private frame(w: Look | null, fresh: boolean, old?: Look | null): void {
    let shot: keyof typeof SHOTS = this.kind;
    if (this.kind === 'decoration' && w) { // the piece that has just changed decides; otherwise the most visible one
      const d = w.decorations.find((id) => old && !old.decorations.includes(id)) ?? w.decorations.find((id) => decorById(id)?.slot === 'hat') ?? w.decorations[0], slot = decorById(d)?.slot; shot = slot === 'hat' ? 'hat' : slot === 'trail' ? 'trail' : 'decoration';
    }
    if (shot === 'board' && !this.board) shot = 'skin';
    const same = shot === this.shot; this.shot = shot; if (fresh || !same) { this.aim = SHOTS[shot].yaw; this.yawV = 0; this.hold = shot === 'weapon' ? 3.2 : 1.8; }
    this.trail.visible = shot === 'trail' && !!this.trail.userData.id; if (this.hand) this.hand.visible = this.kind === 'weapon'; if (this.board) this.board.object.visible = shot === 'board';
    this.anim?.loop(shot === 'trail' ? 'Running_A' : shot === 'board' ? 'Melee_2H_Idle' : this.kind === 'weapon' && w?.weapon && w.weapon !== 'none' ? 'Melee_2H_Idle' : this.kind === 'weapon' ? 'Melee_Unarmed_Idle' : 'Idle_A', 0.18);
  }
  private swing(): void {
    const list = MOVES[weaponById(this.held).class], m = list[this.swings++ % list.length]; this.anim!.once(m.clip, { seconds: m.seconds, hold: 0.1 }); this.sound = { at: m.seconds * m.hit * 0.7, name: m.sfx }; this.swingIn = this.swings < 2 ? m.seconds + 0.5 : 5.5;
  }
  private async fetchBoard(id: string): Promise<void> {
    this.boardId = id; const ask = ++this.boardAsk, load = boards['./boards.ts']; if (!load || !id) return;
    try {
      const made = (await load()).makeBoard?.(id) as (THREE.Object3D & Partial<BoardThing>) | { object?: THREE.Object3D; model?: THREE.Object3D; root?: THREE.Object3D; update?(dt: number): void; dispose?(): void } | undefined; if (!made) return;
      const object = (made as THREE.Object3D).isObject3D ? (made as THREE.Object3D) : ((made as BoardThing).object ?? (made as { model?: THREE.Object3D }).model ?? (made as { root?: THREE.Object3D }).root), t = made as Partial<BoardThing>; if (!object) return;
      if (ask !== this.boardAsk || this.gone) { t.dispose?.(); return; } // somebody has already looked at the next one
      this.dropBoard(); this.board = { object, update: t.update?.bind(made), dispose: t.dispose?.bind(made) }; this.rider.add(object); this.frame(this.now, this.kind === 'board'); if (this.kind === 'board') this.popT = 0;
    } catch (e) { console.warn('showroom: no board', id, e); }
  }
  private dropBoard(): void { this.board?.object.removeFromParent(); this.board?.dispose?.(); this.board = null; }
  private undress(): void { this.hand?.removeFromParent(); this.hand = null; this.anim?.mixer.stopAllAction(); this.anim = null; this.outfit?.model.removeFromParent(); this.outfit?.dispose(); this.outfit = null; }

  /** The camera keeps the whole thing in the picture, whatever shape the free part of the window has. */
  private place(dt: number): void {
    const s = SHOTS[this.shot], tan = Math.tan((FOV * Math.PI) / 360), aspect = clamp(this.camera.aspect, 0.3, 3), d = Math.max(s.h / 2 / tan, (this.shot === 'skin' && this.wings ? 4.7 : s.w) / 2 / (tan * aspect)) + 0.6, c = this.cam;
    if (!this.placed) { this.placed = true; c.y = s.y; c.d = d * 1.12; } c.y = damp(c.y, s.y, 5, dt); c.d = damp(c.d, d, 4, dt);
    this.camera.position.set(FAR.x + Math.sin(this.t * 0.23) * 0.12, FAR.y + c.y + c.d * 0.09, FAR.z + c.d); this.camera.lookAt(FAR.x, FAR.y + c.y - 0.04, FAR.z);
  }
  /** Something for metal and glass to reflect: a warm window, a cold strip, hot ground. */
  private studio(): THREE.Texture {
    const s = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), mats: THREE.Material[] = [], add = (c: string, k: number, p: V3, z: V3, side: THREE.Side = THREE.FrontSide): void => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side }), b = new THREE.Mesh(box, m); mats.push(m); b.position.set(...p); b.scale.set(...z); s.add(b); };
    add('#2a2230', 1, [0, 0, 0], [20, 12, 20], THREE.BackSide); add('#ffe0b4', 9, [-6, 3.5, 6], [5, 4, 0.2]); add('#ffd0a0', 3, [5, 1.5, 8], [2, 4, 0.2]); add('#7fb0ff', 7, [6, 2.5, -7], [6, 3, 0.2]); add('#6f9cf0', 4, [-8, 2, -4], [0.2, 5, 4]); add('#ff6a1e', 1.6, [0, -5.6, 0], [14, 0.2, 14]); add('#c8d4ff', 2.2, [0, 5.8, 0], [7, 0.2, 5]);
    const g = new THREE.PMREMGenerator(this.app.engine.renderer), rt = g.fromScene(s, 0.03); g.dispose(); box.dispose(); for (const m of mats) m.dispose(); this.trash.push(rt); return rt.texture;
  }
}

const wrap = (a: number): number => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

/** Dark air over the crater: ember light low behind the hero, deep blue above, slow smoke. */
const SKY = /* glsl */`
uniform float uT; varying vec3 vD;
float h2(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 d = normalize(vD); vec2 q = vec2(atan(d.x, -d.z), d.y); float smoke = ns(q * vec2(2.6, 5.0) + vec2(uT * 0.03, -uT * 0.05)) * 0.6 + ns(q * vec2(6.0, 11.0) - vec2(uT * 0.05, uT * 0.09)) * 0.4;
  vec3 c = mix(vec3(0.020, 0.014, 0.018), vec3(0.006, 0.010, 0.022), smoothstep(-0.05, 0.35, d.y));
  float g = exp(-q.x * q.x * 4.0) * exp(-abs(d.y + 0.05) * 9.0); c += vec3(0.26, 0.062, 0.016) * g * (0.45 + 0.8 * smoke); c += vec3(0.014, 0.022, 0.044) * smoothstep(0.45, 0.9, smoke) * smoothstep(0.0, 0.3, d.y);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Podium, lava pool, columns and drifting embers, all in two draw calls. */
function crater(s: Sculpt): void {
  const stone: Paint = { c: '#5e5557', d: '#2c2628', rough: 0.8, crease: 20 }, dark: Paint = { c: '#3d3739', d: '#1c1819', rough: 0.9, crease: 16 }, hot: Paint = { c: '#ffb03a', d: '#ff5a10', glow: 2.6, beat: 'cracks', rough: 0.6 }, gold: Paint = { c: '#ffd884', d: '#b8702a', rough: 0.25, metal: 0.65 };
  s.lathe([[2.62, -1.2], [2.62, -0.52], [2.50, -0.42], [2.06, -0.42], [2.02, -0.40]], dark, { seg: 12 }); s.lathe([[1.94, -0.46], [1.94, -0.12], [1.86, -0.045], [1.40, -0.045]], stone, { seg: 12 }); s.lathe([[1.42, -0.06], [1.42, -0.012], [1.38, 0], [0.001, 0]], { ...stone, c: '#4d4649', d: '#4d4649' }, { seg: 36 });
  s.at().loft(circle(1.99, 36, -0.40), () => 0.055, hot, { sides: 5, closed: true }); s.loft(circle(1.44, 40, -0.035), () => 0.028, gold, { sides: 5, closed: true });
  for (let i = 0; i < 12; i++) { const a = i * 30 + 15, p = around(a, -0.044, 1.655); s.at(p[0], p[1], p[2], -Math.PI / 2, 0, 0); s.at(p[0], p[1], p[2], 0, (a * Math.PI) / 180, 0).hull([[-0.10, 0, -0.10], [0.10, 0, -0.10], [0.13, 0, 0.10], [-0.13, 0, 0.10], [-0.08, 0.018, -0.08], [0.08, 0.018, -0.08], [0.11, 0.018, 0.08], [-0.11, 0.018, 0.08]], i % 3 ? { ...dark, c: '#2e292c' } : { ...hot, glow: 1.8, beat: 'breathe', phase: i / 12 }); }
  // the pool: brightest near the podium (`t` runs from the far edge inwards)
  s.at().lathe([[2.55, -1.02], [3.4, -1.04], [4.6, -1.06], [6.5, -1.08], [22, -1.1]], { c: '#0a0505', d: '#c2410c', by: 't', glow: 0, glowTo: 1.1, beat: 'cracks', rough: 1, crease: 60 }, { seg: 28 });
  const r = seeded(77); for (let i = 0; i < 17; i++) { const a = r() * Math.PI * 2, q = 3.0 + r() * 4.5, k = 0.22 + r() * 0.34; s.at(Math.sin(a) * q, -1.0, Math.cos(a) * q * (Math.cos(a) > 0 ? 0.62 : 1), 0, r() * 3).rock(k * 1.5, k * 0.45, k * 1.2, 200 + i, { ...dark, crease: 14 }, 13); }
  for (const [x, z, k] of [[-2.55, -1.35, 0.40], [2.6, -1.2, 0.46], [2.2, 1.75, 0.27], [-2.35, 1.6, 0.30]] as const) { s.at(x, -0.72 + k * 0.4, z); hotRock(s, k, k * 0.9, k, Math.round(k * 100), '#8d827c', '#ff7a1a', 2.2, 11); }
  // organ pipes of basalt behind, higher towards the sides, so the hero stands in a gate
  for (let i = 0; i < 34; i++) { const a = ((i / 33) * 2 - 1) * 1.75, side = Math.abs(a) / 1.75, q = 6.4 + r() * 2.8 + (1 - side) * 1.6, h = 0.5 + side * 4.6 + r() * 1.5, w = 0.44 + r() * 0.26; s.at(Math.sin(a) * q, -1.15, -Math.cos(a) * q, (r() - 0.5) * 0.06, r() * 2, (r() - 0.5) * 0.06).lathe([[w, 0], [w, h], [w * 0.84, h + 0.10], [0.001, h + 0.12]], { c: '#232128', d: '#160c0c', rough: 0.85, crease: 14 }, { seg: 6 }); }
  for (let i = 0; i < 34; i++) { const a = r() * Math.PI * 2, q = 2.2 + r() * 3.4; s.at().mote('mote', [Math.sin(a) * q, -0.9 + r() * 0.6, Math.cos(a) * q * (Math.cos(a) > 0 ? 0.55 : 1)], [(r() - 0.5) * 1.3, 2.6 + r() * 2.2, (r() - 0.5) * 1.3], 0.018 + r() * 0.020, r() > 0.4 ? '#ff9a3a' : '#ffc46a', 0.10 + r() * 0.10, r()); }
}
