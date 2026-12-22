// The avalanche you race: a boiling front that fills the valley from wall to wall, pours over open edges, carries boulders
// and lights the road before it. It lives in track coordinates, so it follows every bend, tube and loop.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, lerp, smooth } from '../../core/math';
import { paintMaterial } from '../../game/boards';
import type { Emitter } from '../../fx/fx';
import { AROUND, Spot, cross, lipL, lipR, plane, type Cross, type Track } from './track';
import { noise3 } from './noise';
import { moltenMaterial } from './molten';
import { prop } from './props';
import { Swarm, axes, frame, spin, v3 } from './swarm';

const ROWS = [2.2, 1.2, 0.2, -1, -2.6, -4.6, -7, -10, -14, -19, -26, -35, -47, -62, -80, -100], TALL = [-0.6, 0.7, 2, 3.6, 5.6, 7.2, 7.8, 7, 5.9, 5.3, 4.8, 4.5, 4.2, 4, 3.8, 3.6], HEAT = [1, 0.95, 0.75, 0.55, 0.5, 0.75, 0.55, 0.25, 0.1, 0.05, 0, 0, 0, 0, 0, 0], COLS = 31;
const q = new Spot(), c: Cross = { X: 0, Y: 0, a: 0 }, v = v3(), ax = axes();

export class Wave {
  readonly mesh: THREE.Mesh; readonly light = new THREE.PointLight(0xff6a1e, 0, 70, 1.35); readonly front = new THREE.Vector3(); private readonly pos: Float32Array; private readonly rocks: Swarm; private readonly foam: Emitter[] = []; private readonly smoke: Emitter; private t = 0;
  constructor(ctx: Ctx, private readonly track: Track) {
    const n = ROWS.length * COLS, g = new THREE.BufferGeometry(), uv = new Float32Array(n * 2), heat = new Float32Array(n), ix: number[] = []; this.pos = new Float32Array(n * 3);
    ROWS.forEach((s, r) => { for (let k = 0; k < COLS; k++) { const i = r * COLS + k; uv[i * 2] = (k / (COLS - 1) - 0.5) * 44; uv[i * 2 + 1] = s; heat[i] = HEAT[r]; if (r < ROWS.length - 1 && k < COLS - 1) ix.push(i, i + COLS, i + 1, i + 1, i + COLS, i + COLS + 1); } });
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('heat', new THREE.BufferAttribute(heat, 1)); g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, moltenMaterial('flow')); this.mesh.frustumCulled = false; ctx.scene.add(this.mesh, this.light); this.rocks = new Swarm(ctx.scene, prop('boulder'), paintMaterial(), 22, { cast: false });
    for (let i = 0; i < 3; i++) this.foam.push(ctx.fx.emitter('lava_foot', { scale: 1.7, area: 3, rate: 1.3 })); this.foam.push(ctx.fx.emitter('embers', { rate: 3.2, scale: 2, area: 6 })); this.smoke = ctx.fx.emitter('smoke_column', { rate: 1.3, scale: 1.5, area: 5 });
  }
  /** `ava`: metres of progress of the front; `near`: 0..1 how close the eyes are, for the light. */
  update(dt: number, ava: number, near: number, show: boolean): void {
    this.t += dt; const t = this.t, P = this.pos, tr = this.track; let o = 0; this.mesh.visible = show; this.rocks.begin(); for (const e of this.foam) e.active = show; this.smoke.active = show; this.light.intensity = show ? 1500 * near * (0.85 + 0.15 * Math.sin(t * 17) * Math.sin(t * 7)) : 0;
    if (show) {
      for (let r = 0; r < ROWS.length; r++) {
        const s = ava + ROWS[r] + Math.sin(t * 2.1 + r) * 0.2; tr.main.at(Math.max(0, s), q); const under = s < 0 ? s : 0, i = q.i, m = tr.main, land = q.around === AROUND.land, tube = q.ar > 1.7;
        cross(q, tube ? q.fr + q.rad * 1.35 : lipR(q), c); const XR = c.X, YR = c.Y; cross(q, tube ? -(q.fl + q.rad * 1.35) : -lipL(q), c); const XL = -c.X, YL = c.Y, wideR = land ? Math.min(m.extR[i], 20) : -0.3, wideL = land ? Math.min(m.extL[i], 20) : -0.3;
        for (let k = 0; k < COLS; k++) {
          const u = (k / (COLS - 1)) * 2 - 1, right = u > 0, a = Math.abs(u), lip = right ? XR : XL, W = lip + (right ? wideR : wideL), X = Math.sign(u) * a * W, over = Math.max(0, Math.abs(X) - lip), near2 = right ? m.nearR[i] : m.nearL[i];
          const n = noise3(X * 0.16, s * 0.12 + 40, t * 1.1), n2 = noise3(X * 0.45, s * 0.4, t * 2.2); let Y = TALL[r] * (0.72 + n * 0.55 - a * a * 0.16) + (n2 - 0.5) * (r < 9 ? 1.5 : 0.6);
          if (land && near2 < 0) Y += near2 * smooth(over / 7) - over * 0.2; else if (!land) Y = Math.min(Y, Math.max(right ? YR : YL, 1) + 5); if (r === 0) Y = Math.min(Y, (right ? YR : YL) * smooth(a) - 0.7);
          const fwd = r < 6 ? (n - 0.5) * 2.6 - a * a * 1.6 : 0; plane(q, X, Y, v); P[o] = v.x + q.tx * (fwd + under); P[o + 1] = v.y + q.ty * (fwd + under); P[o + 2] = v.z + q.tz * (fwd + under); o += 3;
        }
      }
      this.mesh.geometry.attributes.position.needsUpdate = true;
      for (let i = 0; i < 22; i++) { const f = (t * (0.32 + (i % 5) * 0.05) + i * 0.37) % 1, s = Math.max(0, ava + lerp(-17, 2.4, f)), x = (((i * 7.31) % 1) * 2 - 1) * 9, h = lerp(5.6, 0.6, smooth(f)) + Math.abs(Math.sin(f * 9 + i)) * 1.1; tr.main.at(s, q); plane(q, x, h, v); frame(q, 0, i, ax); spin(ax, 'x', t * 5 + i); this.rocks.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 0.34 + (i % 4) * 0.17); }
      for (let i = 0; i < 4; i++) { tr.main.at(Math.max(0, ava + (i === 3 ? -4 : 1.5)), q); plane(q, i === 3 ? 0 : (i - 1) * 7, i === 3 ? 7 : 0.8, v); this.foam[i].position.set(v.x, v.y, v.z); } tr.main.at(Math.max(0, ava - 24), q); plane(q, 0, 7, v); this.smoke.position.set(v.x, v.y, v.z);
      tr.main.at(Math.max(0, ava + 3), q); plane(q, 0, 4.4, v); this.light.position.set(v.x, v.y, v.z); this.front.set(v.x, v.y, v.z);
    }
    this.rocks.end();
  }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.rocks.mesh.dispose(); }
}
export const nearness = (gap: number): number => clamp(1 - (gap - 4) / 46);
