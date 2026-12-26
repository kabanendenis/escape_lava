// A rider you believe in: sideways on the board, knees that take the bumps, arms that balance, a head that watches the road.
// The feet are glued to the board and everything between is worked out from there, so no pose is ever a canned clip.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { clamp, damp, lerp, smooth } from '../../core/math';
import { Character } from '../../game/character';
import type { CharacterMotor } from '../../game/motor';
import { makeBoard } from '../../game/boards';
import type { Rider } from './sim';

const STANCE = -1.36, HIGH = 1.1, HOVER = 0.5;
const V = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const X = V(), Y = V(), Z = V(), M = new THREE.Matrix4(), A = V(), B = V(), C = V(), D = V(), E = V(), T = V(), KNEE = V(), AX = V(), Q = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), QP = new THREE.Quaternion(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QC = new THREE.Quaternion(), S = V(), W = V();
type Limb = [THREE.Object3D, THREE.Object3D, THREE.Object3D];

/** Two bones reach for a point; `pole` is where the knee or elbow wants to go. With `keep` the hand or foot holds its own direction. */
function reach([a, b, c]: Limb, to: THREE.Vector3, pole: THREE.Vector3, keep: boolean): void {
  a.matrixWorld.decompose(A, QA, S); b.matrixWorld.decompose(B, QB, S); c.matrixWorld.decompose(C, QC, S); a.parent!.matrixWorld.decompose(W, QP, S);
  const la = A.distanceTo(B), lb = B.distanceTo(C); D.subVectors(to, A); const d = clamp(D.length(), Math.abs(la - lb) + 0.02, (la + lb) * 0.995); D.normalize();
  E.copy(pole).addScaledVector(D, -pole.dot(D)).normalize(); const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
  KNEE.copy(A).addScaledVector(D, x).addScaledVector(E, h); T.copy(A).addScaledVector(D, d);
  Q1.setFromUnitVectors(X.subVectors(B, A).normalize(), Y.subVectors(KNEE, A).normalize()); QA.premultiply(Q1); a.quaternion.copy(Q.copy(QP).invert().multiply(QA));
  X.subVectors(C, B).normalize().applyQuaternion(Q1); Q2.setFromUnitVectors(X, Y.subVectors(T, KNEE).normalize()); QB.premultiply(Q1).premultiply(Q2); b.quaternion.copy(Q.copy(QA).invert().multiply(QB));
  if (keep) c.quaternion.copy(Q.copy(QB).invert().multiply(QC));
}
/** Turn a bone about an axis of the world. */
function turn(o: THREE.Object3D, axis: THREE.Vector3, angle: number): void {
  o.parent!.matrixWorld.decompose(W, QP, S); Q1.setFromAxisAngle(axis, angle); Q.copy(QP).invert().multiply(Q1).multiply(QP); o.quaternion.premultiply(Q); o.updateWorldMatrix(false, false);
}

export class Figure {
  readonly rig = new THREE.Group(); private readonly pivot = new THREE.Group(); private readonly inner = new THREE.Group(); readonly char: Character; readonly board: THREE.Object3D;
  private readonly legs: [Limb, Limb]; private readonly arms: [Limb, Limb]; private readonly hips: THREE.Object3D; private readonly spine: THREE.Object3D; private readonly chest: THREE.Object3D; private readonly head: THREE.Object3D; private readonly hipY: number;
  private readonly motor = { at: (_a: number, o: THREE.Vector3): THREE.Vector3 => o.set(0, 0, 0), stepLift: 0, prevYaw: STANCE, yaw: STANCE, grounded: true, pace: 0, state: 'walk' };
  private lean = 0; private sink = 0.3; private sinkV = 0; private pitch = 0; private up = 0; private tuck = 0; private size = 1; private t = Math.random() * 9; private flail = 0; private look = 0; private cheer = 0; private grab = 0; private wasAir = false; private boardYaw = 0; private flat = 1;
  /** Every bone the pose touches, with the turn the clip gave it. The mixer only writes what changed, so without this the pose would be added to itself frame after frame. */
  private readonly clean: { o: THREE.Object3D; q: THREE.Quaternion }[];
  /** Tail of the board, both corners, for ribbons and spray. */
  readonly tailL = V(); readonly tailR = V(); readonly top = V(); readonly at = V(); readonly fwd = V(0, 0, 1);
  constructor(ctx: Ctx, readonly r: Rider, decorations: string[], armour = 0) {
    this.char = new Character(ctx, { skin: r.init.skin, decorations, armour, marker: false }); this.char.pose = 'Idle_A'; this.board = makeBoard(r.init.board);
    this.inner.add(this.char.root, this.board); this.pivot.add(this.inner); this.rig.add(this.pivot); this.pivot.position.y = HIGH; this.inner.position.y = -HIGH; ctx.scene.add(this.rig);
    const g = (n: string): THREE.Object3D => this.char.model.getObjectByName(n) ?? this.char.model;
    this.hips = g('hips'); this.spine = g('spine'); this.chest = g('chest'); this.head = g('head'); this.hipY = this.hips.position.y;
    this.legs = [[g('upperlegl'), g('lowerlegl'), g('footl')], [g('upperlegr'), g('lowerlegr'), g('footr')]]; this.arms = [[g('upperarml'), g('lowerarml'), g('wristl')], [g('upperarmr'), g('lowerarmr'), g('wristr')]];
    this.clean = [this.hips, this.spine, this.chest, this.head, ...this.legs.flat(), ...this.arms.flat()].map((o) => ({ o, q: o.quaternion.clone() }));
  }
  /** Springs fed by what just happened. */
  bump(k: number): void { this.sinkV += k; }

  update(dt: number, alpha: number, o: { back?: boolean; happy?: boolean; far?: boolean } = {}): void {
    const r = this.r, st = r.helpless ? 0 : r.ctl.steer; this.t += dt; const t = this.t;
    // --- where
    lerp3(this.at, r.p0, r.p1, alpha); lerp3(Z, r.f0, r.f1, alpha).normalize(); lerp3(Y, r.u0, r.u1, alpha); X.crossVectors(Y, Z).normalize(); Y.crossVectors(Z, X); M.makeBasis(X, Y, Z); this.rig.position.copy(this.at); this.rig.quaternion.setFromRotationMatrix(M); this.fwd.copy(Z);
    const stunned = r.stunT > 0 || r.mode === 'lost' || r.mode === 'spat' || r.mode === 'ball' || r.mode === 'lava' || r.mode === 'out';
    this.flat = damp(this.flat, r.stun === 'flat' && r.stunT > 0.25 ? 0.16 : 1, r.stun === 'flat' ? 26 : 9, dt); this.size = damp(this.size, r.giant > 0 ? 2.15 : 1, 7, dt); this.rig.scale.set(this.size * (1 + (1 - this.flat) * 0.55), this.size * this.flat, this.size * (1 + (1 - this.flat) * 0.35));

    // --- springs
    if (this.wasAir && !r.air) this.sinkV += 3.4; if (!this.wasAir && r.air) this.sinkV -= 2.4; this.wasAir = r.air;
    this.tuck = damp(this.tuck, r.ctl.tuck && !r.air && !stunned ? 1 : 0, 7, dt); this.grab = damp(this.grab, r.trick === 'grab' ? 1 : 0, 14, dt); this.flail = damp(this.flail, stunned ? 1 : 0, 9, dt); this.cheer = damp(this.cheer, o.happy ? 1 : 0, 4, dt);
    const want = 0.3 + r.charge * 0.55 + this.tuck * 0.42 + Math.abs(this.lean) * 0.45 + this.grab * 0.6 + (r.air ? -0.12 : 0) + (r.trick && r.trick !== 'grab' ? 0.5 : 0) - this.cheer * 0.2;
    this.sinkV += ((want - this.sink) * 190 - this.sinkV * 17) * dt; this.sink = clamp(this.sink + this.sinkV * dt, 0, 1.15);
    this.lean = damp(this.lean, clamp(st * 0.32 + r.drift * 0.3 + r.yaw * 0.12, -0.72, 0.72) * (r.air ? 0.6 : 1), r.drift ? 9 : 7, dt); this.boardYaw = damp(this.boardYaw, -r.drift * 0.42 - st * 0.1, 8, dt);
    this.pitch = damp(this.pitch, r.air && !stunned ? clamp(r.vY * 0.028, -0.4, 0.42) : r.boostT > 0 ? 0.13 : 0, 8, dt); this.up = damp(this.up, r.air ? clamp(0.35 + r.vY * 0.05, 0.15, 1) : 0, 8, dt);

    // --- somersaults, spins and falls, round the belt
    let rx = -this.pitch, ry = this.boardYaw, rz = this.lean, lift = 0;
    if (r.trick) { const k = r.trickT / r.trickLen + (alpha - 1) / 60 / r.trickLen, e = smooth(clamp(k)) * Math.PI * 2; if (r.trick === 'flip') rx += e; else if (r.trick === 'backflip') rx -= e; else if (r.trick === 'spinL') ry += e; else if (r.trick === 'spinR') ry -= e; }
    rz += this.grab * -0.55; rx += this.grab * 0.2;
    if (r.stunT > 0) { if (r.stun === 'spin') ry += (1 - (1 - clamp(r.stunT / 1.05)) ** 2) * -Math.PI * 4; else if (r.stun === 'tumble') { rx += (1 - clamp(r.stunT / 0.95)) * Math.PI * 4; lift = Math.sin(clamp(r.stunT / 0.95) * Math.PI) * 0.7; } else if (r.stun === 'fly') { rx -= t * 7; ry += t * 3; } }
    if (r.mode === 'spat') rx += t * 11; else if (r.mode === 'lost') { rx += r.modeT * 5; rz += r.modeT * 2; } else if (r.mode === 'lava' || r.mode === 'out') { rz += Math.sin(t * 7) * 0.3; rx += Math.sin(t * 9) * 0.2; } else if (r.mode === 'ball') rx += (r.ball?.spin ?? 0);
    this.pivot.rotation.set(rx, ry, rz, 'YXZ'); this.pivot.position.y = HIGH + lift;
    const hover = HOVER + Math.sin(t * 5.3) * 0.035 + (r.air ? 0.06 : 0) - clamp(this.sinkV * 0.012, -0.08, 0.12); this.board.position.y = hover; this.board.rotation.z = this.lean * 0.35;

    // --- the clip underneath only breathes
    if (!o.far || ((this.t * 60) | 0) % 3 === 0) {
      for (const b of this.clean) b.o.quaternion.copy(b.q);
      this.char.update(dt, alpha, this.motor as unknown as CharacterMotor); for (const b of this.clean) b.q.copy(b.o.quaternion);
      this.char.root.position.y = hover - 0.02; this.char.root.rotation.y = STANCE; this.pose(o.back ? 1 : 0, dt);
    }
    // --- places other things ask for
    this.rig.updateWorldMatrix(false, false); this.board.updateWorldMatrix(true, false); const m = this.board.matrixWorld;
    this.tailL.set(0.42, -0.12, -1.35).applyMatrix4(m); this.tailR.set(-0.42, -0.12, -1.35).applyMatrix4(m); this.top.set(0, 2.75, 0).applyMatrix4(this.rig.matrixWorld);
  }

  private pose(back: number, dt: number): void {
    const k = this.sink, t = this.t, l = this.lean, f = this.flail; this.look = damp(this.look, back, 9, dt);
    this.hips.position.y = this.hipY - 0.1 - k * 0.15; this.rig.updateMatrixWorld(true);
    // axes of the rider's own space in the world: left, up, forward
    const e = this.pivot.matrixWorld.elements; X.set(e[0], e[1], e[2]).normalize(); Y.set(e[4], e[5], e[6]).normalize(); Z.set(e[8], e[9], e[10]).normalize(); LEFT.copy(X); UP.copy(Y); FWD.copy(Z);
    // bend at the waist against the lean, twist towards the road
    turn(this.hips, FWD, 0.1 + k * 0.16); turn(this.spine, LEFT, 0.1 + k * 0.34 + this.tuck * 0.32 - this.up * 0.12); turn(this.spine, FWD, -l * 0.62 + k * 0.12);
    this.chest.updateWorldMatrix(false, false); turn(this.chest, UP, 0.42 - this.look * 0.5 + this.boardYaw * -0.4); this.head.updateWorldMatrix(false, false); turn(this.head, UP, 0.72 - this.look * 1.9 - l * 0.5); turn(this.head, LEFT, -0.12 - k * 0.28 - this.tuck * 0.25 + Math.sin(t * 2.1) * 0.03);
    this.rig.updateMatrixWorld(true);
    // --- feet on the board
    const m = this.board.matrixWorld;
    for (const i of [0, 1] as const) { const s = i ? -1 : 1; TO.set(0.04, 0.16, s * 0.4).applyMatrix4(m); POLE.copy(LEFT).multiplyScalar(-1).addScaledVector(FWD, s * 0.75).addScaledVector(UP, 0.35); reach(this.legs[i], TO, POLE, true); }
    // --- hands: a direction from the shoulder, mixed from what the body is doing
    for (const i of [0, 1] as const) {
      const s = i ? -1 : 1, w = Math.sin(t * 2.6 + i * 2) * 0.09, limb = this.arms[i];
      let x = i ? 0.12 : -0.3, y = (i ? 0.12 : -0.18) + w + Math.abs(l) * 0.15, z = s * 0.95; // balance
      const inner = l > 0 ? -1 : 1, low = clamp((Math.abs(l) - 0.22) * 2.6); // carving: one hand down to the ground, one up
      if (i === 0) { x = lerp(x, inner * 0.75, low * 0.7); y = lerp(y, inner < 0 ? -0.85 : 0.45, low * 0.8); } else { x = lerp(x, inner * -0.35, low * 0.6); y = lerp(y, 0.55, low * 0.7); }
      x = lerp(x, -0.25, this.tuck); y = lerp(y, -0.5, this.tuck); z = lerp(z, i ? -0.9 : 0.75, this.tuck);
      x = lerp(x, 0.1, clamp(this.r.charge * 1.2)); y = lerp(y, -0.75, clamp(this.r.charge * 1.2)); z = lerp(z, -0.6, clamp(this.r.charge * 1.2));
      y = lerp(y, 0.62, this.up * 0.8); if (this.cheer > 0.01) { x = lerp(x, Math.sin(t * 9 + i * 1.5) * 0.35, this.cheer); y = lerp(y, 1.1, this.cheer); z = lerp(z, s * 0.4, this.cheer); }
      if (f > 0.01) { const a = t * 15 + i * Math.PI; x = lerp(x, Math.cos(a) * 0.5, f); y = lerp(y, 0.75 + Math.sin(a) * 0.5, f); z = lerp(z, s * 0.6, f); }
      TO.setFromMatrixPosition(limb[0].matrixWorld); limb[0].getWorldScale(S); E.set(0, 0, 0).addScaledVector(LEFT, x).addScaledVector(UP, y).addScaledVector(FWD, z).normalize(); const g = i ? 0 : this.grab;
      TO.addScaledVector(E, 0.46 * S.x); if (g > 0.01) TO.lerp(C.set(-0.5, 0.02, 0.35).applyMatrix4(m), g);
      POLE.copy(UP).multiplyScalar(-1).addScaledVector(LEFT, 0.5); reach(limb, TO, POLE, false);
    }
  }
  dispose(): void { this.char.dispose(); this.rig.removeFromParent(); }
}
const LEFT = V(), UP = V(), FWD = V(), TO = V(), POLE = V();
const lerp3 = (o: THREE.Vector3, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, t: number): THREE.Vector3 => o.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
