// Rapier (Rust → WASM) wrapped for this game: static level geometry, moving platforms, loose props, ray and shape queries.
// One Physics per mode. Everything runs at a fixed 60 Hz.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export { RAPIER };
export type Collider = RAPIER.Collider;

/** Collision groups: who I am. */
export const G = { WORLD: 1, CHARACTER: 2, DEBRIS: 4, SENSOR: 8, PROJECTILE: 16, NOCAM: 32 } as const;
/** Pack "I am `member`, I touch `filter`" for Rapier. */
export const groups = (member: number, filter: number): number => ((member << 16) | filter) >>> 0;

export type Surface = 'stone' | 'wood' | 'grass' | 'snow' | 'ice' | 'metal' | 'sand';

/** What a collider means to the game. Attach one with `physics.tag(collider, {...})`. */
export interface Tag {
  surface?: Surface;
  /** 0 = frictionless ice, 1 = normal. */
  grip?: number;
  /** Launches a character that lands on it: upward speed. */
  bounce?: number;
  /** Conveyor: world-space velocity added to whoever stands on it. */
  belt?: THREE.Vector3;
  mover?: Mover;
  /** Called by a motor on every step it stands here. */
  onStand?: (who: unknown) => void;
  /** Cannot be grabbed by the ledge climb. */
  noGrab?: boolean;
  /** Free for modes. */
  data?: unknown;
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const IDENT = { x: 0, y: 0, z: 0, w: 1 };

let ready: Promise<void> | null = null;
export const initPhysics = (): Promise<void> => (ready ??= RAPIER.init());

/** A body the game moves by hand: platforms, hammers, gates. Characters standing on it are carried. */
export class Mover {
  readonly pos = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  readonly prevPos = new THREE.Vector3();
  readonly prevQuat = new THREE.Quaternion();
  colliders: Collider[] = [];
  constructor(readonly body: RAPIER.RigidBody, readonly object: THREE.Object3D | null) {}

  /** Where the body will be after this fixed step. Call at most once per step. */
  moveTo(pos: THREE.Vector3, quat?: THREE.Quaternion): void {
    this.pos.copy(pos);
    this.body.setTranslation(pos, false);
    if (quat) { this.quat.copy(quat); this.body.setRotation(quat, false); }
  }
  /** Jump there without sweeping whatever is in between. */
  teleport(pos: THREE.Vector3, quat?: THREE.Quaternion): void {
    this.pos.copy(pos); this.prevPos.copy(pos);
    this.body.setTranslation(pos, false);
    if (quat) { this.quat.copy(quat); this.prevQuat.copy(quat); this.body.setRotation(quat, false); }
  }
  setEnabled(on: boolean): void { this.body.setEnabled(on); }
  /** How far the point `p` riding on this body travels during the current step. */
  displacementAt(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    _q.copy(this.prevQuat).invert();
    out.copy(p).sub(this.prevPos).applyQuaternion(_q).applyQuaternion(this.quat).add(this.pos).sub(p);
    return out;
  }
}

/** A loose dynamic body with a visual. */
export interface Loose { body: RAPIER.RigidBody; object: THREE.Object3D; prevPos: THREE.Vector3; prevQuat: THREE.Quaternion; pos: THREE.Vector3; quat: THREE.Quaternion }

export interface RayHit { dist: number; point: THREE.Vector3; normal: THREE.Vector3; collider: Collider; tag: Tag | undefined }

export class Physics {
  readonly world: RAPIER.World;
  private readonly tags = new Map<number, Tag>();
  private readonly movers: Mover[] = [];
  private readonly loose: Loose[] = [];
  private readonly ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  private readonly hit: RayHit = { dist: 0, point: new THREE.Vector3(), normal: new THREE.Vector3(), collider: null as unknown as Collider, tag: undefined };
  private readonly ground: RAPIER.RigidBody;
  /** One controller serves every character; motors reconfigure what they need per call. */
  readonly kcc: RAPIER.KinematicCharacterController;
  stepMs = 0;

  constructor(gravity = -30) {
    this.world = new RAPIER.World({ x: 0, y: gravity, z: 0 });
    this.world.timestep = 1 / 60;
    this.ground = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    this.kcc = this.world.createCharacterController(0.04);
    this.kcc.setUp({ x: 0, y: 1, z: 0 });
    this.kcc.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.kcc.setMinSlopeSlideAngle((56 * Math.PI) / 180);
    this.kcc.setApplyImpulsesToDynamicBodies(false);
  }

  tag(c: Collider, t: Tag): Collider { this.tags.set(c.handle, { ...this.tags.get(c.handle), ...t }); return c; }
  tagOf(c: Collider | null | undefined): Tag | undefined { return c ? this.tags.get(c.handle) : undefined; }

  private finish(desc: RAPIER.ColliderDesc, tag: Tag | undefined, body: RAPIER.RigidBody, member: number): Collider {
    desc.setCollisionGroups(groups(member, 0xffff));
    const c = this.world.createCollider(desc, body);
    if (tag) this.tags.set(c.handle, tag);
    return c;
  }

  // ---- Static level geometry ----
  box(center: THREE.Vector3Like, size: THREE.Vector3Like, quat: THREE.QuaternionLike = IDENT, tag?: Tag): Collider {
    return this.finish(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(center.x, center.y, center.z).setRotation(quat), tag, this.ground, G.WORLD);
  }
  cylinder(center: THREE.Vector3Like, radius: number, height: number, tag?: Tag): Collider {
    return this.finish(RAPIER.ColliderDesc.cylinder(height / 2, radius).setTranslation(center.x, center.y, center.z), tag, this.ground, G.WORLD);
  }
  /** Exact triangles. For big one-off shapes such as terrain, not for every rock. */
  mesh(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4 = _m.identity(), tag?: Tag): Collider {
    const p = geometry.getAttribute('position'), v = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(matrix); v[i * 3] = _v.x; v[i * 3 + 1] = _v.y; v[i * 3 + 2] = _v.z; }
    const idx = geometry.index ? new Uint32Array(geometry.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i);
    return this.finish(RAPIER.ColliderDesc.trimesh(v, idx, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES), tag, this.ground, G.WORLD);
  }
  /** Convex hull of a model part: rocks, ramps. */
  hull(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, tag?: Tag): Collider {
    const p = geometry.getAttribute('position'), v = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(matrix); v[i * 3] = _v.x; v[i * 3 + 1] = _v.y; v[i * 3 + 2] = _v.z; }
    const d = RAPIER.ColliderDesc.convexHull(v);
    if (!d) throw new Error('physics.hull: degenerate geometry');
    return this.finish(d, tag, this.ground, G.WORLD);
  }
  remove(c: Collider): void { this.tags.delete(c.handle); this.world.removeCollider(c, false); }

  // ---- Moving bodies ----
  /** Shapes are in the body's local space. The object, if given, is posed every frame with interpolation. */
  mover(object: THREE.Object3D | null, pos: THREE.Vector3Like, shapes: RAPIER.ColliderDesc[], o: { quat?: THREE.QuaternionLike; tag?: Tag; member?: number } = {}): Mover {
    // A “fixed” body on purpose: Rapier's character controller adds its own guess of a kinematic body's motion,
    // one step late, on top of the exact ride computed in CharacterMotor. Moved by hand it stays out of the way.
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(pos.x, pos.y, pos.z).setRotation(o.quat ?? IDENT));
    const m = new Mover(body, object);
    m.pos.copy(pos as THREE.Vector3); m.prevPos.copy(m.pos);
    if (o.quat) { m.quat.set(o.quat.x, o.quat.y, o.quat.z, o.quat.w); m.prevQuat.copy(m.quat); }
    for (const s of shapes) m.colliders.push(this.finish(s, { ...o.tag, mover: m }, body, o.member ?? G.WORLD));
    if (object) { object.position.copy(m.pos); object.quaternion.copy(m.quat); }
    this.movers.push(m);
    return m;
  }
  removeMover(m: Mover): void {
    const i = this.movers.indexOf(m);
    if (i < 0) return;
    this.movers.splice(i, 1);
    for (const c of m.colliders) this.tags.delete(c.handle);
    this.world.removeRigidBody(m.body);
  }
  /** Dynamic prop that tumbles: barrels, snowballs, broken platforms. */
  dynamic(object: THREE.Object3D, shape: RAPIER.ColliderDesc, o: { density?: number; restitution?: number; friction?: number; tag?: Tag; damping?: number } = {}): Loose {
    const p = object.position, q = object.quaternion;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinearDamping(o.damping ?? 0.05).setAngularDamping(o.damping ?? 0.3));
    this.finish(shape.setDensity(o.density ?? 0.5).setRestitution(o.restitution ?? 0.25).setFriction(o.friction ?? 0.7), o.tag, body, G.DEBRIS);
    const l: Loose = { body, object, prevPos: p.clone(), prevQuat: q.clone(), pos: p.clone(), quat: q.clone() };
    this.loose.push(l);
    return l;
  }
  removeLoose(l: Loose): void {
    const i = this.loose.indexOf(l);
    if (i < 0) return;
    this.loose.splice(i, 1);
    this.world.removeRigidBody(l.body);
  }

  // ---- Queries. The returned hit is reused: read it before the next query. ----
  cast(from: THREE.Vector3Like, dir: THREE.Vector3Like, max: number, filter: number = G.WORLD, skip?: Collider): RayHit | null {
    this.ray.origin.x = from.x; this.ray.origin.y = from.y; this.ray.origin.z = from.z;
    this.ray.dir.x = dir.x; this.ray.dir.y = dir.y; this.ray.dir.z = dir.z;
    const h = this.world.castRayAndGetNormal(this.ray, max, true, undefined, groups(0xffff, filter), skip);
    if (!h) return null;
    const r = this.hit;
    r.dist = h.timeOfImpact; r.collider = h.collider; r.tag = this.tags.get(h.collider.handle);
    r.point.set(from.x + dir.x * r.dist, from.y + dir.y * r.dist, from.z + dir.z * r.dist);
    r.normal.set(h.normal.x, h.normal.y, h.normal.z);
    return r;
  }
  private readonly ball = new RAPIER.Ball(0.3);
  /** Sweep a ball. Good for cameras, feet and projectiles. */
  sweepBall(from: THREE.Vector3Like, dir: THREE.Vector3Like, radius: number, max: number, filter: number = G.WORLD): RayHit | null {
    this.ball.radius = radius;
    const h = this.world.castShape(from, IDENT, dir, this.ball, 0, max, true, undefined, groups(0xffff, filter));
    if (!h) return null;
    const r = this.hit;
    r.dist = h.time_of_impact; r.collider = h.collider; r.tag = this.tags.get(h.collider.handle);
    r.point.set(h.witness1.x, h.witness1.y, h.witness1.z);
    r.normal.set(h.normal1.x, h.normal1.y, h.normal1.z);
    return r;
  }
  /** Is there anything solid inside this ball? */
  overlapsBall(at: THREE.Vector3Like, radius: number, filter: number = G.WORLD): boolean {
    this.ball.radius = radius;
    let found = false;
    this.world.intersectionsWithShape(at, IDENT, this.ball, () => { found = true; return false; }, undefined, groups(0xffff, filter));
    return found;
  }

  // ---- Stepping (called by the app) ----
  // One fixed step: beginStep() → mode.fixedUpdate() moves platforms FIRST, then characters → step().
  beginStep(): void {
    for (const m of this.movers) { m.prevPos.copy(m.pos); m.prevQuat.copy(m.quat); }
    for (const l of this.loose) { l.prevPos.copy(l.pos); l.prevQuat.copy(l.quat); }
  }
  step(): void {
    const t = performance.now();
    this.world.step();
    for (const l of this.loose) {
      if (l.body.isSleeping()) continue;
      const p = l.body.translation(), q = l.body.rotation();
      l.pos.set(p.x, p.y, p.z); l.quat.set(q.x, q.y, q.z, q.w);
    }
    this.stepMs = performance.now() - t;
  }
  /** Pose the visuals between the last two steps. */
  interpolate(alpha: number): void {
    for (const m of this.movers) if (m.object) { m.object.position.lerpVectors(m.prevPos, m.pos, alpha); m.object.quaternion.slerpQuaternions(m.prevQuat, m.quat, alpha); }
    for (const l of this.loose) { l.object.position.lerpVectors(l.prevPos, l.pos, alpha); l.object.quaternion.slerpQuaternions(l.prevQuat, l.quat, alpha); }
  }

  dispose(): void { this.world.free(); this.tags.clear(); this.movers.length = 0; this.loose.length = 0; }
}
