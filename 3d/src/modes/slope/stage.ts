// Everything on the road that the rules know about: boxes, coins, strips, kickers, planks, moving dangers and flying items;
// and the big landmarks of each course. Draws what `Sim` says, decides nothing.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp } from '../../core/math';
import { paintMaterial } from '../../game/boards';
import { AROUND, Spot, STICKY, cross, danger, lipL, lipR, plane, type Cross, type Danger, type Track } from './track';
import { lower, type Sim } from './sim';
import { ZONES, groundAt, type RibbonMaterials } from './ribbon';
import { chevronTexture } from './noise';
import { moltenMaterial } from './molten';
import { archGeometry, prop, type PropName } from './props';
import { Swarm, axes, frame, spin, v3 } from './swarm';

const q = new Spot(), c: Cross = { X: 0, Y: 0, a: 0 }, v = v3(), w = v3(), ax = axes(), d: Danger = { ds: 0, x: 0, y: 0, on: 0, spin: 0 }, m4 = new THREE.Matrix4(), VX = new THREE.Vector3(), VY = new THREE.Vector3(), VZ = new THREE.Vector3();
export interface Eye { path: number; s: number }
interface Piece { o: THREE.Object3D; path: number; s: number; far: number; turn?: boolean }
interface Ring { path: number; s: number; y: number; r: number; hot: boolean }

/** Text on a plate, for the gates. */
function plate(text: string, color: string, wide: number): THREE.Mesh {
  const W = 1024, H = 200, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = '150px "Dela Gothic One"'; const k = Math.min(1, (W - 60) / g.measureText(text).width); g.font = `${150 * k}px "Dela Gothic One"`;
  g.strokeStyle = '#2a0f06'; g.lineWidth = 26; g.strokeText(text, W / 2, H / 2 + 6); g.fillStyle = color; g.fillText(text, W / 2, H / 2 + 6); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, (wide * H) / W).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: t, transparent: true, color: 0xffffff })); m.material.color.setScalar(1.5); return m;
}
function blobTexture(): THREE.CanvasTexture { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!, r = g.createRadialGradient(32, 32, 4, 32, 32, 31); r.addColorStop(0, 'rgba(0,0,0,.85)'); r.addColorStop(0.55, 'rgba(0,0,0,.55)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); }

export class Stage {
  readonly group = new THREE.Group(); private readonly swarms: Swarm[] = []; private readonly pieces: Piece[] = []; private readonly rings: Ring[] = []; private t = 0;
  private readonly gift: Swarm; private readonly coin: Swarm; private readonly ramp: Swarm; private readonly pad: Swarm; private readonly plank: Swarm; private readonly rail: Swarm; private readonly crate: Swarm; private readonly boulder: Swarm; private readonly roll: Swarm; private readonly hammer: Swarm; private readonly frameH: Swarm;
  private readonly saw: Swarm; private readonly slot: Swarm; private readonly cart: Swarm; private readonly rails: Swarm; private readonly icicle: Swarm; private readonly rock: Swarm; private readonly snowman: Swarm; private readonly vent: Swarm; private readonly jet: Swarm; private readonly slipper: Swarm; private readonly hen: Swarm; private readonly ring: Swarm; private readonly ringHot: Swarm; private readonly river: Swarm; private readonly blob: Swarm; private readonly aim: Swarm; private readonly bubble: Swarm;
  private readonly padMap: THREE.Texture; private readonly own: { dispose(): void }[] = [];
  constructor(ctx: Ctx, private readonly track: Track, mats: RibbonMaterials, words: { start: string; finish: string }) {
    const pm = paintMaterial(), sw = (n: PropName, cap: number, cast = true, mat: THREE.Material = pm): Swarm => { const s = new Swarm(this.group, prop(n), mat, cap, { cast }); this.swarms.push(s); return s; };
    const raw = (g: THREE.BufferGeometry, m: THREE.Material, cap: number): Swarm => { const s = new Swarm(this.group, g, m, cap, { cast: false, receive: false }); this.swarms.push(s); this.own.push(g, m); const map = (m as THREE.MeshBasicMaterial).map; if (map) this.own.push(map); return s; };
    this.gift = sw('gift', 40); this.coin = sw('coin', 160, false); this.ramp = sw('ramp', 12); this.plank = sw('plank', 640); this.rail = sw('rail', 130, false); this.crate = sw('crate', 40); this.boulder = sw('boulder', 12); this.roll = sw('snowroll', 20); this.hammer = sw('hammer', 8); this.frameH = sw('hammerFrame', 8);
    this.saw = sw('saw', 12); this.slot = sw('sawSlot', 12, false); this.cart = sw('cart', 10); this.rails = sw('rails', 220, false); this.icicle = sw('icicle', 16); this.rock = sw('rock', 16); this.snowman = sw('snowman', 30); this.vent = sw('vent', 40, false); this.slipper = sw('slipper', 8); this.hen = sw('hen', 24, false); this.ring = sw('ring', 24, false); this.ringHot = sw('ringHot', 24, false);
    this.padMap = chevronTexture(); this.padMap.repeat.set(1, 2);
    this.pad = raw(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI), new THREE.MeshBasicMaterial({ map: this.padMap, color: new THREE.Color(0.35, 2.6, 3.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 30);
    this.jet = raw(new THREE.CylinderGeometry(1.15, 0.8, 1, 18, 8, true).translate(0, 0.5, 0), moltenMaterial('jet'), 16); this.river = raw(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), moltenMaterial('river'), 6);
    this.blob = raw(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 10);
    this.aim = raw(new THREE.RingGeometry(0.78, 1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.15), transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 16);
    this.bubble = raw(new THREE.IcosahedronGeometry(1, 3), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: {}, vertexShader: 'varying vec3 n,e; varying float h; void main(){ vec4 p=modelMatrix*instanceMatrix*vec4(position,1.); n=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*position); e=normalize(cameraPosition-p.xyz); h=position.y; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: 'varying vec3 n,e; varying float h; void main(){ float f=pow(1.-abs(dot(normalize(n),normalize(e))),2.2); float g=pow(max(dot(normalize(n),normalize(e+vec3(.4,1.1,.2))),0.),40.); vec3 c=mix(vec3(.12,.75,1.),vec3(.5,1.,.8),h*.5+.5)*f*1.9+vec3(1.)*g*1.4+vec3(.02,.1,.14); gl_FragColor=vec4(c,1.); }' }), 8);
    for (const p of track.paths) for (let s = 10; s < p.len - 6; s += 14) { p.at(s, q); if (q.ar > 2.4) this.rings.push({ path: p.index, s, y: q.rad, r: q.rad + 0.05, hot: p.zone[q.i] < 2 || p.zone[q.i] > 4.5 }); else if (q.flag & STICKY) this.rings.push({ path: p.index, s, y: 3.2, r: q.fr + q.rad * Math.sin(q.ar) + 1.6, hot: p.zone[q.i] < 2 || p.zone[q.i] > 4.5 }); }
    for (const s of track.shows) this.show(ctx, s, mats, words); ctx.scene.add(this.group);
  }

  /** Landmarks. */
  private show(ctx: Ctx, sh: Track['shows'][number], mats: RibbonMaterials, words: { start: string; finish: string }): void {
    const p = this.track.paths[sh.path], side = sh.x || 1; p.at(sh.s, q); const zone = Math.round(p.zone[q.i]), Z = ZONES[zone];
    const add = (o: THREE.Object3D, s: number, x: number, y: number, k = 1, o2: { yaw?: number; far?: number; level?: boolean; turn?: boolean } = {}): THREE.Object3D => {
      p.at(s, q); if (o2.level) { VY.set(0, 1, 0); VX.set(-q.rx, 0, -q.rz).normalize(); VZ.crossVectors(VX, VY); } else { frame(q, 0, 0, ax); VX.copy(ax.x as THREE.Vector3); VY.copy(ax.y as THREE.Vector3); VZ.copy(ax.z as THREE.Vector3); }
      plane(q, x, 0, v); m4.makeBasis(VX, VY, VZ).setPosition(v.x, v.y + y, v.z); o.applyMatrix4(m4); o.rotateY(o2.yaw ?? 0); o.scale.setScalar(k); o.traverse((n) => { n.castShadow = n.receiveShadow = true; }); o.visible = false; this.group.add(o); this.pieces.push({ o, path: sh.path, s, far: o2.far ?? 420, turn: o2.turn }); return o;
    };
    const mesh = (n: PropName): THREE.Mesh => new THREE.Mesh(prop(n), paintMaterial(n !== 'checker')), hill = (s: number, sd: number, dist: number): number => (groundAt(p, s, sd, dist, w) ? w.y : NaN);
    const beside = (n: PropName, s: number, sd: number, dist: number, k: number, yaw = 0, far = 480): void => { if (!groundAt(p, s, sd, dist, w)) return; const at = { ...w }, o = mesh(n); p.at(s, q); o.position.set(at.x, at.y - 0.4 * k, at.z); o.rotation.y = Math.atan2(q.tx, q.tz) + yaw; o.scale.setScalar(k); o.castShadow = o.receiveShadow = true; o.visible = false; this.group.add(o); this.pieces.push({ o, path: sh.path, s, far }); };
    switch (sh.name) {
      case 'gate': { add(mesh('gate'), sh.s, 0, -0.2, 1, { level: true }); const t = plate(words.start, '#ffe9b8', 12); this.keep(t); add(t, sh.s, 0, 10.05, 1, { level: true }).translateZ(-0.62); break; }
      case 'finish': { const s = this.track.finish; add(mesh('finish'), s, 0, -0.1, 1, { level: true, far: 620 }); add(mesh('checker'), s, 0, 0.02, 1); const t = plate(words.finish, '#ffe27a', 15); this.keep(t); add(t, s, 0, 12.9, 1, { level: true, far: 620 }); break; }
      case 'arch': { const g = archGeometry(new THREE.Color(Z.rock), new THREE.Color(Z.top)), o = new THREE.Mesh(g, mats.rock); this.own.push(g); add(o, sh.s, 0, 0, 1, { level: true, far: 620 }); break; }
      case 'sign_jump': for (const sd of [-1, 1]) { p.at(sh.s, q); add(mesh('jumpSign'), sh.s, sd * (q.fr + 4.6), 0.6, 1.15, { level: true }); } break;
      case 'lavafall': case 'waterfall': {
        const pts: THREE.Vector3[] = []; for (const dist of [44, 34, 25, 17, 11, 7, 4.2, 2.4, 1.3]) { const h = hill(sh.s + Math.sin(dist * 0.3) * 3, side, dist); if (!Number.isNaN(h)) pts.push(new THREE.Vector3(w.x, h + 0.35, w.z)); } if (pts.length < 3) break;
        for (let i = 1; i < pts.length; i++) pts[i].y = Math.min(pts[i].y, pts[i - 1].y - 0.15); if (sh.name === 'lavafall') { ctx.fx.createLavafall({ points: pts, width: 7 * sh.size, widthEnd: 10 * sh.size, speed: 9, open: 0.75, glow: 1.15 }); ctx.fx.emitter('embers', { position: pts[Math.floor(pts.length / 2)], rate: 1.6, scale: 1.8, area: 4 }); }
        else { const curve = new THREE.CatmullRomCurve3(pts), n = 26, pos: number[] = [], uv: number[] = [], ix: number[] = [], a = new THREE.Vector3(), tn = new THREE.Vector3(), sd = new THREE.Vector3(); for (let i = 0; i <= n; i++) { curve.getPoint(i / n, a); curve.getTangent(i / n, tn); sd.set(tn.z, 0, -tn.x).normalize(); const wd = 3 + i * 0.09; for (const k of [-1, -0.5, 0, 0.5, 1]) { pos.push(a.x + sd.x * wd * k, a.y + 0.7 - k * k * 0.5, a.z + sd.z * wd * k); uv.push(k * 0.5 + 0.5, -i * 0.4); } if (i < n) for (let k = 0; k < 4; k++) { const o = i * 5 + k; ix.push(o, o + 5, o + 1, o + 1, o + 5, o + 6); } }
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeBoundingSphere(); const m = new THREE.Mesh(g, moltenMaterial('water')); this.keep(m); this.group.add(m); this.pieces.push({ o: m, path: sh.path, s: sh.s, far: 400 }); ctx.fx.emitter('waterfall_mist', { position: pts[pts.length - 1], scale: 2, area: 2 }); }
        break;
      }
      case 'fir': beside('fir', sh.s, side, 15, 0.85); break;
      case 'bigtree': add(mesh('fir'), this.track.finish + 122, 25, -0.6, 1.5, { level: true, far: 900 }); break;
      case 'headframe': beside('headframe', sh.s, side, 14, 1.35, side * 0.4); break;
      case 'wheel': add(mesh('wheel'), sh.s, side * 25, 2, sh.size, { level: true, far: 620, turn: true, yaw: side * 0.25 }); break;
      case 'minedoor': add(mesh('minedoor'), sh.s, 0, 0, 1.05, { level: true }); for (const sd of [-1, 1]) beside('gold', sh.s - 14, sd, 2, 1.8); break;
      case 'caveglow': for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) beside('ice', sh.s - 6 - i * 9, sd, 1.4 + i, 1.9 - i * 0.3); break;
      case 'crystalhall': for (let i = 0; i < 9; i++) { const s = sh.s - 44 + i * 11, sd = i % 2 ? 1 : -1; p.at(s, q); cross(q, sd * lipR(q), c); add(mesh(zone === 4 ? 'ice' : 'crystal'), s, c.X + sd * 0.4, c.Y - 1.2, 2 + (i % 3) * 0.5, { far: 260 }).rotateZ(sd * 0.55); } break;
      case 'village': for (let i = 0; i < 7; i++) beside('house', sh.s - 50 + i * 17, i % 2 ? 1 : -1, 7 + (i % 3) * 5, 1.15, i % 2 ? 1.2 : -1.2); break;
    }
  }
  private keep(m: THREE.Mesh): void { const mt = m.material as THREE.MeshBasicMaterial; this.own.push(m.geometry, mt); if (mt.map) this.own.push(mt.map); }

  /** `lead`: seconds ahead of the last step that is drawn. */
  update(dt: number, sim: Sim, eyes: readonly Eye[], poses: readonly { at: THREE.Vector3; top: THREE.Vector3; rig: THREE.Object3D }[]): void {
    this.t += dt; const t = this.t, tr = this.track, st = sim.t; this.padMap.offset.y = -(t * 1.7) % 1; for (const s of this.swarms) s.begin();
    for (const p of this.pieces) { let on = false; for (const e of eyes) { const at = tr.progress(p.path, p.s) - tr.progress(e.path, e.s); if (at > -60 && at < p.far) on = true; } p.o.visible = on; if (p.turn && on) p.o.rotateZ(dt * 0.35); }
    for (let e = 0; e < eyes.length; e++) {
      const eye = eyes[e], prog = tr.progress(eye.path, eye.s); if (e && Math.abs(prog - tr.progress(eyes[0].path, eyes[0].s)) < 60) break; // the first window already shows it all
      this.window(sim, 0, prog, st, t); for (const b of tr.branches) if (prog > b.s0 - 260 && prog < b.s1 + 30) this.window(sim, b.path.index, prog < b.s0 ? prog - b.s0 : ((prog - b.s0) / (b.s1 - b.s0)) * b.path.len, st, t);
    }
    // --- items on their way
    for (const b of sim.shots) { if (!b.on) continue; tr.reach(b.path, b.s, q); cross(q, b.x, c); frame(q, c.a, 0, ax); if (b.kind === 'slipper') { spin(ax, 'y', t * 16); spin(ax, 'x', Math.sin(t * 9) * 0.4); this.slipper.put(b.p.x, b.p.y, b.p.z, ax.x, ax.y, ax.z, 1.25); } else if (b.kind === 'snowball') { spin(ax, 'x', b.spin); this.roll.put(b.p.x, b.p.y, b.p.z, ax.x, ax.y, ax.z, b.r); } else { this.vent.put(b.p.x, b.p.y, b.p.z, ax.x, ax.y, ax.z, 0.95); this.jet.put(b.p.x, b.p.y, b.p.z, ax.x, ax.y, ax.z, 0.6, 1.1 + Math.sin(t * 6 + b.id) * 0.35, 0.6); } }
    // --- riders: where they will land, the bubble, the hens
    for (let i = 0; i < sim.riders.length; i++) {
      const r = sim.riders[i], pz = poses[i]; if (r.mode !== 'ride') continue; tr.reach(r.path, r.s, q); const h = Math.max(0, r.high); if (sim.solid(r.path, r.s, r.x, r.q)) { frame(q, r.c.a, r.yaw, ax); plane(q, r.c.X, r.c.Y, v); const k = (r.giant > 0 ? 2 : 1) * clamp(1.1 - h * 0.05, 0.45, 1.1); this.blob.put(v.x + ax.y.x * 0.05, v.y + ax.y.y * 0.05, v.z + ax.y.z * 0.05, ax.x, ax.y, ax.z, 0.85 * k, 1, 1.75 * k); if (r.human && r.air && h > 1.2) this.aim.put(v.x + ax.y.x * 0.06, v.y + ax.y.y * 0.06, v.z + ax.y.z * 0.06, ax.x, ax.y, ax.z, 0.7 + h * 0.12); }
      if (r.shield > 0) { frame(q, 0, t, ax); const k = (1 + Math.sin(t * 7) * 0.03) * clamp((9 - r.shield) * 6) * (r.shield < 1.5 && Math.sin(t * 30) > 0.3 ? 0.93 : 1) * (r.giant > 0 ? 2 : 1); this.bubble.put((pz.at.x * 1.1 + pz.top.x * 0.9) / 2, (pz.at.y * 1.1 + pz.top.y * 0.9) / 2 + 0.1, (pz.at.z * 1.1 + pz.top.z * 0.9) / 2, ax.x, ax.y, ax.z, 1.75 * k, 1.85 * k, 2 * k); }
      if (r.blind > 0) for (let k = 0; k < 3; k++) { const a = t * 2.4 + (k / 3) * 6.283, s = Math.sin(a), g = Math.cos(a), f = Math.abs(Math.sin(t * 13 + k * 2)) * 0.3; this.hen.stand(pz.top.x + s * 0.75, pz.top.y - 0.5 + f, pz.top.z + g * 0.75, a + 1.7, 0.85, 0.85, 0.85, Math.sin(t * 20 + k) * 0.25); }
    }
    for (const s of this.swarms) s.end();
  }

  private window(sim: Sim, path: number, s: number, st: number, t: number): void {
    const tr = this.track, p = tr.paths[path], from = s - 24, to = s + 300;
    for (let i = lower(tr.boxes, path, from); i < tr.boxes.length; i++) { const b = tr.boxes[i]; if (b.path !== path || b.s > to - 70) break; const off = sim.boxOff[i]; if (off > 0.3) continue; p.at(b.s, q); plane(q, b.x, 1.45 + Math.sin(t * 2.4 + i) * 0.14, v); frame(q, 0, t * 1.3 + i * 0.7, ax); this.gift.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, off > 0 ? 1 - off / 0.3 : 1); }
    for (let i = lower(tr.coins, path, from); i < tr.coins.length; i++) { const k = tr.coins[i]; if (k.path !== path || k.s > to - 90) break; if (sim.coinOff[i]) continue; p.at(k.s, q); const base = k.y - 0.9; cross(q, k.x, c); if (base > 0.5) plane(q, k.x, k.y + 0.2, v); else plane(q, c.X - Math.sin(c.a) * 1.1, c.Y + Math.cos(c.a) * 1.1, v); frame(q, base > 0.5 ? 0 : c.a, t * 3.2 + i * 0.35, ax); this.coin.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); }
    for (let i = lower(tr.pads, path, from); i < tr.pads.length; i++) { const k = tr.pads[i]; if (k.path !== path || k.s > to) break; p.at(k.s + k.len / 2, q); cross(q, k.x, c); plane(q, c.X - Math.sin(c.a) * 0.07, c.Y + Math.cos(c.a) * 0.07, v); frame(q, c.a, 0, ax); this.pad.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, k.hw * 2, 1, k.len); }
    for (let i = lower(tr.ramps, path, from); i < tr.ramps.length; i++) { const k = tr.ramps[i]; if (k.path !== path || k.s > to) break; p.at(k.s, q); plane(q, k.x, -0.03, v); frame(q, 0, 0, ax); this.ramp.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, k.hw * 2, 0.6 + k.up * 0.09, 1); }
    for (let i = lower(this.rings, path, from); i < this.rings.length; i++) { const k = this.rings[i]; if (k.path !== path || k.s > to - 60) break; p.at(k.s, q); plane(q, 0, k.y, v); frame(q, 0, 0, ax); (k.hot ? this.ringHot : this.ring).put(v.x, v.y, v.z, ax.x, ax.y, ax.z, k.r, k.r, k.r * 1.6); }
    for (const b of tr.bridges) { if (b.path !== path || b.b < from || b.a > to) continue; this.bridge(sim, b, from, to); }
    for (const g of tr.gaps) { if (g.path !== path || g.b < from - 40 || g.a > to + 150) continue; const mid = (g.a + g.b) / 2; p.at(mid, q); if (p.zone[q.i] > 2 && p.zone[q.i] < 4.6) continue; plane(q, 0, -17, v); frame(q, 0, 0, ax); ax.y.x = ax.y.z = 0; ax.y.y = 1; this.river.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 110, 1, g.b - g.a + 26); }
    for (let i = lower(tr.obstacles, path, from - 24); i < tr.obstacles.length; i++) {
      const o = tr.obstacles[i]; if (o.path !== path || o.s > to) break; if (sim.broken[o.id]) continue; danger(o, st, d); p.at(o.s + d.ds, q); const ice = p.zone[q.i] > 2.5 && p.zone[q.i] < 4.5; cross(q, d.x, c); plane(q, c.X, c.Y, v); frame(q, c.a, 0, ax);
      switch (o.kind) {
        case 'boulder': { spin(ax, 'z', d.spin); (ice ? this.roll : this.boulder).put(v.x + q.ux * 1.7, v.y + q.uy * 1.7, v.z + q.uz * 1.7, ax.x, ax.y, ax.z, ice ? 1.85 : 1); break; }
        case 'saw': { const lx = ax.y; turned(ax, d.spin); this.saw.put(v.x + lx.x * 0.35, v.y + lx.y * 0.35, v.z + lx.z * 0.35, tA, tB, ax.z, 1.1); plane(q, o.x, 0, v); frame(q, 0, 0, ax); this.slot.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, o.amp * 2 + 3, 1, 1); break; }
        case 'hammer': { plane(q, o.x, 10.8, v); frame(q, 0, 0, ax); spin(ax, 'z', 0); const s1 = Math.sin(d.spin), c1 = Math.cos(d.spin); // swings across the road
          const X = w; X.x = ax.x.x * c1 - ax.y.x * s1; X.y = ax.x.y * c1 - ax.y.y * s1; X.z = ax.x.z * c1 - ax.y.z * s1; ax.y.x = ax.y.x * c1 + ax.x.x * s1; ax.y.y = ax.y.y * c1 + ax.x.y * s1; ax.y.z = ax.y.z * c1 + ax.x.z * s1; this.hammer.put(v.x, v.y, v.z, X, ax.y, ax.z, 1); frame(q, 0, 0, ax); plane(q, 0, 0, v); this.frameH.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); break; }
        case 'geyser': { this.vent.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1.15); const f = d.spin, h = d.on === 2 ? 9 * Math.min(1, (f - 0.72) * 14) * clamp((1 - f) * 12) : d.on === 1 ? 0.9 + Math.sin(t * 34) * 0.25 : 0.25; this.jet.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, d.on === 2 ? 1.25 : 0.85, h, d.on === 2 ? 1.25 : 0.85); if (d.on === 1) this.aim.put(v.x + ax.y.x * 0.12, v.y + ax.y.y * 0.12, v.z + ax.y.z * 0.12, ax.x, ax.y, ax.z, 1.9 + Math.sin(t * 16) * 0.15); break; }
        case 'icicle': { if (d.on) this.aim.put(v.x + ax.y.x * 0.08, v.y + ax.y.y * 0.08, v.z + ax.y.z * 0.08, ax.x, ax.y, ax.z, 1.5 + Math.sin(t * 14) * 0.12); const f = d.spin, grow = f < 0.45 ? f / 0.45 : f > 0.92 ? clamp((1 - f) * 14) : 1, sh = d.on === 1 && d.y > 13 ? Math.sin(t * 60) * 0.06 : 0; plane(q, d.x + sh, Math.max(0, q.around === AROUND.cave ? Math.min(d.y, 7.4) : d.y) - 0.3, v); this.icicle.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, Math.max(0.05, grow) * 1.05); break; }
        case 'cart': { this.cart.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); for (let k = -o.amp - 3; k <= o.amp + 3; k += 2) { p.at(o.s + k, q); plane(q, o.x, 0, v); frame(q, 0, 0, ax); this.rails.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); } break; }
        case 'crate': this.crate.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); break;
        case 'rock': this.rock.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); break;
        case 'snowman': this.snowman.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); break;
      }
    }
  }
  private bridge(sim: Sim, b: Track['bridges'][number], from: number, to: number): void {
    const p = this.track.paths[b.path]; for (let row = Math.max(0, Math.floor((from - b.a) / 2)); b.a + row * 2 < Math.min(b.b, to - 60); row++) {
      const s = b.a + row * 2 + 1; p.at(s, q); const R = lipR(q), L = lipL(q), keep = b.old ? sim.keepLane(b.id, row) : -1;
      for (let k = 0; k < 5; k++) {
        const x0 = [-L, -q.fl, -2, 2, q.fr][k], x1 = [-q.fl, -2, 2, q.fr, R][k], x = (x0 + x1) / 2, lane = x < -2 ? 0 : x > 2 ? 2 : 1, age = b.old && lane !== keep ? sim.plankAge(b.id, s, x) : -1; if (age > 2.2) continue;
        cross(q, x0, c); const ax0 = c.X, ay0 = c.Y; cross(q, x1, c); const wide = Math.hypot(c.X - ax0, c.Y - ay0), mx = (c.X + ax0) / 2, my = (c.Y + ay0) / 2, tilt = Math.atan2(c.Y - ay0, c.X - ax0), fall = age > 0.75 ? (age - 0.75) ** 2 * 13 : 0, shake = age > 0 && age < 0.75 ? Math.sin(age * 70 + row) * 0.08 : 0;
        plane(q, mx, my - fall + shake + Math.sin(row * 1.7 + k) * 0.03, v); frame(q, tilt + shake * 0.4, Math.sin(row * 3.1 + k) * 0.015, ax); if (fall) spin(ax, 'x', fall * 0.35 + k); this.plank.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, wide - 0.06, 1, 0.97);
      }
      if (row % 2 === 0) for (const sd of [-1, 1]) { cross(q, sd > 0 ? R : -L, c); plane(q, c.X, c.Y - 0.2, v); frame(q, 0, 0, ax); this.rail.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 1); }
    }
  }
  dispose(): void { for (const s of this.swarms) s.mesh.dispose(); for (const o of this.own) o.dispose(); }
}
/** The saw stands across the road and spins about its own axle. */
const tA = v3(), tB = v3();
function turned(a: ReturnType<typeof axes>, t: number): void {
  const s = Math.sin(t), k = Math.cos(t); tA.x = a.x.x * k + a.y.x * s; tA.y = a.x.y * k + a.y.y * s; tA.z = a.x.z * k + a.y.z * s; tB.x = a.y.x * k - a.x.x * s; tB.y = a.y.y * k - a.x.y * s; tB.z = a.y.z * k - a.x.z * s;
}
