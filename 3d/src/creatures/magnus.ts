// «Магнус» — the lava giant, and his separate hands. Load once with loadMagnus(), then createMagnus() / createMagnusHand() are synchronous.
import * as THREE from 'three';
import { clamp, damp, lerp, wrapAngle, smooth } from '../core/math';
import { loadCreatureFile, loadTexture, type CreatureFile } from './load';
import { coreMaterial, magnusEyeMaterial, magnusUniforms, rockMaterial, type MagnusTextures, type MagnusUniforms } from './magnus-materials';
import { fall, hump, Limb, PoseMixer, ramp, Rig, ring, snapIn, Spring, turn, wobble, worldRotation, type HitSphere } from './rig';

/** Loops. `rise` turns into idle. */
export type MagnusBase = 'hidden' | 'rise' | 'idle' | 'look' | 'frozen' | 'defeated' | 'sleep';
/** Played once over the loop. */
export type MagnusAction = 'roar' | 'slam' | 'sweep' | 'throw' | 'inhale' | 'sneeze' | 'hurt' | 'laugh' | 'surprised' | 'clap';
export type MagnusState = MagnusBase | MagnusAction;
export type MagnusEvent = 'rise' | 'splash' | 'roar' | 'windup' | 'slam' | 'sweep' | 'scoop' | 'throw' | 'inhaleStart' | 'inhaleEnd' | 'sniff' | 'sneeze' | 'hurt' | 'laugh' | 'surprised' | 'crack' | 'snore' | 'defeated' | 'clap' | 'actionEnd';
export interface MagnusPlayOptions {
  /** +1 his left hand (at +X), -1 his right. */
  side?: 1 | -1;
  /** World point for slam (where the fist lands) or throw (where he looks). */
  at?: THREE.Vector3;
  /** Length of `inhale`, default 2.2 s. */
  seconds?: number;
  blend?: number;
}
export interface MagnusOptions {
  shadows?: boolean; mood?: number;
  patch?: (m: THREE.Material) => void;
  onEvent?: (e: MagnusEvent, at: THREE.Vector3) => void;
}
/** Seconds from play() to the hit, and the total. Wind-ups are held long enough to read. */
export const MAGNUS_TIMING = {
  rise: { hit: 1.2, total: 3.6 }, roar: { hit: 0.95, total: 3.4 }, slam: { hit: 1.15, total: 2.6 }, sweep: { hit: 1.15, total: 2.8 }, throw: { hit: 1.75, total: 2.9 },
  inhale: { hit: 0.7, total: 0.7 + 0.8 }, sneeze: { hit: 1.55, total: 2.9 }, hurt: { hit: 0, total: 1.1 }, laugh: { hit: 0.25, total: 2.6 }, surprised: { hit: 0.1, total: 1.5 }, clap: { hit: 2.1, total: 3.3 },
} as const;

let file: CreatureFile | null = null, handFile: CreatureFile | null = null, tex: MagnusTextures | null = null, loading: Promise<void> | null = null;
export function loadMagnus(): Promise<void> {
  loading ??= (async () => {
    const [a, b, rock, lava] = await Promise.all([loadCreatureFile('magnus'), loadCreatureFile('hand'), loadTexture('magnus_rock.webp', false, true), loadTexture('magnus_lava.webp', false, true)]);
    file = a; handFile = b; tex = { rock, lava };
  })();
  return loading;
}

const enum P {
  y, z, waistPitch, waistYaw, waistRoll, chestPitch, chestYaw, chestRoll, headPitch, headYaw, headRoll, headZ, jaw, jawSide,
  browL, browR, browTilt, lidTL, lidTR, lidBL, lidBR, lidTilt, pupil,
  // wrists: offset from the rest place; hand turn; fist 0..1; spread
  hlX, hlY, hlZ, hlP, hlY2, hlR, hlF, hlS, hrX, hrY, hrZ, hrP, hrY2, hrR, hrF, hrS,
  puff, heat, furnace, look, drum, bubble, count,
}
const HANDS = [P.hlX, P.hrX];
const REST_W = new THREE.Vector3(29, 9, 13.5);

/** Teardrops of lava. One instanced draw, no allocation. */
class Drips {
  readonly mesh: THREE.InstancedMesh;
  private readonly p: Float32Array; private readonly m = new THREE.Matrix4();
  constructor(private readonly n: number, private readonly size: number, mat: THREE.Material) {
    const g = new THREE.SphereGeometry(1, 8, 6), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const y = a.getY(i); if (y > 0) { a.setY(i, y * 2.4); const k = 1 - y * 0.75; a.setX(i, a.getX(i) * k); a.setZ(i, a.getZ(i) * k); } }
    this.mesh = new THREE.InstancedMesh(g, mat, n); this.mesh.frustumCulled = false; this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.p = new Float32Array(n * 5);                       // x y z v wait
    for (let i = 0; i < n; i++) { this.p[i * 5 + 4] = i * 0.31; this.p[i * 5 + 1] = -999; }
  }
  /** from(i, out) gives the anchor of drop i in the mesh's own space. */
  update(dt: number, floor: number, rate: number, from: (i: number, out: THREE.Vector3) => void): void {
    const { p, m } = this;
    for (let i = 0; i < this.n; i++) {
      const o = i * 5; let s = 0;
      if (p[o + 4] > 0) {
        p[o + 4] -= dt * rate;
        const k = 1 - p[o + 4] / 0.7;                       // swells on the lip before it lets go
        from(i, tD); p[o] = tD.x; p[o + 1] = tD.y; p[o + 2] = tD.z; p[o + 3] = 0; s = k > 0 ? k * this.size : 0;
      } else {
        p[o + 3] += 26 * dt; p[o + 1] -= p[o + 3] * dt; s = this.size;
        if (p[o + 1] < floor) p[o + 4] = 0.8 + ((i * 7919) % 13) * 0.13;
      }
      const st = 1 + Math.min(p[o + 3] * 0.03, 0.8);
      m.makeScale(s / Math.sqrt(st), s * st, s / Math.sqrt(st)); m.setPosition(p[o], p[o + 1], p[o + 2]);
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const tD = new THREE.Vector3();

export class Magnus {
  /** Stands on the lava surface: put it where the lake is, facing +Z. Use setLevel for height. */
  readonly root = new THREE.Group();
  readonly mouth: THREE.Object3D; readonly nose: THREE.Object3D; readonly crater: THREE.Object3D; readonly palms: [THREE.Object3D, THREE.Object3D];
  /** head, mouth, chest, handL, handR — world space, refreshed by update(). */
  readonly hitSpheres: readonly HitSphere[];
  /** The stone he is holding during `throw`; hide it and spawn a projectile on the `throw` event. */
  readonly boulder: THREE.Mesh;
  /** Lava bubble that swells on his nose while he snores. */
  readonly bubble: THREE.Mesh;
  onEvent: ((e: MagnusEvent, at: THREE.Vector3) => void) | null;
  readonly uniforms: MagnusUniforms;
  readonly rig: Rig;
  readonly meshes: THREE.Object3D[];
  /** 0 calm … 1 furious: cracks, glow, brows, breathing. */
  mood = 0.35;
  base: MagnusBase = 'idle'; action: MagnusAction | null = null; baseTime = 0; actionTime = 0;

  private readonly p = new Float32Array(P.count); private readonly mix = new PoseMixer(P.count);
  private readonly B: Record<string, THREE.Bone>;
  private readonly arms: Limb[]; private readonly hands: { hand: THREE.Bone; fingers: THREE.Bone[][]; thumb: THREE.Bone[]; s: number }[];
  private readonly face: { brow: THREE.Bone; browPos: THREE.Vector3; t: THREE.Bone; b: THREE.Bone; s: number }[];
  private readonly spheres: { bone: THREE.Bone; off: THREE.Vector3; s: HitSphere; r: number }[] = [];
  private readonly drips: Drips;
  private readonly headRest: THREE.Vector3;
  private time = 0; private fired = 0; private baseFired = 0; private side: 1 | -1 = 1; private seconds = 2.2; private readonly at = new THREE.Vector3(); private hasAt = false;
  private moodS = 0.35; private frozen = 0; private flashV = 0; private lastSnore = 0;
  private readonly lookPoint = new THREE.Vector3(); private hasLook = false;
  private readonly lookY = new Spring(22, 8); private readonly lookP = new Spring(22, 8); private gazeX = 0; private gazeY = 0;
  private blinkIn = 2; private blinkT = 9; private dart = 0; private dartIn = 1; private seed = 5;
  private readonly bodySway = new Spring(18, 5); private readonly headLag = new Spring(30, 6);

  /** 0..1 a white crust of frost while he is still awake; `frozen` is the end of it. */
  chill = 0; private chillS = 0; /** 0..1 eyelids heavy with sleep. */ drowse = 0;
  private readonly offers = [{ on: false, k: 0, x: 0, y: 0, z: 0, up: true }, { on: false, k: 0, x: 0, y: 0, z: 0, up: true }];
  /** Hold a hand (0 left, 1 right) at a place in his own space, palm up like a tray; null lets it go. Safe to call every step. */
  offer(i: 0 | 1, at: THREE.Vector3Like | null): void { const o = this.offers[i]; o.on = at !== null; if (at) { o.x = at.x; o.y = at.y; o.z = at.z; } }

  constructor(f: CreatureFile, t: MagnusTextures, o: MagnusOptions) {
    this.root.name = 'magnus'; this.onEvent = o.onEvent ?? null; this.mood = this.moodS = o.mood ?? 0.35;
    const rig = this.rig = new Rig(f, this.root), u = this.uniforms = magnusUniforms(t);
    const rock = rockMaterial(u), core = coreMaterial(u), eye = magnusEyeMaterial(u);
    o.patch?.(rock);
    const mr = rig.mesh(f.geometry.rock, rock, this.root, 58, 34), mc = rig.mesh(f.geometry.core, core, this.root, 58, 34), me = rig.mesh(f.geometry.eye, eye, this.root, 58, 34);
    mr.castShadow = mr.receiveShadow = o.shadows !== false;
    const dripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.95, 0.12) });
    this.drips = new Drips(14, 0.62, dripMat); this.root.add(this.drips.mesh);
    this.boulder = new THREE.Mesh(boulderGeometry(5.2), rock);
    this.boulder.visible = false; this.boulder.castShadow = true;
    this.bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14).translate(0, 0, 0.9), new THREE.MeshStandardMaterial({ color: 0xff8a2a, emissive: 0xff5a10, emissiveIntensity: 0.9, roughness: 0.08, transparent: true, opacity: 0.55, depthWrite: false }));
    this.bubble.visible = false;
    this.meshes = [mr, mc, me, this.drips.mesh, this.boulder, this.bubble];
    const B = this.B = Object.fromEntries(rig.bones.map((b) => [b.name, b]));
    this.headRest = B.head.position.clone();
    this.arms = [1, -1].map((s) => { const c = s > 0 ? 'L' : 'R'; return new Limb(B[`armU${c}`], B[`armF${c}`], B[`${c}hand`].position); });
    this.hands = [1, -1].map((s) => { const c = s > 0 ? 'L' : 'R'; return { hand: B[`${c}hand`], fingers: [0, 1, 2].map((i) => [B[`${c}f${i}a`], B[`${c}f${i}b`]]), thumb: [B[`${c}ta`], B[`${c}tb`]], s }; });
    this.face = [1, -1].map((s) => { const c = s > 0 ? 'L' : 'R'; return { brow: B[`brow${c}`], browPos: B[`brow${c}`].position.clone(), t: B[`lidT${c}`], b: B[`lidB${c}`], s }; });
    const so = f.rig.sockets;
    this.mouth = rig.socket('mouth', 'head', so.mouth); this.nose = rig.socket('nose', 'head', so.nose); this.crater = rig.socket('crater', 'head', so.crater); this.nose.add(this.bubble);
    this.palms = [rig.socket('palmL', 'Lhand', so.palmL), rig.socket('palmR', 'Rhand', so.palmR)];
    const sp = (name: string, bone: string, x: number, y: number, z: number, r: number): void => { this.spheres.push({ bone: B[bone], off: new THREE.Vector3(x, y, z), r, s: { name, position: new THREE.Vector3(), radius: r } }); };
    sp('head', 'head', 0, 10, 3, 11); sp('mouth', 'jaw', 0, -1, 9, 5.5); sp('chest', 'chest', 0, 9, 1, 16); sp('handL', 'Lhand', 0, 0, 5.5, 6.5); sp('handR', 'Rhand', 0, 0, 5.5, 6.5);
    this.hitSpheres = this.spheres.map((s) => s.s);
    this.update(1 / 60);
  }

  /** Height of the lava he sits in, world units. */
  setLevel(y: number): void { this.root.position.y = y; }
  lookAt(p: THREE.Vector3 | null): void { this.hasLook = p !== null; if (p) this.lookPoint.copy(p); }
  flash(power = 1): void { this.flashV = power; }

  play(state: MagnusState, o: MagnusPlayOptions = {}): void {
    switch (state) {
      case 'roar': case 'slam': case 'sweep': case 'throw': case 'inhale': case 'sneeze': case 'hurt': case 'laugh': case 'surprised': case 'clap':
        this.mix.start(o.blend ?? (state === 'hurt' || state === 'surprised' ? 0.12 : 0.35));
        this.action = state; this.actionTime = 0; this.fired = 0; this.side = o.side ?? 1; this.seconds = o.seconds ?? 2.2; this.boulder.visible = false;
        this.hasAt = o.at !== undefined; if (o.at) this.at.copy(o.at);
        break;
      default:
        if (state === this.base) return;
        if (this.base === 'frozen') this.emit('crack', this.B.chest);
        this.mix.start(o.blend ?? (state === 'frozen' ? 0.25 : state === 'rise' || state === 'hidden' ? 0.001 : state === 'idle' ? 0.8 : 1.1));
        this.base = state; this.baseTime = 0; this.baseFired = 0;
        if (state === 'frozen' || state === 'defeated' || state === 'rise') { this.action = null; this.boulder.visible = false; }
    }
  }
  stopAction(): void { if (this.action) { this.action = null; this.boulder.visible = false; this.mix.start(0.5); this.emit('actionEnd', this.root); } }
  /** Also frees what a mode hung on the sockets. */
  dispose(): void { this.root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || (this.meshes as readonly THREE.Object3D[]).includes(m)) return; if (!m.geometry.userData.shared) m.geometry.dispose(); for (const q of Array.isArray(m.material) ? m.material : [m.material]) if (!q.userData.shared) q.dispose(); }); for (const m of this.meshes) { const k = m as THREE.Mesh; (k.material as THREE.Material).dispose(); } this.drips.mesh.geometry.dispose(); this.drips.mesh.dispose(); this.boulder.geometry.dispose(); this.bubble.geometry.dispose(); this.rig.skeleton.dispose(); this.root.removeFromParent(); }

  private emit(e: MagnusEvent, at: THREE.Object3D): void { if (this.onEvent) { tE.setFromMatrixPosition(at.matrixWorld); this.onEvent(e, tE); } }
  private once(bit: number, e: MagnusEvent, at: THREE.Object3D): void { if (!(this.fired & bit)) { this.fired |= bit; this.emit(e, at); } }
  private rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  update(dt: number): void {
    dt = Math.min(dt, 0.05); if (dt <= 0) return;
    if (this.base !== 'frozen') this.time += dt;
    this.baseTime += dt; this.moodS = damp(this.moodS, this.mood, 3, dt);
    this.p.fill(0);
    this.poseBase();
    if (this.action) { this.actionTime += dt; this.poseAction(); }
    this.solve(this.mix.apply(this.p, dt), dt);
  }

  private poseBase(): void {
    const p = this.p, t = this.baseTime, T = this.time, m = this.moodS;
    const b = Math.sin(T * (0.95 + 0.7 * m)), b2 = Math.sin(T * (0.95 + 0.7 * m) - 0.7);
    // heavy, slow breathing: chest first, shoulders and hands follow
    p[P.y] = 0.5 * Math.sin(T * 0.5); p[P.chestPitch] = 0.025 * b; p[P.headPitch] = -0.03 * b2; p[P.waistYaw] = 0.05 * wobble(T * 0.35, 1); p[P.waistRoll] = 0.025 * wobble(T * 0.3, 5); p[P.puff] = 0.12 + 0.14 * b + 0.15 * m;
    p[P.headYaw] = 0.12 * wobble(T * 0.31, 3); p[P.headRoll] = 0.05 * wobble(T * 0.27, 6);
    p[P.jaw] = 0.07 + 0.045 * b2; p[P.heat] = 1; p[P.look] = 1; p[P.pupil] = 0.55 - 0.3 * m;
    p[P.browL] = lerp(0.35, -0.75, m); p[P.browR] = lerp(0.05, -0.75, m); p[P.browTilt] = lerp(-0.05, 0.75, m);
    p[P.lidTL] = lerp(0.26, 0.30, m); p[P.lidTR] = lerp(0.36, 0.30, m); p[P.lidBL] = p[P.lidBR] = lerp(0.10, 0.34, m); p[P.lidTilt] = lerp(-0.05, 0.40, m);
    p[P.furnace] = 0.05 + 0.25 * m;
    p[P.hlY] = 0.7 * b2 + 0.4 * Math.sin(T * 0.7); p[P.hrY] = 0.7 * b2 + 0.4 * Math.sin(T * 0.7 + 1.9); p[P.hlP] = 0.05 * b2; p[P.hrP] = -0.05 * b2; p[P.hlF] = p[P.hrF] = 0.16;
    switch (this.base) {
      case 'idle': { p[P.drum] = hump(T % 9, 3.5, 3.9, 6.2, 6.7) * (1 - m * 0.7); break; }
      case 'hidden': p[P.y] = -92; p[P.look] = 0; break;
      case 'look': {
        // leans in, one brow up, one eye squinting, like someone reading small print
        p[P.waistPitch] = -0.20; p[P.chestPitch] -= 0.14; p[P.headPitch] += 0.20; p[P.headRoll] += 0.20 + 0.04 * Math.sin(T * 0.9); p[P.headZ] = 1.2; p[P.browL] = 0.95; p[P.browR] = -0.75; p[P.browTilt] = 0.05; p[P.lidTL] = 0.02; p[P.lidTR] = 0.52; p[P.lidBR] = 0.45; p[P.jaw] = 0.16; p[P.jawSide] = 0.05; p[P.pupil] = 0.4;
        p[P.hrX] = 7; p[P.hrY] += 2; p[P.hrZ] = 5; p[P.hrY2] = -0.3; break;
      }
      case 'rise': {
        const R = MAGNUS_TIMING.rise, h = ramp(t, 0, 0.5), haul = ramp(t, 0.75, 1.9), over = ring(t, 1.75, 5.5, 2.6), shake = hump(t, 2.15, 2.3, 2.75, 3.0) * Math.sin(t * 34);
        p[P.y] = -66 + 66 * haul + 4.5 * over; p[P.waistPitch] = -0.42 * (1 - haul) - 0.10 * over; p[P.chestPitch] += -0.25 * (1 - ramp(t, 1.1, 2.2)); p[P.headPitch] += -0.45 * (1 - ramp(t, 1.4, 2.2)) + 0.18 * over;
        // the hands come first and take hold of the surface, the body follows
        for (let i = 0; i < 2; i++) { const c = HANDS[i], g = 1 - haul; p[c] = (i ? 1 : -1) * 9 * g; p[c + 1] = 66 * g + lerp(-34, -6 * g, h) + 5 * hump(t, 0.05, 0.42, 0.5, 0.75) * g; p[c + 2] = -9 * g; p[c + 3] = 0.75 * hump(t, 0.05, 0.35, 0.5, 0.75); p[c + 6] = 0.1 + 0.55 * hump(t, 0.6, 0.85, 1.7, 2.3); }
        p[P.headYaw] += 0.12 * shake; p[P.headRoll] += 0.10 * shake; p[P.puff] += 0.9 * hump(t, 1.5, 1.8, 2.0, 2.9) + 0.3 * Math.abs(shake); p[P.jaw] = 0.08 + 0.30 * hump(t, 1.6, 1.9, 2.1, 2.6);
        p[P.lidTL] = p[P.lidTR] = lerp(0.95, p[P.lidTL], ramp(t, 2.9, 3.2)); p[P.lidBL] = p[P.lidBR] = lerp(0.5, p[P.lidBL], ramp(t, 2.9, 3.2)); p[P.look] = ramp(t, 2.9, 3.4); p[P.furnace] += 0.8 * hump(t, 1.4, 1.8, 2.1, 2.8);
        if (t > 0.1 && !(this.baseFired & 1)) { this.baseFired |= 1; this.emit('rise', this.root); }
        if (t > R.hit && !(this.baseFired & 2)) { this.baseFired |= 2; this.emit('splash', this.root); }
        if (t > R.total) this.play('idle', { blend: 0.6 });
        break;
      }
      case 'frozen': {
        // caught mid-sentence: everything stops, only a tiny shiver
        const sh = Math.sin(t * 47) * 0.004 + Math.sin(t * 31) * 0.003;
        p[P.waistYaw] = 0.12 + sh; p[P.chestPitch] = 0.05; p[P.headRoll] = 0.16 + sh * 2; p[P.headYaw] = -0.15 + sh; p[P.jaw] = 0.42; p[P.browL] = 0.9; p[P.browR] = 0.75; p[P.browTilt] = -0.35; p[P.lidTL] = 0.02; p[P.lidTR] = 0.06; p[P.lidBL] = p[P.lidBR] = 0; p[P.lidTilt] = -0.1; p[P.pupil] = 0.05; p[P.look] = 0; p[P.puff] = -0.05; p[P.furnace] = 0;
        p[P.hlX] = 2; p[P.hlY] = 17; p[P.hlZ] = 2; p[P.hlP] = 1.1; p[P.hlF] = 0.05; p[P.hlS] = 1; p[P.hrX] = -2; p[P.hrY] = 13; p[P.hrZ] = 4; p[P.hrP] = 0.9; p[P.hrF] = 0.1; p[P.hrS] = 1;
        break;
      }
      case 'defeated': {
        // the fight goes out of him: a wobble, a sigh, then he sulks with his chin on the lava
        const k = ramp(t, 0.5, 2.6), wob = hump(t, 0, 0.3, 1.2, 2.2) * Math.sin(t * 5), sigh = Math.sin(T * 1.1);
        p[P.y] = -21 * k + 0.5 * sigh; p[P.waistPitch] = -0.26 * k; p[P.waistRoll] += 0.14 * wob; p[P.headRoll] += 0.24 * wob + 0.12 * k; p[P.chestPitch] = -0.10 * k + 0.02 * sigh; p[P.headPitch] = 0.10 * k + 0.02 * sigh; p[P.headYaw] = 0.05 * sigh * k;
        p[P.jaw] = 0.30 * hump(t, 0, 0.3, 1.5, 2.4) + 0.05; p[P.browL] = p[P.browR] = 0.6; p[P.browTilt] = -0.85; p[P.lidTL] = p[P.lidTR] = 0.42 * k + 0.15; p[P.lidBL] = p[P.lidBR] = 0.12; p[P.lidTilt] = -0.42; p[P.pupil] = 0.95; p[P.furnace] = 0; p[P.heat] = 0.45; p[P.puff] = 0.05 + 0.10 * sigh; p[P.look] = 0.5;
        // hands flop onto the surface either side of his face
        for (let i = 0; i < 2; i++) { const c = HANDS[i], s = i ? -1 : 1; p[c] = -6 * s * k; p[c + 1] = 13.5 * k + 0.3 * sigh; p[c + 2] = 7 * k; p[c + 6] = 0.10; p[c + 4] = -0.3 * s * k; }
        if (t > 0.5 && !(this.baseFired & 1)) { this.baseFired |= 1; this.emit('defeated', this.mouth); }
        break;
      }
      case 'sleep': {
        const z = Math.sin(T * 0.8), k = ramp(t, 0, 2.5);
        p[P.y] = -17 * k + 0.9 * z; p[P.waistPitch] = -0.22 * k; p[P.chestPitch] = (-0.10 + 0.035 * z) * k; p[P.headPitch] = (0.16 - 0.05 * z) * k; p[P.headRoll] = 0.26 * k; p[P.headYaw] = 0.12;
        p[P.lidTL] = p[P.lidTR] = 0.96; p[P.lidBL] = p[P.lidBR] = 0.45; p[P.lidTilt] = -0.12; p[P.browL] = 0.35; p[P.browR] = 0.25; p[P.browTilt] = -0.25; p[P.jaw] = 0.10 + 0.16 * Math.max(0, z); p[P.furnace] = 0.12 * Math.max(0, z); p[P.heat] = 0.25; p[P.puff] = 0.10 + 0.30 * z; p[P.look] = 0; p[P.bubble] = k * (0.5 + 0.5 * Math.sin(T * 0.8 - 1.5));
        for (let i = 0; i < 2; i++) { const c = HANDS[i], s = i ? -1 : 1; p[c] = -11 * s * k; p[c + 1] = (8.5 + 0.6 * z) * k; p[c + 2] = 4 * k; p[c + 4] = -0.75 * s * k; p[c + 6] = 0.2; }
        const c = Math.floor((T * 0.8) / (Math.PI * 2)); if (c !== this.lastSnore) { this.lastSnore = c; if (t > 2) this.emit('snore', this.mouth); }
        break;
      }
    }
  }

  private poseAction(): void {
    const p = this.p, t = this.actionTime, a = this.action!, s = this.side, T = this.time, c = s > 0 ? P.hlX : P.hrX, o = s > 0 ? P.hrX : P.hlX;
    const A = MAGNUS_TIMING[a], k = A.hit; let total: number = A.total;
    switch (a) {
      case 'roar': {
        const w = hump(t, 0, k * 0.75, k * 0.86, k + 0.05), out = snapIn(t, k - 0.08, k + 0.25) * (1 - ramp(t, 2.6, 3.3)), sh = out * Math.sin(T * 38) * 0.02;
        p[P.waistPitch] += 0.10 * w - 0.16 * out; p[P.chestPitch] += -0.12 * w + 0.22 * out + sh * 0.4; p[P.headPitch] += -0.30 * w + 0.16 * out + sh; p[P.headRoll] += 0.05 * out * Math.sin(T * 7); p[P.headYaw] += 0.10 * out * Math.sin(T * 3.1); p[P.y] += -3 * w + 2.5 * out;
        p[P.jaw] = lerp(p[P.jaw], 0.02 * w + out * (1 + 0.05 * Math.sin(T * 30)), Math.max(w, out)); p[P.browTilt] += 0.5 * (w + out); p[P.browL] -= 0.5 * (w + out); p[P.browR] -= 0.4 * (w + out); p[P.lidTL] += 0.45 * w; p[P.lidTR] += 0.45 * w; p[P.lidBL] += 0.35 * w; p[P.lidBR] += 0.35 * w; p[P.lidTilt] += 0.3 * out; p[P.pupil] -= 0.35 * out;
        p[P.puff] += -0.25 * w + 1.15 * out + 8 * Math.abs(sh); p[P.furnace] += 1.2 * out; p[P.heat] += 0.35 * out; p[P.look] *= 1 - 0.4 * out;
        for (let i = 0; i < 2; i++) { const h = HANDS[i], q = i ? -1 : 1; p[h] += q * (-4 * w + 6 * out); p[h + 1] += -1 * w + 17 * out + 30 * sh; p[h + 2] += -2 * w - 2 * out; p[h + 3] += 0.8 * out; p[h + 5] += q * 0.35 * out; p[h + 6] = lerp(p[h + 6], 0.55, w) * (1 - out) + 0.45 * out; p[h + 7] += out; }
        if (t > 0.05) this.once(1, 'inhaleStart', this.mouth); if (t > k) this.once(2, 'roar', this.mouth);
        break;
      }
      case 'slam': {
        // arm climbs, fist closes at the top, a beat of stillness, down
        const up = ramp(t, 0, k * 0.62), dn = fall(t, k * 0.82, k), back = ramp(t, k + 0.55, total), w = up * (1 - dn), st = dn * (1 - back), jolt = ring(t, k, 16, 6) , hang = hump(t, k * 0.55, k * 0.7, k * 0.8, k * 0.86);
        this.target(s, 13, 2.5, 30, tA);
        const x0 = p[c], y0 = p[c + 1], z0 = p[c + 2];
        const wx = s * 3, wy = 53 + 2 * hang, wz = -9 - 2.5 * hang, arc = Math.sin(Math.PI * dn) * 9;
        const on = Math.max(up * (1 - back), st);
        p[c] = lerp(x0, lerp(wx, tA.x, dn), on); p[c + 1] = lerp(y0, lerp(wy, tA.y, dn) + arc * 0.4, on); p[c + 2] = lerp(z0, lerp(wz, tA.z, dn) + arc, on);
        p[c + 3] = lerp(p[c + 3], 0.95 * (1 - dn) - 0.05 * dn, on); p[c + 6] = lerp(p[c + 6], 1, on); p[c + 1] += 1.5 * jolt * st;
        p[P.waistYaw] += s * (-0.26 * w + 0.30 * st); p[P.waistRoll] += s * (-0.13 * w + 0.10 * st); p[P.waistPitch] += 0.10 * w - 0.34 * st; p[P.chestPitch] += 0.10 * w - 0.22 * st - 0.04 * jolt; p[P.chestYaw] += s * (-0.16 * w + 0.14 * st); p[P.headPitch] += -0.06 * w + 0.22 * st - 0.10 * jolt; p[P.headYaw] += s * (0.16 * w - 0.12 * st); p[P.headRoll] += s * -0.08 * w; p[P.y] += -2.6 * st - 1.5 * jolt;
        p[P.jaw] += 0.14 * w + 0.45 * st * (1 - ramp(t, k + 0.2, k + 0.6)); p[P.browTilt] += 0.45 * (w + st); p[P.browL] -= 0.4 * (w + st); p[P.browR] -= 0.4 * (w + st); p[P.puff] += 0.10 * w + 0.85 * Math.max(0, jolt) + 0.2 * st; p[P.heat] += 0.4 * w; p[P.furnace] += 0.4 * (w + st); p[o + 1] += -1.5 * st; p[o + 6] = lerp(p[o + 6], 0.5, w + st); p[P.drum] = 0; p[P.look] *= 1 - 0.5 * w;
        if (t > 0.1) this.once(1, 'windup', this.palms[s > 0 ? 0 : 1]); if (t > k) this.once(2, 'slam', this.palms[s > 0 ? 0 : 1]);
        break;
      }
      case 'sweep': {
        const w0 = ramp(t, 0, k * 0.72), sw = ramp(t, k * 0.86, k + 0.55), back = ramp(t, k + 0.75, total), on = w0 * (1 - back), w = w0 * (1 - sw), st = sw * (1 - back);
        // flat hand far out to the side, then a scythe across the front
        const an = lerp(0.62, 2.55, sw), r = 32 + 4 * Math.sin(Math.PI * sw);
        p[c] = lerp(p[c], s * (19.5 + r * Math.cos(an) - REST_W.x), on);
        p[c + 1] = lerp(p[c + 1], lerp(4, -3, Math.sin(Math.PI * Math.min(1, sw * 1.2))), on); p[c + 2] = lerp(p[c + 2], r * Math.sin(an) - 13.5 - 8 * (1 - sw), on);
        p[c + 4] += on * s * lerp(0.95, -0.85, sw); p[c + 5] += on * s * lerp(0.5, 1.15, ramp(sw, 0, 0.3)) * -1; p[c + 6] = lerp(p[c + 6], 0.12, on); p[c + 7] = on * 0.4;
        p[P.waistYaw] += s * (0.42 * w - 0.55 * st); p[P.chestYaw] += s * (0.25 * w - 0.25 * st); p[P.waistRoll] += s * (0.12 * w - 0.10 * st); p[P.waistPitch] += -0.14 * on; p[P.headYaw] += s * (-0.40 * w + 0.35 * st); p[P.headPitch] += 0.08 * on; p[P.y] += -2 * on;
        p[P.jaw] += 0.10 * w + 0.32 * st; p[P.browTilt] += 0.4 * on; p[P.browL] -= 0.3 * on; p[P.browR] -= 0.3 * on; p[P.puff] += 0.25 * st; p[P.furnace] += 0.3 * on; p[P.drum] = 0;
        if (t > 0.1) this.once(1, 'windup', this.palms[s > 0 ? 0 : 1]); if (t > k) this.once(2, 'sweep', this.palms[s > 0 ? 0 : 1]);
        break;
      }
      case 'throw': {
        const dip = hump(t, 0, 0.4, 0.5, 0.95), lift = ramp(t, 0.5, 1.15), hold = hump(t, 1.0, 1.3, k * 0.86, k), go = fall(t, k * 0.88, k + 0.02), back = ramp(t, k + 0.4, total), on = ramp(t, 0, 0.3) * (1 - back), w = lift * (1 - go), st = go * (1 - back);
        const x = lerp(-4, 5, lift), y = lerp(-15, 47, lift), z = lerp(7, -10, lift) - 2 * hold;
        p[c] = lerp(p[c], s * lerp(x, -14, go), on); p[c + 1] = lerp(p[c + 1], lerp(y, 22, go) + 12 * Math.sin(Math.PI * go), on); p[c + 2] = lerp(p[c + 2], lerp(z, 17, go), on);
        p[c + 3] += on * lerp(lerp(-0.3, 1.9, lift), -0.35, go); p[c + 6] = lerp(p[c + 6], lerp(0.42, 0.05, go), on);
        p[P.waistYaw] += s * (0.12 * dip - 0.38 * w + 0.45 * st); p[P.waistRoll] += s * (0.16 * dip - 0.14 * w + 0.10 * st); p[P.waistPitch] += -0.12 * dip + 0.14 * w - 0.32 * st; p[P.chestPitch] += 0.10 * w - 0.12 * st; p[P.headYaw] += s * (0.25 * dip + 0.22 * w - 0.25 * st); p[P.headPitch] += -0.12 * dip + 0.16 * st;
        p[P.lidTR] += (s < 0 ? 0.45 : 0) * w; p[P.lidTL] += (s > 0 ? 0.45 : 0) * w; p[P.browTilt] += 0.25 * w; p[P.jaw] += 0.10 * w + 0.35 * st; p[P.jawSide] = s * 0.05 * w; p[P.furnace] += 0.3 * st; p[P.drum] = 0; p[P.look] *= 1 - 0.4 * dip;
        // the other hand points at the target
        p[o] += -s * -6 * w; p[o + 1] += 14 * w; p[o + 2] += 10 * w; p[o + 3] += 0.15 * w; p[o + 6] = lerp(p[o + 6], 0.1, w);
        if (t > 0.45) { this.once(1, 'scoop', this.palms[s > 0 ? 0 : 1]); if (!(this.fired & 2)) { this.boulder.visible = true; const q = this.palms[s > 0 ? 0 : 1]; if (this.boulder.parent !== q) q.add(this.boulder); this.boulder.position.set(0, -4.6, 0.5); } }
        if (t > k) { this.boulder.visible = false; this.once(2, 'throw', this.boulder); }
        break;
      }
      case 'inhale': {
        const e = k + this.seconds; total = e + 0.8;
        const w = hump(t, 0, k * 0.8, k, k + 0.3), on = ramp(t, k * 0.6, k + 0.35) * (1 - ramp(t, e, e + 0.45)), full = ramp(t, k, e) * (1 - ramp(t, e + 0.1, e + 0.6)), sh = on * Math.sin(T * 27) * 0.008;
        p[P.waistPitch] += -0.10 * w + 0.12 * full - 0.10 * on; p[P.chestPitch] += 0.10 * w + 0.22 * full; p[P.headPitch] += 0.10 * w - 0.10 * on + sh; p[P.headZ] = 2 * on; p[P.y] += 3.5 * full;
        p[P.jaw] = lerp(p[P.jaw], 0.78, on); p[P.browL] = lerp(p[P.browL], 0.85, on); p[P.browR] = lerp(p[P.browR], 0.85, on); p[P.browTilt] = lerp(p[P.browTilt], 0.15, on); p[P.lidTL] = lerp(p[P.lidTL], 0.40, on); p[P.lidTR] = lerp(p[P.lidTR], 0.40, on); p[P.lidBL] = lerp(p[P.lidBL], 0.42, on); p[P.lidBR] = lerp(p[P.lidBR], 0.42, on); p[P.pupil] = lerp(p[P.pupil], 0.2, on);
        p[P.puff] += -0.35 * on + 1.3 * full; p[P.furnace] += 0.5 * on + 1.0 * full; p[P.heat] += 0.6 * full; p[P.drum] = 0;
        for (let i = 0; i < 2; i++) { const h = HANDS[i], q = i ? -1 : 1; p[h] += q * 4 * on; p[h + 1] += 7 * on + 80 * sh; p[h + 2] += -5 * on; p[h + 3] += 0.45 * on; p[h + 6] = lerp(p[h + 6], 0.35, on); p[h + 7] += 0.7 * on; }
        if (t > k) this.once(2, 'inhaleStart', this.mouth); if (t > e) this.once(4, 'inhaleEnd', this.mouth);
        break;
      }
      case 'sneeze': {
        // ah… ah… CHOO, and he is as surprised as you are
        const a1 = hump(t, 0.05, 0.40, 0.48, 0.70), a2 = hump(t, 0.70, 1.25, k - 0.12, k), ch = fall(t, k - 0.10, k), rec = ramp(t, k + 0.25, k + 0.7), st = ch * (1 - rec), j = ring(t, k, 13, 5), wow = hump(t, k + 0.35, k + 0.55, total - 0.45, total);
        const aa = 0.55 * a1 + a2;
        p[P.headPitch] += 0.42 * aa - 0.55 * st - 0.12 * j; p[P.chestPitch] += 0.16 * aa - 0.24 * st; p[P.waistPitch] += 0.08 * aa - 0.20 * st; p[P.y] += 2.5 * aa - 4 * st; p[P.headRoll] += 0.06 * Math.sin(T * 24) * a2;
        p[P.jaw] = lerp(p[P.jaw], 0.5 * aa + 0.72 * st, Math.max(clamp(aa), st)); p[P.lidTL] = lerp(p[P.lidTL], 0.72 * aa + st, Math.max(clamp(aa), st)); p[P.lidTR] = lerp(p[P.lidTR], 0.55 * aa + st, Math.max(clamp(aa), st)); p[P.lidBL] += 0.35 * aa + 0.4 * st; p[P.lidBR] += 0.45 * aa + 0.4 * st; p[P.browL] += 0.9 * aa + 0.7 * wow; p[P.browR] += 0.7 * aa + 0.9 * wow; p[P.browTilt] = lerp(p[P.browTilt], -0.55, clamp(aa + wow)); p[P.lidTilt] = lerp(p[P.lidTilt], -0.3, clamp(aa));
        p[P.lidTL] = lerp(p[P.lidTL], 0, wow); p[P.lidTR] = lerp(p[P.lidTR], 0, wow); p[P.pupil] = lerp(p[P.pupil], 0.05, wow); p[P.puff] += 0.35 * aa + 1.6 * Math.max(0, j) + 0.3 * st; p[P.furnace] += 0.35 * aa + 1.2 * st; p[P.look] *= 1 - clamp(aa + st); p[P.drum] = 0;
        for (let i = 0; i < 2; i++) { const h = HANDS[i], q = i ? -1 : 1; p[h + 1] += 5 * aa - 3 * st + 5 * wow; p[h] += -q * 5 * aa; p[h + 3] += 0.5 * aa + 0.7 * wow; p[h + 6] = lerp(p[h + 6], 0.45, clamp(aa + st)); p[h + 7] += wow; }
        if (t > 0.1) this.once(1, 'sniff', this.nose); if (t > 0.75) this.once(8, 'sniff', this.nose); if (t > k) this.once(2, 'sneeze', this.nose);
        break;
      }
      case 'hurt': {
        const j = ring(t, 0, 8, 4), h = hump(t, 0, 0.06, 0.45, total), q = this.side;
        p[P.waistPitch] += 0.20 * j; p[P.waistYaw] += q * 0.22 * j; p[P.chestPitch] += 0.18 * j; p[P.headPitch] += 0.34 * j; p[P.headYaw] += q * 0.30 * j; p[P.headRoll] += q * 0.34 * j; p[P.jaw] = lerp(p[P.jaw], 0.62, h); p[P.lidTL] = lerp(p[P.lidTL], 0.92, h); p[P.lidTR] = lerp(p[P.lidTR], 0.5, h); p[P.lidBL] = lerp(p[P.lidBL], 0.6, h); p[P.lidBR] = lerp(p[P.lidBR], 0.35, h); p[P.lidTilt] = lerp(p[P.lidTilt], -0.4, h); p[P.browTilt] = lerp(p[P.browTilt], -0.7, h); p[P.browL] = lerp(p[P.browL], 0.3, h); p[P.browR] = lerp(p[P.browR], 0.8, h);
        p[P.puff] += 1.7 * h; p[P.heat] += 0.6 * h; p[P.furnace] += 0.4 * h; p[P.drum] = 0; for (let i = 0; i < 2; i++) { const n = HANDS[i]; p[n + 1] += 9 * h; p[n + 2] += -4 * h; p[n + 3] += 0.6 * h; p[n + 7] += h; }
        this.once(1, 'hurt', this.mouth);
        break;
      }
      case 'laugh': {
        const on = hump(t, 0, 0.3, total - 0.5, total), ha = Math.abs(Math.sin(t * 9.4)), b = ha * on;
        p[P.y] += 1.8 * b; p[P.chestPitch] += 0.10 * on + 0.06 * b; p[P.waistPitch] += 0.05 * on; p[P.headPitch] += 0.20 * on - 0.10 * b; p[P.headRoll] += 0.12 * Math.sin(t * 3.1) * on; p[P.jaw] = lerp(p[P.jaw], 0.34 + 0.36 * ha, on); p[P.lidTL] = lerp(p[P.lidTL], 0.46, on); p[P.lidTR] = lerp(p[P.lidTR], 0.46, on); p[P.lidBL] = lerp(p[P.lidBL], 0.72, on); p[P.lidBR] = lerp(p[P.lidBR], 0.72, on); p[P.lidTilt] = lerp(p[P.lidTilt], -0.12, on); p[P.browL] = lerp(p[P.browL], 0.85, on); p[P.browR] = lerp(p[P.browR], 0.85, on); p[P.browTilt] = lerp(p[P.browTilt], -0.15, on);
        p[P.puff] += 0.45 * b; p[P.furnace] += 0.5 * on; p[P.drum] = 0;
        // slaps the lava with one hand, holds his belly with the other
        p[c + 1] += (9 * ramp(Math.sin(t * 9.4), -0.6, 0.6) - 1) * on; p[c + 3] += 0.3 * on; p[o] += -s * -13 * on; p[o + 1] += 6 * on; p[o + 2] += 2 * on; p[o + 4] += s * 0.8 * on;
        if (t > 0.2) this.once(1, 'laugh', this.mouth);
        break;
      }
      case 'clap': {
        // arms wide open, palms to each other, long enough to fly through; then they meet
        const w = ramp(t, 0.1, 0.9), go = fall(t, k - 0.22, k), back = ramp(t, k + 0.5, total), on = w * (1 - back), j = ring(t, k, 14, 6) * go * (1 - back);
        for (let i = 0; i < 2; i++) { const h = HANDS[i], q = i ? -1 : 1; p[h] = lerp(p[h], q * (lerp(17, 5.5 - 0.6 * j, go) + 0.8 * Math.sin(t * 6) * (1 - go) - REST_W.x), on) + q * lerp(0, 24, on) * (1 - go) * 1; p[h + 1] = lerp(p[h + 1], 29, on); p[h + 2] = lerp(p[h + 2], lerp(12, 19, go), on); p[h + 3] = lerp(p[h + 3], 0.75, on); p[h + 4] = lerp(p[h + 4], -q * 0.15, on); p[h + 5] = lerp(p[h + 5], -q * 1.45, on); p[h + 6] = lerp(p[h + 6], 0.04, on); p[h + 7] = lerp(p[h + 7], 0.7, on); }
        p[P.waistPitch] += 0.06 * on - 0.18 * go * (1 - back); p[P.chestPitch] += 0.08 * w * (1 - go) - 0.10 * go * (1 - back); p[P.headPitch] += -0.06 * on; p[P.jaw] += 0.25 * on * (1 - go) + 0.4 * go * (1 - back); p[P.browL] = lerp(p[P.browL], 0.9, on * (1 - go)); p[P.browR] = lerp(p[P.browR], 0.7, on * (1 - go)); p[P.lidTL] += 0.35 * go * (1 - back); p[P.lidTR] += 0.35 * go * (1 - back); p[P.puff] += 0.9 * Math.max(0, j); p[P.drum] = 0;
        if (t > 0.3) this.once(1, 'windup', this.nose); if (t > k) this.once(2, 'clap', this.palms[0]);
        break;
      }
      case 'surprised': {
        const on = hump(t, 0, 0.12, total - 0.5, total), j = ring(t, 0, 12, 5);
        p[P.y] += 3 * j; p[P.waistPitch] += 0.10 * on; p[P.headPitch] += 0.10 * on + 0.1 * j; p[P.headZ] = -1.4 * on; p[P.jaw] = lerp(p[P.jaw], 0.5, on); p[P.browL] = lerp(p[P.browL], 1.35, on); p[P.browR] = lerp(p[P.browR], 1.2, on); p[P.browTilt] = lerp(p[P.browTilt], -0.4, on); p[P.lidTL] = lerp(p[P.lidTL], -0.05, on); p[P.lidTR] = lerp(p[P.lidTR], -0.05, on); p[P.lidBL] = lerp(p[P.lidBL], 0, on); p[P.lidBR] = lerp(p[P.lidBR], 0, on); p[P.pupil] = lerp(p[P.pupil], 0, on); p[P.puff] += 0.9 * Math.max(0, j) + 0.2 * on; p[P.drum] = 0;
        for (let i = 0; i < 2; i++) { const h = HANDS[i], q = i ? -1 : 1; p[h + 1] += 16 * on; p[h] += -q * 4 * on; p[h + 2] += -2 * on; p[h + 3] += 1.2 * on; p[h + 7] += on; p[h + 6] = lerp(p[h + 6], 0.05, on); }
        this.once(1, 'surprised', this.mouth);
        break;
      }
    }
    if (t >= total) { this.action = null; this.boulder.visible = false; this.mix.start(0.45); this.emit('actionEnd', this.root); }
  }

  /** Wrist offset (from rest, his left-hand frame mirrored) that puts the fist on `at`, or a default in front of him. */
  private target(s: number, x: number, y: number, z: number, out: THREE.Vector3): void {
    if (this.hasAt) { tB.copy(this.at); this.root.updateWorldMatrix(true, false); this.root.worldToLocal(tB); out.set(clamp(tB.x, -34, 34), clamp(tB.y, -4, 30) + 3.5, clamp(tB.z - 6, 16, 34)); } else out.set(x * s, y + 3.5, z);
    out.x -= REST_W.x * s; out.y -= REST_W.y; out.z -= REST_W.z;
  }

  private solve(p: Float32Array, dt: number): void {
    const B = this.B, u = this.uniforms, T = this.time, rest = this.rig.rest;
    B.waist.position.y = rest[0].y + p[P.y]; B.waist.position.z = rest[0].z + p[P.z];
    turn(B.waist, p[P.waistPitch], p[P.waistYaw], p[P.waistRoll]); turn(B.chest, p[P.chestPitch], p[P.chestYaw], p[P.chestRoll]);
    // the head arrives late: heavy
    const lag = this.headLag.step(p[P.waistYaw] + p[P.chestYaw], dt) - (p[P.waistYaw] + p[P.chestYaw]);
    this.root.updateMatrixWorld(true);
    let wy = 0, wp = 0;
    if (this.hasLook) {
      tA.setFromMatrixPosition(this.nose.matrixWorld); tA.subVectors(this.lookPoint, tA); tM.extractRotation(B.chest.matrixWorld); tQ.setFromRotationMatrix(tM).invert(); tA.applyQuaternion(tQ);
      wy = clamp(wrapAngle(Math.atan2(tA.x, tA.z) - p[P.headYaw]), -0.95, 0.95); wp = clamp(Math.atan2(tA.y, Math.hypot(tA.x, tA.z)) - p[P.headPitch], -0.55, 0.45);
    }
    const k = clamp(p[P.look]); const ly = this.lookY.step(wy * k * 0.8, dt), lp = this.lookP.step(wp * k * 0.75, dt);
    turn(B.head, p[P.headPitch] + lp, p[P.headYaw] + ly + clamp(lag, -0.3, 0.3) * 0.6, p[P.headRoll] - ly * 0.12); B.head.position.copy(this.headRest); B.head.position.z += p[P.headZ];
    turn(B.jaw, -clamp(p[P.jaw], -0.05, 1.2) * 0.72, p[P.jawSide], 0);
    this.dartIn -= dt; if (this.dartIn < 0) { this.dartIn = 0.8 + this.rnd() * 2.6; this.dart = (this.rnd() - 0.5) * 0.22; }
    this.gazeX = damp(this.gazeX, clamp((wy * k - ly) * 1.0 + this.dart * k, -0.42, 0.42), 14, dt); this.gazeY = damp(this.gazeY, clamp((wp * k - lp) * 1.1, -0.32, 0.32), 14, dt);
    // pupils sit slightly inward: a touch cross-eyed is what makes him endearing
    u.uGaze.value.set(this.gazeX - 0.10, this.gazeY, this.gazeX + 0.10, this.gazeY);
    this.blinkIn -= dt; if (this.blinkIn < 0) { this.blinkIn = 2.2 + this.rnd() * 4; this.blinkT = 0; }
    if (this.base !== 'frozen') this.blinkT += dt;
    for (let i = 0; i < 2; i++) {
      const f = this.face[i], bt = this.blinkT - i * 0.07, bl = bt > 0 && bt < 0.3 && this.base !== 'frozen' ? Math.sin((bt / 0.3) * Math.PI) : 0;   // the eyes blink one after the other
      const lt = clamp(Math.max(p[P.lidTL + i], bl, this.drowse * 0.9), -0.1, 1), lb = clamp(Math.max(p[P.lidBL + i], bl * 0.5), 0, 1);
      tQ.setFromAxisAngle(X, -1.10 + lt * 1.45); tQ2.setFromAxisAngle(Z, f.s * p[P.lidTilt] * (0.5 + 0.5 * (1 - lt))); f.t.quaternion.multiplyQuaternions(tQ2, tQ);
      tQ.setFromAxisAngle(X, 1.05 - lb * 0.95); f.b.quaternion.copy(tQ);
      const br = p[P.browL + i]; f.brow.position.copy(f.browPos); f.brow.position.y += br * 1.25; f.brow.position.z += Math.max(0, -br) * 0.35;
      turn(f.brow, 0, 0, f.s * p[P.browTilt] * 0.42);
    }
    B.head.updateMatrixWorld(true);

    // --- hands that wait like a tray
    for (let i = 0; i < 2; i++) { const o = this.offers[i]; o.k = damp(o.k, o.on ? 1 : 0, 2.6, dt); if (o.k < 0.004) continue; const c = HANDS[i], s = i ? -1 : 1, e = smooth(o.k); p[c] = lerp(p[c], o.x - REST_W.x * s, e); p[c + 1] = lerp(p[c + 1], o.y - REST_W.y, e); p[c + 2] = lerp(p[c + 2], o.z - REST_W.z, e); p[c + 3] = lerp(p[c + 3], 0, e); p[c + 4] = lerp(p[c + 4], 0, e); p[c + 5] = lerp(p[c + 5], s * 3.05, e); p[c + 6] = lerp(p[c + 6], 0.1, e); p[c + 7] = lerp(p[c + 7], 0.5, e); }
    // --- arms
    for (let i = 0; i < 2; i++) {
      const c = HANDS[i], h = this.hands[i], s = h.s;
      tA.set(REST_W.x * s + p[c], REST_W.y + p[c + 1], REST_W.z + p[c + 2]);
      if (this.base === 'rise' || this.base === 'hidden') tA.y += p[P.y]; // hands are placed relative to the body while it is under
      tA.applyMatrix4(this.root.matrixWorld);
      tB.set(s, 0.12, -0.55).applyQuaternion(this.root.quaternion);
      this.arms[i].solve(tA, tB, 0.995); this.arms[i].upper.updateMatrixWorld(true);
      // hand: rest is fingers forward, palm down. pitch + lifts the fingertips.
      turn(tO, p[c + 3], p[c + 4], p[c + 5]); tQ.copy(this.root.quaternion).multiply(tO.quaternion); worldRotation(h.hand, tQ);
      const fist = p[c + 6], spread = p[c + 7];
      for (let j = 0; j < 3; j++) {
        const dr = p[P.drum] * Math.max(0, Math.sin(T * 9 - j * 1.1)) * 0.38;
        turn(h.fingers[j][0], -fist * 1.35 + dr, s * -(j - 1) * -0.14 * spread, 0); turn(h.fingers[j][1], -fist * 1.75 - dr * 0.4, 0, 0);
      }
      turn(h.thumb[0], -fist * 0.35, s * -fist * 0.55, s * fist * 0.4); turn(h.thumb[1], -fist * 0.3, s * -fist * 0.85, 0);
    }

    const bs = p[P.bubble] * 3.2; this.bubble.visible = bs > 0.15; if (this.bubble.visible) this.bubble.scale.setScalar(bs);
    this.frozen = damp(this.frozen, this.base === 'frozen' ? 1 : 0, this.base === 'frozen' ? 9 : 14, dt);
    this.flashV = Math.max(0, this.flashV - dt * 5);
    u.uTime.value = T; u.uFloor.value = this.root.position.y; u.uMood.value = clamp(this.moodS * p[P.heat] + Math.max(0, p[P.heat] - 1) * 0.5, 0, 1.4); u.uPuff.value = p[P.puff]; u.uFurnace.value = Math.max(0, p[P.furnace]); this.chillS = damp(this.chillS, this.chill, 2, dt); u.uFrozen.value = Math.max(this.frozen, this.chillS * 0.62); u.uFlash.value = this.flashV * this.flashV * 1.1; u.uPupil.value = clamp(p[P.pupil]);
    this.root.updateMatrixWorld(true);
    tM.copy(this.root.matrixWorld).invert();
    this.drips.update(dt, -1, this.frozen > 0.5 || this.base === 'hidden' ? 0 : 0.5 + this.moodS, this.dripFrom);
    const ws = this.root.matrixWorld.getMaxScaleOnAxis();
    for (const h of this.spheres) { h.s.position.copy(h.off).applyMatrix4(h.bone.matrixWorld); h.s.radius = h.r * ws; }
  }
  /** Drops hang from the chin, the lip corners, the fingertips and the elbows. */
  private readonly dripFrom = (i: number, out: THREE.Vector3): void => {
    const B = this.B;
    if (i < 6) out.set(-6 + i * 2.4, -9.2 + (i % 2) * 0.8, 9.5 + (i % 3) * 1.5).applyMatrix4(B.jaw.matrixWorld);
    else { const h = this.hands[i % 2], q = i - 6; if (q < 6) out.set(0, -0.8, 2.4).applyMatrix4(h.fingers[q >> 1][1].matrixWorld); else out.set(0, -6, 0).applyMatrix4((i % 2 ? B.armFR : B.armFL).matrixWorld); }
    out.applyMatrix4(tM);
  };
}

const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tE = new THREE.Vector3(), tQ = new THREE.Quaternion(), tQ2 = new THREE.Quaternion(), tM = new THREE.Matrix4(), tO = new THREE.Object3D();

/** A chunk of the same basalt, for the thrown boulder. Works with his rock material and with any plain one. */
export function boulderGeometry(r: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), tone = new Uint8Array(n * 4), v = new THREE.Vector3();
  // cut flat by a few planes: chiselled, like the rest of him
  const cuts = [[1, 0.3, 0.2], [-0.8, 0.5, 0.4], [0.1, 1, -0.3], [0.2, -0.9, 0.5], [-0.4, -0.5, -1], [0.5, 0.4, -0.9], [0.1, 0.2, 1], [-1, -0.4, 0.1], [0.8, -0.7, -0.2], [-0.4, 0.9, 0.7]].map((c) => new THREE.Vector3(c[0], c[1], c[2]).normalize());
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, i); cuts.forEach((c, k) => { const over = v.dot(c) - r * (0.72 + (k % 3) * 0.07); if (over > 0) v.addScaledVector(c, -over); }); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); const nr = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    const x = Math.abs(nr.getX(i)), y = Math.abs(nr.getY(i)), z = Math.abs(nr.getZ(i)), ax = x > y && x > z ? 0 : y > z ? 1 : 2;
    uv[i * 2] = (ax === 0 ? p.getZ(i) : p.getX(i)) / 9; uv[i * 2 + 1] = (ax === 1 ? p.getZ(i) : p.getY(i)) / 9;
    tone[i * 4] = 255; tone[i * 4 + 1] = 225; tone[i * 4 + 2] = 70;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('rockTone', new THREE.BufferAttribute(tone, 4, true)); g.setAttribute('drift', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  return g;
}

export function createMagnus(o: MagnusOptions = {}): Magnus {
  if (!file || !tex) throw new Error('call loadMagnus() first');
  return new Magnus(file, tex, o);
}

// ================================================================ the separate hand
/** `rise` turns into idle, `sink` into hidden. `grab` holds until the next play(). */
export type HandState = 'hidden' | 'rise' | 'idle' | 'grab' | 'slam' | 'sweep' | 'wave' | 'sink' | 'hurt' | 'frozen';
export type HandEvent = 'splash' | 'windup' | 'grab' | 'slam' | 'sweep' | 'sink' | 'hurt' | 'crack' | 'end';
export interface HandPlayOptions { /** Height of the platform top above the lava, for grab and slam (default 3). */ height?: number; blend?: number }
export interface HandOptions { shadows?: boolean; mood?: number; patch?: (m: THREE.Material) => void; onEvent?: (e: HandEvent, at: THREE.Vector3) => void }
export const HAND_TIMING = { rise: { hit: 0.35, total: 1.1 }, grab: { hit: 0.85, total: 0.85 }, slam: { hit: 1.0, total: 2.0 }, sweep: { hit: 0.9, total: 2.0 }, sink: { hit: 0.5, total: 1.1 }, hurt: { hit: 0, total: 0.7 } } as const;

// Where the forearm pivot goes so that the flat palm rests on the platform.
const SLAM_Y = 7.05, SLAM_Z = -5.5;
const enum H { y, z, x, pitch, yaw, roll, handPitch, handYaw, handRoll, curlA, curlB, thumb, spread, puff, heat, count }

export class MagnusHand {
  /** On the lava surface. The hand works toward +Z: a platform it grabs should have its near edge about 1.5 units in front, slams land about 9 in front. */
  readonly root = new THREE.Group();
  readonly palm: THREE.Object3D;
  /** palm, fingers, arm. */
  readonly hitSpheres: readonly HitSphere[];
  onEvent: ((e: HandEvent, at: THREE.Vector3) => void) | null;
  readonly uniforms: MagnusUniforms; readonly rig: Rig; readonly meshes: THREE.Object3D[];
  mood = 0.5; state: HandState = 'hidden'; stateTime = 0;
  private readonly p = new Float32Array(H.count); private readonly mix = new PoseMixer(H.count); private readonly B: Record<string, THREE.Bone>;
  private readonly spheres: { bone: THREE.Bone; off: THREE.Vector3; s: HitSphere; r: number }[] = [];
  private readonly drips: Drips; private time = 0; private fired = 0; private height = 3; private frozen = 0; private flashV = 0; private readonly armRest: THREE.Vector3; private hurtT = 9;

  constructor(f: CreatureFile, t: MagnusTextures, readonly side: 1 | -1, o: HandOptions) {
    this.root.name = 'magnus-hand'; this.onEvent = o.onEvent ?? null; this.mood = o.mood ?? 0.5;
    const body = new THREE.Group(); body.scale.x = side; this.root.add(body);
    const rig = this.rig = new Rig(f, body), u = this.uniforms = magnusUniforms(t);
    const rock = rockMaterial(u, 0.42), core = coreMaterial(u, 0.42); o.patch?.(rock);
    const mr = rig.mesh(f.geometry.rock, rock, body, 26, 4), mc = rig.mesh(f.geometry.core, core, body, 26, 4); mr.castShadow = mr.receiveShadow = o.shadows !== false;
    this.drips = new Drips(6, 0.26, new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.95, 0.12) })); this.root.add(this.drips.mesh);
    this.meshes = [mr, mc, this.drips.mesh];
    const B = this.B = Object.fromEntries(rig.bones.map((b) => [b.name, b])); this.armRest = B.arm.position.clone();
    this.palm = rig.socket('palm', 'hand', f.rig.sockets.palm);
    const sp = (name: string, bone: string, x: number, y: number, z: number, r: number): void => { this.spheres.push({ bone: B[bone], off: new THREE.Vector3(x, y, z), r, s: { name, position: new THREE.Vector3(), radius: r } }); };
    sp('palm', 'hand', 0, 3.2, 0, 3.5); sp('fingers', 'f1a', 0, 2.6, 0.2, 3.1); sp('arm', 'arm', 0, 4, 0, 2.8);
    this.hitSpheres = this.spheres.map((s) => s.s);
    this.update(1 / 60);
  }
  setLevel(y: number): void { this.root.position.y = y; }
  flash(power = 1): void { this.flashV = power; }
  play(state: HandState, o: HandPlayOptions = {}): void {
    if (o.height !== undefined) this.height = o.height;
    if (state === 'hurt') { this.hurtT = 0; this.emit('hurt', this.palm); return; }
    if (this.state === 'frozen' && state !== 'frozen') this.emit('crack', this.palm);
    this.mix.start(o.blend ?? (state === 'hidden' ? 0.001 : state === 'frozen' ? 0.15 : 0.3)); this.state = state; this.stateTime = 0; this.fired = 0;
  }
  dispose(): void { for (const m of this.meshes) ((m as THREE.Mesh).material as THREE.Material).dispose(); this.drips.mesh.geometry.dispose(); this.drips.mesh.dispose(); this.rig.skeleton.dispose(); this.root.removeFromParent(); }
  private emit(e: HandEvent, at: THREE.Object3D): void { if (this.onEvent) { tE.setFromMatrixPosition(at.matrixWorld); this.onEvent(e, tE); } }
  private once(bit: number, e: HandEvent): void { if (!(this.fired & bit)) { this.fired |= bit; this.emit(e, this.palm); } }

  update(dt: number): void {
    dt = Math.min(dt, 0.05); if (dt <= 0) return;
    if (this.state !== 'frozen') this.time += dt; this.stateTime += dt; this.hurtT += dt;
    const p = this.p, t = this.stateTime, T = this.time, h = this.height; p.fill(0);
    const w = wobble(T * 0.9, 2), b = Math.sin(T * 1.6);
    const DOWN = -17;
    p[H.heat] = 1; p[H.puff] = 0.05 + 0.03 * b; p[H.curlA] = 0.18; p[H.curlB] = 0.28; p[H.thumb] = 0.15; p[H.y] = 0.3 * b; p[H.roll] = 0.05 * w; p[H.handYaw] = 0.12 * wobble(T * 0.6, 4);
    switch (this.state) {
      case 'hidden': p[H.y] = DOWN; break;
      case 'rise': {
        const up = snapIn(t, 0.12, 0.62), o = ring(t, 0.5, 10, 5);
        p[H.y] = lerp(DOWN, 0, up) + 1.5 * o; p[H.curlA] = lerp(0.95, 0.10, ramp(t, 0.35, 0.8)); p[H.curlB] = lerp(1.2, 0.15, ramp(t, 0.35, 0.8)); p[H.thumb] = lerp(0.8, 0, ramp(t, 0.35, 0.8)); p[H.spread] = ramp(t, 0.4, 0.75); p[H.handPitch] = -0.25 * o; p[H.puff] += 0.35 * hump(t, 0.3, 0.5, 0.6, 1.1);
        if (t > HAND_TIMING.rise.hit) this.once(1, 'splash'); if (t > HAND_TIMING.rise.total) this.play('idle', { blend: 0.5 });
        break;
      }
      case 'idle': { for (let i = 0; i < 1; i++) p[H.curlA] += 0.10 * Math.sin(T * 2.1); p[H.curlB] += 0.14 * Math.sin(T * 2.1 - 0.6); p[H.spread] = 0.5; p[H.pitch] = 0.05 * wobble(T * 0.7, 1); break; }
      case 'grab': {
        const k = HAND_TIMING.grab.hit, up = ramp(t, 0, 0.5), wind = hump(t, 0.1, 0.45, 0.58, 0.7), dn = fall(t, 0.62, k), sq = ring(t, k, 14, 7);
        // up behind the edge, fingers open, over the top and clamp
        p[H.y] = lerp(0, h - 2.6 + 4.2 * (1 - dn), up); p[H.z] = lerp(0, 0.2, dn); p[H.pitch] = -0.12 * wind + 0.20 * dn; p[H.handPitch] = -0.45 * wind + 0.62 * dn; p[H.curlA] = lerp(-0.12, 1.02 + 0.10 * sq, dn); p[H.curlB] = lerp(0.05, 0.72 + 0.12 * sq + 0.03 * Math.sin(T * 5), dn); p[H.thumb] = 0.55 * dn; p[H.spread] = lerp(1.1, 0.45, dn); p[H.roll] = 0; p[H.handYaw] = 0; p[H.puff] += 0.25 * wind; p[H.heat] = 1 + 0.6 * dn;
        if (t > 0.1) this.once(1, 'windup'); if (t > k) this.once(2, 'grab');
        break;
      }
      case 'slam': {
        const k = HAND_TIMING.slam.hit, up = ramp(t, 0, k * 0.6), dn = fall(t, k * 0.80, k), back = ramp(t, k + 0.45, HAND_TIMING.slam.total), hang = hump(t, k * 0.5, k * 0.68, k * 0.78, k * 0.84), j = ring(t, k, 18, 8), st = dn * (1 - back), wd = up * (1 - dn);
        p[H.y] = 5.5 * wd + (h + SLAM_Y) * st + 1.2 * hang + 0.6 * j * st; p[H.pitch] = -0.34 * wd - 0.10 * hang + 1.22 * st; p[H.handPitch] = -0.42 * wd + 0.35 * st; p[H.curlA] = 0.05 + 0.10 * st; p[H.curlB] = 0.10; p[H.spread] = 1.0 * Math.max(wd, st); p[H.thumb] = -0.2; p[H.puff] += 0.55 * Math.max(0, j) + 0.1 * wd; p[H.heat] = 1 + 0.6 * (wd + st);
        p[H.z] = -1.5 * wd + SLAM_Z * st;
        if (t > 0.1) this.once(1, 'windup'); if (t > k) this.once(2, 'slam'); if (t > HAND_TIMING.slam.total) { this.play('idle', { blend: 0.4 }); this.emit('end', this.palm); }
        break;
      }
      case 'sweep': {
        const k = HAND_TIMING.sweep.hit, w0 = ramp(t, 0, k * 0.75), sw = ramp(t, k * 0.88, k + 0.45), back = ramp(t, k + 0.6, HAND_TIMING.sweep.total), wd = w0 * (1 - sw), st = sw * (1 - back);
        p[H.y] = -1.5 * wd + 1.0 * st + h * 0.4 * (wd + st); p[H.roll] = 0.42 * wd - 0.62 * st; p[H.yaw] = -0.5 * wd + 0.6 * st; p[H.pitch] = 0.15 * (wd + st); p[H.handRoll] = 0.35 * wd - 0.45 * st; p[H.curlA] = 0.08 + 0.25 * st; p[H.curlB] = 0.12 + 0.2 * st; p[H.spread] = 0.7; p[H.puff] += 0.2 * st;
        if (t > 0.1) this.once(1, 'windup'); if (t > k) this.once(2, 'sweep'); if (t > HAND_TIMING.sweep.total) { this.play('idle', { blend: 0.4 }); this.emit('end', this.palm); }
        break;
      }
      case 'wave': { p[H.handRoll] = 0.42 * Math.sin(T * 7); p[H.roll] = 0.10 * Math.sin(T * 7 - 0.6); p[H.curlA] = 0.05; p[H.curlB] = 0.10; p[H.spread] = 0.9; break; }
      case 'sink': {
        const dn = ramp(t, 0.3, 1.0); p[H.y] = lerp(1.4 * hump(t, 0, 0.18, 0.25, 0.45), DOWN, dn * dn); p[H.curlA] = 0.6 * dn; p[H.curlB] = 0.7 * dn; p[H.spread] = 0.8 * (1 - dn); p[H.handRoll] = 0.15 * Math.sin(t * 14) * (1 - dn);
        if (t > HAND_TIMING.sink.hit) this.once(1, 'sink'); if (t > HAND_TIMING.sink.total) { this.play('hidden', { blend: 0.001 }); this.emit('end', this.palm); }
        break;
      }
      case 'frozen': p[H.curlA] = 0.45; p[H.curlB] = 0.6; p[H.spread] = 0.9; p[H.handPitch] = -0.15; p[H.roll] = 0.06 + 0.004 * Math.sin(t * 47); p[H.puff] = -0.03; p[H.y] = 0; p[H.handYaw] = 0.1; break;
    }
    if (this.hurtT < 0.9) { const j = ring(this.hurtT, 0, 13, 6), on = hump(this.hurtT, 0, 0.05, 0.3, 0.8); p[H.pitch] -= 0.30 * j; p[H.handPitch] -= 0.5 * j; p[H.curlA] = lerp(p[H.curlA], -0.15, on); p[H.curlB] = lerp(p[H.curlB], 0, on); p[H.spread] += on; p[H.puff] += 0.7 * on; }
    const q = this.mix.apply(p, dt), B = this.B, u = this.uniforms;
    B.arm.position.set(this.armRest.x + q[H.x], this.armRest.y + q[H.y], this.armRest.z + q[H.z]);
    // here + pitch bows toward +Z, which is where the palm looks
    turn(B.arm, -q[H.pitch], q[H.yaw], q[H.roll]); turn(B.hand, -q[H.handPitch], q[H.handYaw], q[H.handRoll]);
    for (let i = 0; i < 3; i++) { const l = 1 + (i - 1) * 0.08; turn(this.fing[i * 2] ?? B[`f${i}a`], -q[H.curlA] * l, 0, -(i - 1) * 0.17 * q[H.spread]); turn(this.fing[i * 2 + 1] ?? B[`f${i}b`], -q[H.curlB] * l, 0, 0); }
    turn(B.ta, -q[H.thumb] * 0.5, q[H.thumb] * 0.9, -q[H.thumb] * 0.3 + 0.15 * q[H.spread]); turn(B.tb, -q[H.thumb] * 0.4, q[H.thumb] * 0.8, -q[H.thumb] * 0.3);
    this.frozen = damp(this.frozen, this.state === 'frozen' ? 1 : 0, 10, dt); this.flashV = Math.max(0, this.flashV - dt * 5);
    u.uTime.value = T; u.uFloor.value = this.root.position.y; u.uMood.value = clamp(this.mood * q[H.heat], 0, 1.4); u.uPuff.value = q[H.puff] / 0.42; u.uFrozen.value = this.frozen; u.uFlash.value = this.flashV * this.flashV * 1.1;
    this.root.updateMatrixWorld(true); tM.copy(this.root.matrixWorld).invert();
    this.drips.update(dt, -0.5, this.state === 'hidden' || this.frozen > 0.5 ? 0 : 0.7, this.dripFrom);
    const ws = this.root.matrixWorld.getMaxScaleOnAxis();
    for (const s of this.spheres) { s.s.position.copy(s.off).applyMatrix4(s.bone.matrixWorld); s.s.radius = s.r * ws; }
    this.root.visible = this.state !== 'hidden' || this.stateTime < 0.1;
  }
  private get fing(): THREE.Bone[] { return this.fingers ??= [0, 1, 2].flatMap((i) => [this.B[`f${i}a`], this.B[`f${i}b`]]); }
  private fingers?: THREE.Bone[];
  private readonly dripFrom = (i: number, out: THREE.Vector3): void => { const f = this.fing[(i % 3) * 2 + 1]; out.set(0, i < 3 ? 2.2 : 0.2, 0.3).applyMatrix4(f.matrixWorld).applyMatrix4(tM); };
}

export function createMagnusHand(side: 1 | -1 = 1, o: HandOptions = {}): MagnusHand {
  if (!handFile || !tex) throw new Error('call loadMagnus() first');
  return new MagnusHand(handFile, tex, side, o);
}
