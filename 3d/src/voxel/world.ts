// The block world: owns the blocks, the workers, the meshes and the light texture, and is the only thing a game mode talks to.
import * as THREE from 'three';
import { B, DEFS, FALLS, FLOODABLE, LAYERS, OPAQUE, SHAPES, SHAPE, SOLID, isLadder, isTorch } from './blocks';
import { Grid, type Dims } from './grid';
import { FULL, LavaEvent, SEA } from './fluid';
import { S } from './mesher';
import { SectionBatch } from './batch';
import { VoxelMaterials, createUniforms, type VoxelUniforms } from './material';
import { Cubes } from './entities';
import { Flames } from './flames';
import { BlockCursor } from './cursor';
import { moveBox, newMoveResult, newRayHit, raycast, type MoveResult, type RayHit, type Vec } from './physics';
import { stamp, type StampName } from './stamps';
import type { Edits, LightReply, MeshJob, MeshReply, SimJob, SimReply, LightJob } from './protocol';
import type { TerrainOptions, TerrainResult } from './terrain';

export interface VoxelOptions {
  renderer: THREE.WebGLRenderer;
  dims?: Dims;
  terrain?: TerrainOptions;
  /** Ready blocks instead of generated terrain. */
  blocks?: Uint8Array;
  /** Lava that is there from the start, with `blocks`: 1..240 per block. */
  lava?: Uint8Array;
  /** 1 = a player built it (it can melt), with `blocks`. */
  placed?: Uint8Array;
  /** 'lava': the world stands in a lava sea at seaLevel. */
  sea?: 'lava' | 'none'; seaLevel?: number;
  /** Texture size in pixels: 64 or 128. */
  tile?: 32 | 64 | 128;
  /** Loose foliage on leaves. */
  fancyLeaves?: boolean;
  /** Direction towards the sun, for the far shadows. */
  sun?: THREE.Vector3;
  /** Draw the lava sea beyond the edge of the world. */
  seaPlane?: boolean;
  workers?: number;
}
/** Everything a mode may want to hear about. Positions are block coordinates unless noted. */
export interface VoxelCallbacks {
  onBreak?(id: number, x: number, y: number, z: number): void;
  onPlace?(id: number, x: number, y: number, z: number): void;
  onExplode?(x: number, y: number, z: number, r: number, destroyed: number): void;
  onPickup?(id: number, x: number, y: number, z: number): void;
  onLand?(id: number, x: number, y: number, z: number): void;
  onLava?(what: 'steam' | 'ignite' | 'burnout' | 'melt' | 'freeze' | 'soak' | 'bake', x: number, y: number, z: number): void;
}
export interface VoxelStats {
  genMs: number; paintMs: number; lightInitMs: number; loadMs: number;
  /** Worker time per section, running average and worst. */
  meshMs: number; meshWorst: number; meshCount: number; lavaMeshMs: number; simMs: number; simWorst: number; lightMs: number; activeLava: number;
  /** Main-thread time of the last update()+fixedUpdate, and the worst since resetPeaks(). */
  mainMs: number; mainWorst: number; quads: number; sections: number; pending: number; cubes: number;
  /** ms from an edit to its mesh being on screen. */
  editMs: number; editWorst: number;
}

interface Section {
  i: number; x: number; y: number; z: number; dirty: 0 | 1 | 2; since: number; sent: number; shown: number; flying: number; lavaDirty: boolean; lavaFlying: boolean;
  /** Rounds spent waiting for a mesh, so that busy sections near the player cannot starve the far ones. */
  wait: number; lavaWait: number; rank: number;
}
interface Batch { left: number; apply: (() => void)[]; at: number }

const tmpV = new THREE.Vector3();
/** Growing list of (block, value) pairs; `take` hands out a copy for a worker and empties it. */
class Changes {
  n = 0; private i = new Int32Array(4096); private v = new Uint8Array(4096);
  push(i: number, v: number): void { if (this.n === this.i.length) { const a = new Int32Array(this.n * 2), b = new Uint8Array(this.n * 2); a.set(this.i); b.set(this.v); this.i = a; this.v = b; } this.i[this.n] = i; this.v[this.n++] = v; }
  take(): { idx: Int32Array; val: Uint8Array } { const r = { idx: this.i.slice(0, this.n), val: this.v.slice(0, this.n) }; this.n = 0; return r; }
}

export class VoxelWorld {
  readonly group = new THREE.Group();
  readonly uniforms: VoxelUniforms = createUniforms();
  readonly materials: VoxelMaterials;
  readonly cursor: BlockCursor;
  readonly cubes: Cubes;
  readonly on: VoxelCallbacks = {};
  /** 1 = built by a player. Kept for saving and for counting what is left of a house. */
  readonly made: Uint8Array;
  /** Put a set here to learn which blocks have changed since it was last emptied. */
  touched: Set<number> | null = null;
  grid!: Grid;
  /** Lava per block: 0 none, 1..240 level, 255 the tide. */
  lava!: Uint8Array;
  spots: TerrainResult['spots'] | null = null;
  /** Simulation steps per second. */
  simRate = 10;
  readonly stats: VoxelStats = { genMs: 0, paintMs: 0, lightInitMs: 0, loadMs: 0, meshMs: 0, meshWorst: 0, meshCount: 0, lavaMeshMs: 0, simMs: 0, simWorst: 0, lightMs: 0, activeLava: 0, mainMs: 0, mainWorst: 0, quads: 0, sections: 0, pending: 0, cubes: 0, editMs: 0, editWorst: 0 };

  private readonly dims: Dims; private readonly renderer: THREE.WebGLRenderer; private readonly opts: VoxelOptions;
  private sections: Section[] = []; private nx: number; private ny: number; private nz: number;
  /** One batch per pass: opaque, cutout, translucent, lava. */
  private batches: SectionBatch[] = []; private order!: Int32Array;
  private pool: { w: Worker; busy: number }[] = []; private jobs = new Map<number, (r: MeshReply) => void>(); private jobId = 0;
  private sim: Worker; private simBusy = false; private simInbox: SimReply[] = []; private simClock = 0;
  private lightW: Worker; private lightBusy = false; private lightMore = false; private light!: Uint8Array; private lightTex!: THREE.Data3DTexture; private sunTex!: THREE.DataTexture; private lightQueue: { bricks: Int32Array; data: Uint8Array; at: number }[] = [];
  private simEdits = { idx: [] as number[], id: [] as number[], placed: [] as number[] }; private lightEdits = new Changes(); private lightLava = new Changes(); private meshEdits = new Changes(); private meshLava = new Changes(); private lightBricks!: Uint8Array; private brickSet!: Uint8Array;
  private inbox: (() => void)[] = [];
  private focus = new THREE.Vector3(); private time = 0; private now = 0;
  private flames: Flames; private plane: THREE.Mesh | null = null; private dead = false;
  private seaShown: number; private seaGoal: number; private seaSpeed = 0.25; private seaMeshed = -1;
  private flashes: { x: number; y: number; z: number; r: number; color: THREE.Vector3; t: number; life: number }[] = []; private held: { v: THREE.Vector4; c: THREE.Vector3 } | null = null;
  private busyMs = 0; private sunDir = new THREE.Vector3(0.5, 0.7, 0.4).normalize(); private sunChanged = false;
  private ray = newRayHit(); private mv = newMoveResult();

  private constructor(o: VoxelOptions) {
    this.opts = o; this.renderer = o.renderer; this.dims = o.dims ?? { w: 192, h: 96, d: 192 }; const { w, h, d } = this.dims;
    if (w % S || h % S || d % S) throw new Error(`voxel world size must be a multiple of ${S}`);
    this.nx = w / S; this.ny = h / S; this.nz = d / S; this.group.name = 'voxel-world';
    this.materials = new VoxelMaterials(this.uniforms, o.tile ?? 128); this.uniforms.uDims.value.set(w, h, d);
    this.seaShown = this.seaGoal = o.sea === 'none' ? 0 : o.seaLevel ?? 9; this.uniforms.uSea.value = this.seaShown; if (o.sun) this.sunDir.copy(o.sun).normalize();
    const n = o.workers ?? Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 3));
    for (let i = 0; i < n; i++) { const wk = new Worker(new URL('./mesh.worker.ts', import.meta.url), { type: 'module' }), slot = { w: wk, busy: 0 }; wk.onmessage = (e: MessageEvent<MeshReply>) => { slot.busy--; const f = this.jobs.get(e.data.id); if (e.data.kind !== 'lava') this.jobs.delete(e.data.id); f?.(e.data); }; this.pool.push(slot); }
    this.sim = new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' }); this.lightW = new Worker(new URL('./light.worker.ts', import.meta.url), { type: 'module' });
    this.grid = new Grid(this.dims); this.lava = new Uint8Array(this.grid.blocks.length); this.made = new Uint8Array(this.grid.blocks.length); if (o.placed) this.made.set(o.placed);
    this.cubes = new Cubes(this.grid, this.materials, {
      land: (id, x, y, z) => this.landed(id, x, y, z), tnt: (x, y, z, p) => { this.explode(x, y, z, p); }, picked: (id, x, y, z) => this.on.onPickup?.(id, x, y, z),
      lavaAt: (x, y, z) => this.lavaDepth(x, y, z), sizzle: (x, y, z) => this.on.onLava?.('burnout', x, y, z),
    });
    this.flames = new Flames(this.uniforms); this.cursor = new BlockCursor(this.materials); this.group.add(this.cubes.mesh, this.flames.mesh, this.cursor.group);
  }

  // ---- loading ---------------------------------------------------------------------------------------------------
  static async create(o: VoxelOptions, progress: (p: number) => void = () => {}): Promise<VoxelWorld> {
    const v = new VoxelWorld(o); await v.load(progress); return v;
  }
  private job(m: Extract<MeshJob, { kind: 'solid' | 'paint' | 'noise' }>, done: (r: MeshReply) => void): void { let s = this.pool[0]; for (const p of this.pool) if (p.busy < s.busy) s = p; s.busy++; this.jobs.set(m.id, done); s.w.postMessage(m); }
  private ask<T extends MeshReply>(m: Extract<MeshJob, { kind: 'paint' | 'noise' }>): Promise<T> { return new Promise((ok) => this.job(m, (r) => ok(r as T))); }

  private async load(progress: (p: number) => void): Promise<void> {
    const t0 = performance.now(), { opts: o, dims, uniforms: u } = this, tile = o.tile ?? 128, sea = o.sea ?? 'lava', seaLevel = this.seaShown;
    let done = 0; const tick = (k: number): void => { done += k; progress(Math.min(1, done)); };
    // Paint textures and build the land at the same time.
    const albedo = new Uint8Array(tile * tile * 4 * LAYERS.length), normal = new Uint8Array(albedo.length), step = 4, paints: Promise<void>[] = [];
    for (let l = 0; l < LAYERS.length; l += step) paints.push(this.ask<Extract<MeshReply, { kind: 'paint' }>>({ kind: 'paint', id: ++this.jobId, size: tile, from: l, to: Math.min(LAYERS.length, l + step) }).then((r) => { albedo.set(r.albedo, r.from * tile * tile * 4); normal.set(r.normal, r.from * tile * tile * 4); tick(0.25 * step / LAYERS.length); }));
    const noise = this.ask<Extract<MeshReply, { kind: 'noise' }>>({ kind: 'noise', id: ++this.jobId, size: 256 });
    const world = await new Promise<Extract<SimReply, { kind: 'world' }>>((ok) => {
      this.sim.onmessage = (e: MessageEvent<SimReply>) => { if (e.data.kind === 'world') ok(e.data); };
      const m: SimJob = o.blocks ? { kind: 'load', dims, blocks: o.blocks, lava: o.lava ?? new Uint8Array(o.blocks.length), placed: o.placed, sea, seaLevel } : { kind: 'generate', dims, options: o.terrain ?? {}, sea, seaLevel }; this.sim.postMessage(m);
    });
    this.sim.onmessage = (e: MessageEvent<SimReply>) => { this.simInbox.push(e.data); this.simBusy = false; };
    this.stats.genMs = world.ms; tick(0.25); this.grid.blocks.set(world.blocks); this.lava.set(world.lava); this.spots = world.spots; this.pool.forEach((p, i) => { const m: MeshJob = { kind: 'world', dims, blocks: world.blocks, lava: world.lava, me: i, of: this.pool.length, fancy: o.fancyLeaves ?? true }; p.w.postMessage(m); });
    const lit = new Promise<Extract<LightReply, { kind: 'init' }>>((ok) => { this.lightW.onmessage = (e: MessageEvent<LightReply>) => { if (e.data.kind === 'init') ok(e.data); }; const m: LightJob = { kind: 'init', dims, blocks: world.blocks, lava: world.lava, sun: [this.sunDir.x, this.sunDir.y, this.sunDir.z] }; this.lightW.postMessage(m, [world.blocks.buffer, world.lava.buffer]); });
    const { w, h, d } = dims;
    for (let y = 0; y < this.ny; y++) for (let z = 0; z < this.nz; z++) for (let x = 0; x < this.nx; x++) this.sections.push({ i: this.sections.length, x: x * S, y: y * S, z: z * S, dirty: 0, since: 0, sent: 0, shown: 0, flying: 0, lavaDirty: false, lavaFlying: false, wait: 0, lavaWait: 0, rank: 0 });
    this.makeBatches();
    const all: Promise<void>[] = this.sections.map((s) => new Promise((ok) => this.meshSolid(s, null, () => { tick(0.3 / this.sections.length); ok(); }))); all.push(new Promise((ok) => this.meshLavaSections(this.sections, ok)));
    this.seaMeshed = Math.floor(this.seaShown * 4);
    const arr = (data: Uint8Array, srgb: boolean): THREE.DataArrayTexture => { const t = new THREE.DataArrayTexture(data, tile, tile, LAYERS.length); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy()); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
    const nz = await noise; await Promise.all(paints); this.stats.paintMs = performance.now() - t0; u.tAlbedo.value = arr(albedo, true); u.tNormal.value = arr(normal, false);
    const nt = new THREE.DataTexture(nz.data, 256, 256); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.magFilter = THREE.LinearFilter; nt.minFilter = THREE.LinearMipmapLinearFilter; nt.generateMipmaps = true; nt.anisotropy = 4; nt.needsUpdate = true; u.tNoise.value = nt;
    const li = await lit; tick(0.2); this.stats.lightInitMs = li.ms; this.light = li.light; this.lightBricks = new Uint8Array(li.light.length); this.brickSet = new Uint8Array(li.light.length / 16384); const lt = new THREE.Data3DTexture(li.light, w, d, h); lt.format = THREE.RGBAFormat; lt.type = THREE.UnsignedByteType; lt.magFilter = lt.minFilter = THREE.LinearFilter; lt.wrapS = lt.wrapT = lt.wrapR = THREE.ClampToEdgeWrapping; lt.unpackAlignment = 4; lt.needsUpdate = true; this.lightTex = lt; u.tLight.value = lt;
    const st = new THREE.DataTexture(li.sun, w, d, THREE.RedFormat); st.magFilter = st.minFilter = THREE.LinearFilter; st.unpackAlignment = 1; st.needsUpdate = true; this.sunTex = st; u.tSun.value = st;
    this.lightW.onmessage = (e: MessageEvent<LightReply>) => { const r = e.data; if (r.kind !== 'update') return; this.lightBusy = false; this.lightMore = r.more; this.stats.lightMs = r.ms; if (r.bricks.length) this.lightQueue.push({ bricks: r.bricks, data: r.data, at: 0 }); if (r.sun) { (this.sunTex.image.data as Uint8Array).set(r.sun); this.sunTex.needsUpdate = true; } };
    await Promise.all(all); for (const f of this.inbox.splice(0)) f(); this.batches[0].reserve(1.25, 12000); this.batches[1].reserve(1.15, 6000); this.batches[2].reserve(1.2, 1500); this.batches[3].reserve(2, 24000);
    for (const t of [u.tAlbedo.value, u.tNormal.value, nt, lt, st]) this.renderer.initTexture(t as THREE.Texture);
    for (let i = 0; i < this.grid.blocks.length; i++) { const id = this.grid.blocks[i]; if (isTorch(id)) this.flame(i, id); }
    if ((o.seaPlane ?? true) && sea === 'lava') { const g = new THREE.PlaneGeometry(1600, 1600, 1, 1); g.rotateX(-Math.PI / 2); g.translate(w / 2, 0, d / 2); const p = this.plane = new THREE.Mesh(g, this.materials.lavaPlane); p.frustumCulled = false; p.name = 'voxel-sea'; this.group.add(p); }
    this.stats.loadMs = performance.now() - t0; this.stats.sections = this.sections.length; progress(1);
  }
  private makeBatches(): void {
    const m = this.materials, o = this.sections.map((s) => new THREE.Vector3(s.x, s.y, s.z)), n = o.length; this.order = Int32Array.from(o.keys());
    const add = (k: number, mat: THREE.Material, lava: boolean, quads: number, name: string, depth?: THREE.Material, order = 0): void => { const b = new SectionBatch(mat, lava, o, this.order, m.tables[k], quads); b.name = name; b.renderOrder = order; if (depth) { b.castShadow = true; b.customDepthMaterial = depth; } this.batches.push(b); this.group.add(b); };
    add(0, m.opaque, false, n * 1000, 'voxel', m.depth); add(1, m.cutout, false, n * 500, 'voxel-cutout', m.depthCutout); add(2, m.translucent, false, n * 20, 'voxel-glass', undefined, 3); add(3, m.lava, true, n * 250, 'voxel-lava');
    m.lava.uniforms.uGlideRate.value = this.simRate * 0.8;
  }
  private quadCount(): void { let q = 0; for (const b of this.batches) q += b.quads; this.stats.quads = q; }

  // ---- meshing ---------------------------------------------------------------------------------------------------
  /** Tell all mesh workers what changed since the last job; messages arrive in order, so a later job sees it. */
  private syncMeshers(): void { if (!this.meshEdits.n && !this.meshLava.n) return; const a = this.meshEdits.take(), b = this.meshLava.take(), m: MeshJob = { kind: 'edit', idx: a.idx, id: a.val, lavaIdx: b.idx, lavaVal: b.val }; for (const p of this.pool) p.w.postMessage(m); }
  private meshSolid(s: Section, batch: Batch | null, ready?: () => void): void {
    this.syncMeshers(); const ver = ++s.sent, born = s.since; s.dirty = 0; s.since = 0; s.flying++; if (batch) batch.left++;
    this.job({ kind: 'solid', id: ++this.jobId, x: s.x, y: s.y, z: s.z }, (r) => {
      if (r.kind !== 'solid' || this.dead) return; s.flying--;
      const st = this.stats; st.meshCount++; st.meshMs += (r.ms - st.meshMs) * (st.meshCount < 20 ? 0.2 : 0.05); if (st.meshCount > 60) st.meshWorst = Math.max(st.meshWorst, r.ms);
      const apply = (): void => {
        if (ver < s.shown) return; s.shown = ver; this.batches[0].put(s.i, r.opaque); this.batches[1].put(s.i, r.cutout); this.batches[2].put(s.i, r.translucent); this.quadCount();
        if (born) { st.editMs = performance.now() - born; st.editWorst = Math.max(st.editWorst, st.editMs); }
      };
      if (batch) { batch.apply.push(apply); if (--batch.left === 0) this.inbox.push(...batch.apply); } else this.inbox.push(apply); ready?.();
    });
  }
  /** All sections of one call go up in the same frame, so that their shared edges glide as one. */
  private meshLavaSections(list: readonly Section[], ready?: () => void): void {
    this.syncMeshers(); const own = list.slice(), id = ++this.jobId, sections: number[] = []; for (const s of own) { s.lavaDirty = false; s.lavaFlying = true; sections.push(s.x, s.y, s.z); }
    const m: MeshJob = { kind: 'lava', id, sections, seaShown: this.seaShown }, parts: Extract<MeshReply, { kind: 'lava' }>[] = []; let ms = 0;
    for (const p of this.pool) { p.busy++; p.w.postMessage(m); }
    this.jobs.set(id, (r) => {
      if (r.kind !== 'lava' || this.dead) return; parts.push(r); ms = Math.max(ms, r.ms); if (parts.length < this.pool.length) return; this.jobs.delete(id); this.stats.lavaMeshMs += (ms - this.stats.lavaMeshMs) * 0.1;
      this.inbox.push(() => { for (const q of parts) q.at.forEach((n, k) => { own[n].lavaFlying = false; if (q.data[k].length || this.batches[3].has(own[n].i)) this.batches[3].put(own[n].i, q.data[k], this.time); }); this.quadCount(); }); ready?.();
    });
  }
  private touchSection(x: number, y: number, z: number, urgent: boolean, lavaToo: boolean): void {
    const X0 = Math.max(0, (x - 1) >> 5), X1 = Math.min(this.nx - 1, (x + 1) >> 5), Y0 = Math.max(0, (y - 1) >> 5), Y1 = Math.min(this.ny - 1, (y + 1) >> 5), Z0 = Math.max(0, (z - 1) >> 5), Z1 = Math.min(this.nz - 1, (z + 1) >> 5);
    for (let Y = Y0; Y <= Y1; Y++) for (let Z = Z0; Z <= Z1; Z++) for (let X = X0; X <= X1; X++) { const s = this.sections[X + Z * this.nx + Y * this.nx * this.nz]; if (urgent) { if (!s.since) s.since = performance.now(); s.dirty = 2; } else if (!s.dirty) s.dirty = 1; if (lavaToo && this.batches[3].has(s.i)) s.lavaDirty = true; }
  }
  private touchLava(i: number): void {
    const { w, d } = this.dims, x = i % w, z = ((i / w) | 0) % d, y = (i / (w * d)) | 0, X0 = Math.max(0, (x - 1) >> 5), X1 = Math.min(this.nx - 1, (x + 1) >> 5), Y0 = Math.max(0, (y - 1) >> 5), Y1 = Math.min(this.ny - 1, (y + 1) >> 5), Z0 = Math.max(0, (z - 1) >> 5), Z1 = Math.min(this.nz - 1, (z + 1) >> 5);
    for (let Y = Y0; Y <= Y1; Y++) for (let Z = Z0; Z <= Z1; Z++) for (let X = X0; X <= X1; X++) this.sections[X + Z * this.nx + Y * this.nx * this.nz].lavaDirty = true;
  }

  // ---- blocks ----------------------------------------------------------------------------------------------------
  get(x: number, y: number, z: number): number { return this.grid.get(Math.floor(x), Math.floor(y), Math.floor(z)); }
  isSolid(x: number, y: number, z: number): boolean { return SOLID[this.get(x, y, z)] === 1; }
  /** Change one block. placed: built by a player, so lava may melt it (natural rock and soil only bake). */
  set(x: number, y: number, z: number, id: number, placed = false): boolean {
    if (!this.grid.inside(x, y, z)) return false; const i = this.grid.index(x, y, z), was = this.grid.blocks[i]; if (was === id) return false;
    this.write(i, x, y, z, id, true); this.made[i] = +(placed && id > 0); const e = this.simEdits; e.idx.push(i); e.id.push(id); e.placed.push(+placed); this.settle(x, y, z); return true;
  }
  private write(i: number, x: number, y: number, z: number, id: number, urgent: boolean): void {
    const was = this.grid.blocks[i]; this.grid.blocks[i] = id; this.touched?.add(i); if (this.lava[i] && !FLOODABLE[id]) { this.lava[i] = 0; this.meshLava.push(i, 0); this.touchLava(i); }
    this.touchSection(x, y, z, urgent, OPAQUE[was] !== OPAQUE[id]); this.lightEdits.push(i, id); this.meshEdits.push(i, id);
    if (isTorch(id) || id === B.charred) this.flame(i, id); else if (isTorch(was) || was === B.charred) this.flames.remove(i);
  }
  private flame(i: number, id: number): void {
    const { w, d } = this.dims, x = (i % w) + 0.5, z = (((i / w) | 0) % d) + 0.5, y = (i / (w * d)) | 0, k = id - B.torch;
    if (id === B.charred) this.flames.set(i, x, y + 0.55, z, 1.05); else if (k === 0) this.flames.set(i, x, y + 0.6, z, 0.34); else this.flames.set(i, x + (k === 1 ? 0.13 : k === 2 ? -0.13 : 0), y + 0.8, z + (k === 3 ? 0.13 : k === 4 ? -0.13 : 0), 0.34);
  }
  /** Things that stood on, hung from or lay above the block that just changed. */
  private settle(x: number, y: number, z: number): void {
    const g = this.grid, here = g.get(x, y, z), hollow = !SOLID[here];
    if (FALLS[here] && y > 0 && !SOLID[g.get(x, y - 1, z)]) { this.set(x, y, z, 0); this.cubes.falling(here, x, y, z); return; }
    if (!hollow) return;
    const up = g.get(x, y + 1, z);
    if (FALLS[up]) { this.set(x, y + 1, z, 0); this.cubes.falling(up, x, y + 1, z); }
    else if (SHAPES[up] === SHAPE.cross || up === B.torch) this.break(x, y + 1, z, 4);
    for (let k = 0; k < 4; k++) { const X = x + (k === 0 ? -1 : k === 1 ? 1 : 0), Z = z + (k === 2 ? -1 : k === 3 ? 1 : 0), b = g.get(X, y, Z); if (b === B.torch_px + k || b === B.ladder_px + k) this.break(X, y, Z, 4); }
  }
  private landed(id: number, x: number, y: number, z: number): void {
    const b = this.grid.get(x, y, z); if (id === B.ash && this.lavaAt(x, y, z) > 0) { this.on.onLava?.('burnout', x, y, z); return; }
    if (!this.grid.inside(x, y, z) || SOLID[b]) { this.cubes.crumbs(id, x, y, z, 6, 4); return; } this.set(x, y, z, id, true); this.on.onLand?.(id, x, y, z);
  }
  /** Dig a block out: removes it, throws crumbs, tells the mode. Returns the id that was there. */
  break(x: number, y: number, z: number, crumbs = 14): number { const id = this.grid.get(x, y, z); if (!id || !this.grid.inside(x, y, z) || DEFS[id].hardness === Infinity) return 0; this.set(x, y, z, 0); this.cubes.crumbs(id, x, y, z, crumbs, 5); this.on.onBreak?.(id, x, y, z); return id; }
  /** Build a block where there is room. Torches and ladders need the face they are put on: pass the ray's normal. */
  place(id: number, x: number, y: number, z: number, nx = 0, ny = 1, nz = 0): boolean {
    const b = this.grid.get(x, y, z); if (!this.grid.inside(x, y, z) || SOLID[b]) return false;
    const wall = nx ? (nx > 0 ? 1 : 0) : nz ? (nz > 0 ? 3 : 2) : -1; // wall lies against the normal
    if (id === B.torch) { if (wall >= 0) id = B.torch_px + wall; else if (ny <= 0 || !SOLID[this.grid.get(x, y - 1, z)]) return false; } else if (isLadder(id)) { if (wall < 0) return false; id = B.ladder_px + wall; }
    this.set(x, y, z, id, true); this.on.onPlace?.(id, x, y, z); return true;
  }
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number, placed = false): number { let n = 0; for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (this.set(x, y, z, id, placed)) n++; return n; }
  stamp(name: StampName, x: number, y: number, z: number, seed = 1): void { stamp({ get: (a, b, c) => this.grid.get(a, b, c), set: (a, b, c, id) => { this.set(a, b, c, id, true); } }, name, x, y, z, seed); }
  /** Centre in world units. Tough blocks survive further out, obsidian always; TNT in reach goes off a moment later. */
  explode(px: number, py: number, pz: number, r: number, o: { crumbs?: number; flash?: boolean } = {}): number {
    const g = this.grid, R = Math.ceil(r) + 1, cx = Math.floor(px), cy = Math.floor(py), cz = Math.floor(pz), hit = this.hits; let n = 0; hit.length = 0;
    for (let y = cy - R; y <= cy + R; y++) for (let z = cz - R; z <= cz + R; z++) for (let x = cx - R; x <= cx + R; x++) {
      if (!g.inside(x, y, z)) continue; const id = g.get(x, y, z); if (!id || id === B.water) continue; const d = Math.hypot(x + 0.5 - px, y + 0.5 - py, z + 0.5 - pz); if (d > r + 0.8) continue;
      const def = DEFS[id], noise = (Math.imul(x * 73856093 ^ y * 19349663 ^ z * 83492791, 1274126177) >>> 24) / 255, s = 1 - d / (r + 0.5) + (noise - 0.5) * 0.22;
      if (id === B.tnt) { this.set(x, y, z, 0); this.cubes.primeTnt(x, y, z, 0.12 + noise * 0.45, 4.2, 1.5 + noise * 3); continue; }
      if (def.blast < 1 && s > def.blast * 0.78) hit.push(x, y, z, id);
      else if (s > -0.05 && noise > 0.45 && (id === B.grass || id === B.dirt || id === B.sand || id === B.snowy_dirt)) this.set(x, y, z, B.scorched);
    }
    for (let k = 0; k < hit.length; k += 4) if (this.set(hit[k], hit[k + 1], hit[k + 2], 0)) n++;
    const many = o.crumbs ?? 80, count = hit.length / 4, step = Math.max(1, Math.floor(count / Math.max(1, many / 2)));
    for (let k = 0; k < count; k += step) { const x = hit[k * 4], y = hit[k * 4 + 1], z = hit[k * 4 + 2], dx = x + 0.5 - px, dy = y + 0.5 - py, dz = z + 0.5 - pz, l = Math.max(0.6, Math.hypot(dx, dy, dz)), f = 11 / l; this.cubes.crumbs(hit[k * 4 + 3], x, y, z, 2, 6, dx * f, Math.abs(dy) * f * 0.7 + 7, dz * f, 1.9); }
    this.cubes.blast(px, py, pz, r); if (o.flash ?? true) this.flash(px, py + 0.5, pz, r * 4.5, 11, 5.2, 1.9, 0.45); this.on.onExplode?.(px, py, pz, r, n); return n;
  }
  private hits: number[] = [];
  /** Light the fuse of a TNT block, or drop a lit one. */
  igniteTnt(x: number, y: number, z: number, fuse = 1.6, power = 4.2): void { if (this.grid.get(x, y, z) === B.tnt) this.set(x, y, z, 0); this.cubes.primeTnt(x, y, z, fuse, power); }
  /** Set something burnable on fire. */
  ignite(x: number, y: number, z: number, energy = 3): void { if (this.grid.inside(x, y, z)) this.tell({ kind: 'ignite', i: this.grid.index(x, y, z), energy }); }

  // ---- lava ------------------------------------------------------------------------------------------------------
  private tell(m: SimJob): void { this.sim.postMessage(m); }
  /** A spring: `perSecond` blocks of lava per second, `total` blocks in all. */
  pour(x: number, y: number, z: number, perSecond = 6, total = Infinity): void { this.tell({ kind: 'source', i: this.grid.index(Math.floor(x), Math.floor(y), Math.floor(z)), rate: perSecond * FULL / this.simRate, total: total * FULL }); }
  stopSources(): void { this.tell({ kind: 'clearSources' }); }
  removeLava(): void { this.tell({ kind: 'drain' }); }
  /** Move the tide to `level` at `speed` blocks per second. */
  rise(level: number, speed = 0.25): void { this.seaGoal = Math.max(0, Math.min(this.dims.h - 2, level)); this.seaSpeed = speed; }
  get seaLevel(): number { return this.seaShown; }
  /** Raw lava of a block: 0, 1..240, 255. */
  lavaAt(x: number, y: number, z: number): number { return this.grid.inside(x, y, z) ? this.lava[this.grid.index(x, y, z)] : y < this.seaShown ? SEA : 0; }
  /** How deep a point is under the lava surface, 0 when it is dry. World units. */
  lavaDepth(x: number, y: number, z: number): number {
    const X = Math.floor(x), Z = Math.floor(z); let Y = Math.floor(y); let m = this.lavaAt(X, Y, Z); if (!m) return 0;
    for (let n: number; Y + 1 < this.dims.h && (n = this.lavaAt(X, Y + 1, Z)) > 0; Y++) m = n;
    return Math.max(0, (m === SEA ? Math.min(Y + 1, this.seaShown) : Y + m / FULL * 0.95) - y);
  }
  lavaDepthAt(p: Vec): number { return this.lavaDepth(p.x, p.y, p.z); }

  // ---- queries ---------------------------------------------------------------------------------------------------
  moveBox(pos: Vec, half: Vec, delta: Vec, step = 0, out: MoveResult = this.mv): MoveResult { return moveBox(this.grid, pos, half, delta, step, out); }
  /** The result object is reused unless you pass your own. */
  raycast(o: Vec, dir: Vec, max: number, out: RayHit = this.ray, pickAll = true): RayHit { return raycast(this.grid, o, dir, max, out, pickAll); }
  /** y of the first free layer above the highest solid block of a column (below `from`). */
  heightAt(x: number, z: number, from = this.dims.h - 1): number { const X = Math.floor(x), Z = Math.floor(z); for (let y = Math.min(this.dims.h - 1, Math.floor(from)); y >= 0; y--) if (SOLID[this.grid.get(X, y, Z)]) return y + 1; return 0; }
  onLadder(p: Vec): boolean { return isLadder(this.get(p.x, p.y, p.z)); }
  /** Light at a point: sky, warm (lava), cool (crystal), torch, each 0..1. */
  lightAt(p: Vec, out = { sky: 1, warm: 0, cool: 0, torch: 0 }): { sky: number; warm: number; cool: number; torch: number } {
    const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z); if (!this.grid.inside(x, y, z)) { out.sky = 1; out.warm = out.cool = out.torch = 0; return out; }
    const { w, d } = this.dims, b = (x >> 4) + (z >> 4) * (w / 16) + (y >> 4) * (w / 16) * (d / 16), fresh = this.brickSet[b] === 1, l = fresh ? this.lightBricks : this.light, i = fresh ? b * 16384 + ((x & 15) + (z & 15) * 16 + (y & 15) * 256) * 4 : this.grid.index(x, y, z) * 4;
    out.sky = l[i] / 255; out.warm = l[i + 1] / 255; out.cool = l[i + 2] / 255; out.torch = l[i + 3] / 255; return out;
  }

  // ---- light -----------------------------------------------------------------------------------------------------
  /** Short light without shadow on the blocks: explosions, muzzle flashes. Colour is linear HDR. */
  flash(x: number, y: number, z: number, r: number, cr: number, cg: number, cb: number, life = 0.35): void { if (this.flashes.length > 7) this.flashes.shift(); this.flashes.push({ x, y, z, r, color: new THREE.Vector3(cr, cg, cb), t: 0, life }); }
  /** A light the player carries; null puts it away. */
  carryLight(p: Vec | null, r = 12, color: [number, number, number] = [1.7, 0.95, 0.4]): void { if (!p) { this.held = null; return; } this.held ??= { v: new THREE.Vector4(), c: new THREE.Vector3() }; this.held.v.set(p.x, p.y, p.z, r); this.held.c.set(...color); }
  /** Light from the sky and bounced from the ground, linear. Match them to the scene's environment. */
  setAmbient(sky: THREE.ColorRepresentation | THREE.Color, bounce: THREE.ColorRepresentation | THREE.Color, k = 1): void { this.uniforms.uSky.value.set(sky).multiplyScalar(k); this.uniforms.uBounce.value.set(bounce).multiplyScalar(k); }
  setSun(dir: THREE.Vector3): void { this.sunDir.copy(dir).normalize(); this.sunChanged = true; }

  // ---- every frame -----------------------------------------------------------------------------------------------
  /** 60 Hz: falling blocks, drops, fuses, and the clock of the lava. */
  fixedUpdate(dt: number): void {
    const t = performance.now(); this.cubes.fixedUpdate(dt); this.simClock += dt;
    if (this.seaShown !== this.seaGoal) { const k = this.seaSpeed * dt, d = this.seaGoal - this.seaShown; this.seaShown = Math.abs(d) <= k ? this.seaGoal : this.seaShown + Math.sign(d) * k; }
    if (this.simClock >= 1 / this.simRate && !this.simBusy) {
      this.simClock = Math.min(this.simClock - 1 / this.simRate, 1 / this.simRate); this.simBusy = true; const e = this.simEdits; let edits: Edits | null = null;
      if (e.idx.length) { edits = { idx: Int32Array.from(e.idx), id: Uint8Array.from(e.id), placed: Uint8Array.from(e.placed) }; e.idx.length = e.id.length = e.placed.length = 0; }
      this.tell({ kind: 'step', edits, focus: [this.focus.x, this.focus.y, this.focus.z], steps: 1, seaLevel: this.seaShown });
    }
    this.busyMs += performance.now() - t;
  }
  /** Once per drawn frame. focus: the player (defaults to the camera); work near it comes first. */
  update(dt: number, alpha: number, camera: THREE.Camera, focus?: Vec): void {
    const t = performance.now(), u = this.uniforms; this.now = t; this.time += dt; u.uTime.value = this.time; u.uSea.value = this.seaShown; if (focus) this.focus.copy(focus as THREE.Vector3); else this.focus.setFromMatrixPosition(camera.matrixWorld);
    for (const m of this.simInbox) this.applySim(m); this.simInbox.length = 0;
    // Finished meshes; all sections of one edit appear together.
    let k = 0; while (k < this.inbox.length && (k < 6 || performance.now() - t < 2)) this.inbox[k++](); if (k) this.inbox.splice(0, k);
    if (this.time - this.sortedAt > 0.4) { this.sortedAt = this.time; const d = this.sections; this.order.sort((a, b) => this.near(d[a]) - this.near(d[b])); }
    this.dispatch(); this.syncLight(); this.uploadLight();
    const step = Math.floor(this.seaShown * 4); if (step !== this.seaMeshed) { this.seaMeshed = step; for (const s of this.sections) if (this.batches[3].has(s.i) && this.seaShown >= s.y - 1 && this.seaShown <= s.y + S + 2) s.lavaDirty = true; }
    let n = 0; const fp = u.uFlashPos.value, fc = u.uFlashCol.value;
    if (this.held) { fp[0].copy(this.held.v); fc[0].copy(this.held.c).multiplyScalar(0.94 + 0.06 * Math.sin(this.time * 11)); n = 1; }
    for (let i = this.flashes.length - 1; i >= 0; i--) { const f = this.flashes[i]; f.t += dt; if (f.t >= f.life) { this.flashes.splice(i, 1); continue; } if (n < 4) { const q = 1 - f.t / f.life; fp[n].set(f.x, f.y, f.z, f.r); fc[n++].copy(f.color).multiplyScalar(q * q); } } u.uFlashN.value = n;
    this.cubes.update(alpha); this.flames.update(this.focus.x, this.focus.z); this.cursor.update(dt);
    this.busyMs += performance.now() - t; this.stats.mainMs = this.busyMs; this.stats.mainWorst = Math.max(this.stats.mainWorst, this.busyMs); this.busyMs = 0; this.stats.cubes = this.cubes.count; this.stats.pending = this.jobs.size;
  }
  private applySim(m: SimReply): void {
    if (m.kind !== 'step') return; const { lava, grid } = this, { w, d } = this.dims, sy = w * d; let last = -1;
    this.stats.simMs += (m.ms - this.stats.simMs) * 0.1; this.stats.simWorst = Math.max(this.stats.simWorst, m.ms); this.stats.activeLava = m.active;
    for (let k = 0; k < m.blockIdx.length; k++) {
      const i = m.blockIdx[k]; if (grid.blocks[i] !== m.blockOld[k]) continue; const x = i % w, z = ((i / w) | 0) % d, y = (i / sy) | 0; this.write(i, x, y, z, m.blockNew[k], false); this.made[i] = 0; this.settle(x, y, z);
    }
    for (let k = 0; k < m.lavaIdx.length; k++) {
      const i = m.lavaIdx[k], v = m.lavaVal[k]; if (v && !FLOODABLE[grid.blocks[i]]) continue; lava[i] = v; this.meshLava.push(i, v); this.lightLava.push(i, v);
      const x = i & 31, z = ((i / w) | 0) % d, key = (i / 32) | 0; if (key === last && x > 0 && x < 31 && (z & 31) > 0 && (z & 31) < 31) continue; last = key; this.touchLava(i);
    }
    if (this.on.onLava) for (let k = 0; k < m.eventIdx.length; k++) { const i = m.eventIdx[k], n = EVENT[m.eventType[k]]; if (n) this.on.onLava(n, i % w, (i / sy) | 0, ((i / w) | 0) % d); }
  }
  private near(s: Section): number { return tmpV.set(s.x + 16, s.y + 16, s.z + 16).distanceToSquared(this.focus); }
  private dispatch(): void {
    let soft: Section | null = null, best = Infinity, batch: Batch | null = null, load = 0; const list = this.sections; for (let i = 0; i < this.pool.length; i++) load += this.pool[i].busy;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]; if (s.dirty === 2 && s.flying < 3) { batch ??= { left: 1, apply: [], at: this.now }; this.meshSolid(s, batch); load++; }
      else if (s.dirty === 1 && s.flying === 0) { const q = this.near(s) / (1 + s.wait * s.wait * 0.02); s.wait++; if (q < best) { best = q; soft = s; } }
    }
    if (batch) { if (--batch.left === 0) this.inbox.push(...batch.apply); }
    if (soft && load < this.pool.length * 2) { soft.wait = 0; this.meshSolid(soft, null); load++; }
    if (load >= this.pool.length * 3) return;
    // Lava: a handful of the nearest changed sections together, so their shared edges glide as one.
    const pick = this.lavaPick; pick.length = 0; for (let i = 0; i < list.length; i++) if (list[i].lavaDirty && !list[i].lavaFlying) pick.push(list[i]);
    if (!pick.length || this.now - this.lavaAtMs < 60) return; this.lavaAtMs = this.now; if (pick.length > 8) { for (const s of pick) s.rank = this.near(s) / (1 + s.lavaWait * s.lavaWait); pick.sort((a, b) => a.rank - b.rank); for (let k = 8; k < pick.length; k++) pick[k].lavaWait++; }
    if (pick.length > 8) pick.length = 8; for (const s of pick) s.lavaWait = 0; this.meshLavaSections(pick);
  }
  private sortedAt = -1; private lavaPick: Section[] = []; private lavaAtMs = 0;
  private syncLight(): void {
    const e = this.lightEdits, l = this.lightLava; if (this.lightBusy || (!e.n && !l.n && !this.lightMore && !this.sunChanged)) return; this.lightBusy = true;
    const a = e.take(), b = l.take(), m: LightJob = { kind: 'update', idx: a.idx, id: a.val, lavaIdx: b.idx, lavaVal: b.val, focus: [this.focus.x, this.focus.y, this.focus.z], max: 10, sun: this.sunChanged ? [this.sunDir.x, this.sunDir.y, this.sunDir.z] : null }; this.sunChanged = false; this.lightW.postMessage(m, [a.idx.buffer, a.val.buffer, b.idx.buffer, b.val.buffer]);
  }
  private uploadLight(): void {
    if (!this.lightQueue.length) return; const t0 = performance.now(); const r = this.renderer, gl = r.getContext() as WebGL2RenderingContext, tex = (r.properties.get(this.lightTex) as { __webglTexture?: WebGLTexture }).__webglTexture; if (!tex) return;
    const st = r.state as unknown as { bindTexture(t: number, x: WebGLTexture): void; pixelStorei?(n: number, v: number | boolean): void; activeTexture(s?: number): void }, ps = (n: number, v: number | boolean): void => { if (st.pixelStorei) st.pixelStorei(n, v); else gl.pixelStorei(n, v as number); };
    st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_3D, tex); ps(gl.UNPACK_FLIP_Y_WEBGL, false); ps(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); ps(gl.UNPACK_ALIGNMENT, 4); ps(gl.UNPACK_ROW_LENGTH, 0); ps(gl.UNPACK_IMAGE_HEIGHT, 0);
    const { w, d } = this.dims, bw = w / 16, bd = d / 16; let budget = 28;
    while (this.lightQueue.length && budget > 0 && performance.now() - t0 < 0.6) {
      const q = this.lightQueue[0], b = q.bricks[q.at], o = q.at * 16384, x = (b % bw) * 16, z = (((b / bw) | 0) % bd) * 16, y = ((b / (bw * bd)) | 0) * 16;
      gl.texSubImage3D(gl.TEXTURE_3D, 0, x, z, y, 16, 16, 16, gl.RGBA, gl.UNSIGNED_BYTE, q.data, o);
      this.lightBricks.set(q.data.subarray(o, o + 16384), b * 16384); this.brickSet[b] = 1;
      budget--; if (++q.at >= q.bricks.length) this.lightQueue.shift();
    }
  }
  /** True when nothing is waiting: meshes, light and lava on screen match the blocks. */
  get idle(): boolean { return !this.jobs.size && !this.inbox.length && !this.lightQueue.length && !this.lightBusy && !this.lightMore && !this.simEdits.idx.length; }
  resetPeaks(): void { const s = this.stats; s.mainWorst = s.meshWorst = s.simWorst = s.editWorst = 0; }
  /** Extra materials and geometry for renderer.compileAsync are all in `group` from the start. */
  dispose(): void {
    this.dead = true; for (const p of this.pool) p.w.terminate(); this.sim.terminate(); this.lightW.terminate(); for (const b of this.batches) b.dispose();
    this.cubes.dispose(); this.flames.dispose(); this.cursor.dispose(); this.materials.dispose(); this.plane?.geometry.dispose(); const u = this.uniforms; for (const t of [u.tAlbedo.value, u.tNormal.value, u.tLight.value, u.tSun.value, u.tNoise.value]) t?.dispose(); this.group.removeFromParent();
  }
}
const NONE = new Uint32Array(0);
const EVENT: Record<number, Parameters<NonNullable<VoxelCallbacks['onLava']>>[0]> = { [LavaEvent.Steam]: 'steam', [LavaEvent.Ignite]: 'ignite', [LavaEvent.BurnOut]: 'burnout', [LavaEvent.Melt]: 'melt', [LavaEvent.Freeze]: 'freeze', [LavaEvent.Soak]: 'soak', [LavaEvent.Bake]: 'bake' };
