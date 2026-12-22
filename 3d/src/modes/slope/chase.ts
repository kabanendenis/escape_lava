// The camera behind a rider. It rides the track too (metres along, across and up), so it never cuts a corner through rock,
// goes round the loop with you and can swing about the rider to look back at the lava.
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smooth } from '../../core/math';
import type { Rider } from './sim';
import { AROUND, STICKY, Spot, cross, plane, uncross, type Cross, type Track, type V3 } from './track';

const q = new Spot(), c: Cross = { X: 0, Y: 0, a: 0 }, p: V3 = { x: 0, y: 0, z: 0 }, eye = new THREE.Vector3(), to = new THREE.Vector3(), up = new THREE.Vector3();

export class Chase {
  readonly camera = new THREE.PerspectiveCamera(66, 1, 0.8, 1800);
  /** 0 behind, π in front. */
  turn = 0; private angle = 0; private X = 0; private Y = 0; private fov = 66; private back = 7.4; private roll = 0; private path = 0; private kick = 0; private readonly u = new THREE.Vector3(0, 1, 0); private s = 0; private t = Math.random() * 50; private low = 0; private ahead = 0; private loop = 0; private dunk = 0;
  /** Two halves of the screen are narrow: a wider lens and a little more distance. */
  constructor(private readonly track: Track, private readonly narrow: boolean) {}
  snap(r: Rider, angle: number): void { this.path = r.path; this.X = r.c.X; this.Y = 0; this.angle = this.turn = angle; this.s = r.s; this.track.paths[r.path].at(r.s, q); this.u.set(q.ux, q.uy, q.uz); }
  bump(k: number): void { this.kick = Math.max(this.kick, k); }

  update(r: Rider, dt: number, alpha: number, shake: number, calm: boolean): void {
    const tr = this.track, k = r.mode === 'ride' ? (1 - alpha) / 60 : 0, s = r.s - r.v * k; this.t += dt;
    if (r.path !== this.path) { const from = this.path, b = tr.branches[(r.path || from) - 1]; this.X += r.path ? -b.o0 : b.o1; this.path = r.path; }
    const x = r.air || r.mode !== 'ride' ? r.X : r.c.X, y = r.air || r.mode !== 'ride' ? Math.max(-3, r.Y) : r.c.Y, fast = clamp((r.v - 16) / 32), boost = r.boostT > 0 ? 1 : 0;
    this.X = damp(this.X, x * 0.86, 9, dt); this.Y = damp(this.Y, y * (r.air ? 0.94 : 0.6), r.air ? 7.5 : 8, dt); this.s = Math.abs(s - this.s) > 40 ? s : damp(this.s, s, 60, dt); this.angle = dampAngle(this.angle, this.turn, 6.5, dt);
    this.back = damp(this.back, lerp(6.5, 5.1, fast) + boost * 1.3 + (r.giant > 0 ? 2.2 : 0) + (this.narrow ? 1.4 : 0), 4.5, dt); this.low = damp(this.low, fast, 2.5, dt); this.kick = damp(this.kick, 0, 5, dt);
    const ca = Math.cos(this.angle), sa = Math.sin(this.angle), D = this.back + this.dunk * 9, H = lerp(3.5, 2.6, this.low) + (r.giant > 0 ? 1.5 : 0) + (r.air ? 0.35 : 0) - this.kick * 0.5;
    // --- the eye
    const es = s - ca * D, dx = tr.reach(r.path, es, q); let X = this.X + sa * D * 0.9, Y = this.Y + H; const rim = q.rad * Math.sin(Math.min(1.571, q.ar)), lim = (X > 0 ? q.fr : q.fl) + rim - 0.8; if (dx === 0 && q.around !== AROUND.air) X = clamp(X, -lim, lim);
    if (q.ar > 1.7) { const f = X > 0 ? q.fr : q.fl, m = Math.max(0, Math.abs(X) - f), hh = Y - q.rad, l = Math.hypot(m, hh), R = q.rad - 1; if (l > R) { X = Math.sign(X) * (f + (m / l) * R); Y = q.rad + (hh / l) * R; } } else { cross(q, uncross(q, X, 0), c); Y = Math.max(Y, c.Y + 1.7); } this.dunk = damp(this.dunk, r.mode === 'lava' || r.mode === 'out' ? 1 : 0, 4, dt); Y += this.dunk * 5.5; if (q.around === AROUND.cave) Y = Math.min(Y, 8.2);
    plane(q, X + dx, Y, p); eye.set(p.x, p.y, p.z); up.set(q.ux, q.uy, q.uz); const over = es < 0 && r.path === 0 ? es : 0; eye.x += q.tx * over; eye.y += q.ty * over; eye.z += q.tz * over;
    // --- what it looks at: ahead of the rider, into the bend
    this.ahead = damp(this.ahead, tr.paths[r.path].kh[Math.min(tr.paths[r.path].n - 1, Math.max(0, Math.round(s + 16)))] * 130, 2.6, dt);
    this.loop = damp(this.loop, tr.paths[r.path].flag[r.q.i] & STICKY ? 1 : 0, 3, dt); const L = ca > 0 ? lerp(9, 13, fast) * ca * (1 - this.loop * 0.5) : 4 * ca, ts = s + L, d2 = tr.reach(r.path, ts, q); plane(q, this.X + d2 + (ca > 0 ? this.ahead * 0.5 : 0), this.Y * 0.9 + lerp(1.5, 1.15, this.low) + (ca < 0 ? 0.5 : 0) + (r.air ? 0.4 : 0), p); to.set(p.x, p.y, p.z);
    this.u.lerp(up, 1 - Math.exp(-10 * dt)).normalize(); const cam = this.camera; cam.position.copy(eye); cam.up.copy(this.u); cam.lookAt(to);
    // --- leaning, trembling, opening the lens
    this.roll = damp(this.roll, (r.air ? 0 : -r.ctl.steer * 0.045 - r.drift * 0.055) * ca, 5, dt); cam.rotateZ(calm ? this.roll * 0.4 : this.roll);
    const j = (calm ? 0.3 : 1) * (shake * shake * 0.6 + fast * fast * 0.018 + boost * 0.02), a = this.t * 31; cam.position.x += Math.sin(a * 1.13) * j; cam.position.y += Math.sin(a * 1.71 + 2) * j; cam.rotateZ(Math.sin(a * 0.93 + 4) * j * 0.05);
    this.fov = damp(this.fov, 62 + smooth(fast) * (calm ? 9 : 20) + boost * (calm ? 3 : 9) + (this.narrow ? 6 : 0), boost ? 7 : 3, dt); if (Math.abs(this.fov - cam.fov) > 0.05) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
