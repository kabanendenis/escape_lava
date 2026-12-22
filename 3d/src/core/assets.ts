// All 3D models, heroes and animation clips. Built by tools/build-assets.mjs into public/assets.
//   await assets.load(['heroes', 'platformer']);
//   scene.add(assets.model('chest_blue'));                      // node tree, moving parts are children: getObjectByName('chest_lid_blue')
//   const grass = assets.instanced('Grass_1_A', 500);           // one draw call
//   const knight = assets.hero('knight');                       // own skeleton, own material, one draw call
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type PackId = 'heroes' | 'skeletons' | 'weapons' | 'platformer' | 'nature' | 'dungeon' | 'holiday' | 'blocks' | 'resources';
/** Also the search order when a bare name lives in several packs ('chest', 'stool'). `pack/name` picks one: 'blocks/chest'. */
export const PACK_IDS: readonly PackId[] = ['heroes', 'skeletons', 'weapons', 'platformer', 'nature', 'dungeon', 'holiday', 'blocks', 'resources'];
export type HeroId =
  | 'knight' | 'barbarian' | 'mage' | 'rogue' | 'rogue_hooded' | 'ranger' | 'engineer' | 'druid'
  | 'skeleton_warrior' | 'skeleton_rogue' | 'skeleton_minion' | 'skeleton_mage' | 'necromancer'
  | 'barbarian_large' | 'golem';
export type RigId = 'medium' | 'large';
export const HERO_IDS: readonly HeroId[] = [
  'knight', 'barbarian', 'mage', 'rogue', 'rogue_hooded', 'ranger', 'engineer', 'druid', 'barbarian_large',
  'skeleton_warrior', 'skeleton_rogue', 'skeleton_minion', 'skeleton_mage', 'necromancer', 'golem',
];
export const rigOf = (id: HeroId): RigId => (id === 'golem' || id === 'barbarian_large' ? 'large' : 'medium');

/** Runtime bone names (three.js drops the dots of 'handslot.r'). Held items go to the hand slots at identity: hero.getObjectByName(BONES.handR)?.add(sword). */
export const BONES = {
  root: 'root', hips: 'hips', spine: 'spine', chest: 'chest', head: 'head',
  handR: 'handslotr', handL: 'handslotl', wristR: 'wristr', wristL: 'wristl',
  upperArmR: 'upperarmr', upperArmL: 'upperarml', lowerArmR: 'lowerarmr', lowerArmL: 'lowerarml',
  upperLegR: 'upperlegr', upperLegL: 'upperlegl', lowerLegR: 'lowerlegr', lowerLegL: 'lowerlegl',
  footR: 'footr', footL: 'footl',
} as const;

export interface Part {
  geometry: THREE.BufferGeometry;
  /** The model's material. Only the conveyors and two glasses have more than one: see `materials`. */
  material: THREE.Material;
  /** Same order as geometry.groups. One entry for nearly every model. */
  materials: THREE.Material[];
  size: THREE.Vector3; min: THREE.Vector3; max: THREE.Vector3;
}

interface Variants { suffix: string; cell: [number, number] | null; columns: number; to: Record<string, number> }
interface PackInfo { file: string; bytes: number; variants?: Variants; models: Record<string, number[]> }
interface Manifest { packs: Record<PackId, PackInfo>; anims: Record<RigId, { file: string; bytes: number; clips: Record<string, number> }>; shared: Record<string, PackId[]> }
interface Source { pack: PackId; node: THREE.Object3D; shift: number; cell: [number, number] | null }
interface HeroSource {
  root: THREE.Object3D; geometry: THREE.BufferGeometry; material: THREE.Material; bones: string[]; inverses: THREE.Matrix4[];
  parts: string[]; ranges: Map<string, [number, number]>; indexCache: Map<string, THREE.BufferAttribute>;
}

const BASE = `${import.meta.env.BASE_URL}assets/`;

export class Assets {
  /**
   * Every material goes through this once before it is used. The app sets it to fx/materials' patchMaterial at start-up:
   *   Assets.patch = patchMaterial;
   */
  static patch: (m: THREE.Material) => THREE.Material = (m) => m;

  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private manifest: Manifest | null = null;
  private manifestJob: Promise<Manifest | null> | null = null;
  private readonly packJobs = new Map<string, Promise<void>>();
  private readonly packs = new Map<PackId, Map<string, Source>>();
  private readonly byName = new Map<string, Source>();
  private readonly patched = new Map<THREE.Material, THREE.Material>();
  private readonly partCache = new Map<string, Part>();
  private readonly nodeCache = new Map<string, THREE.Object3D>();
  private readonly shiftCache = new Map<string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute>();
  private readonly heroCache = new Map<HeroId, HeroSource>();
  private readonly clipMaps: Record<RigId, Map<string, THREE.AnimationClip>> = { medium: new Map(), large: new Map() };

  // ---------------------------------------------------------------- loading
  /** Loads packs in parallel, each only once. 'heroes' and 'skeletons' bring the animation clips with them. */
  async load(packs: PackId[], onProgress?: (p: number) => void): Promise<void> {
    const files = new Map<string, () => Promise<void>>();
    for (const id of packs) {
      if (!PACK_IDS.includes(id)) throw new Error(`Assets.load: no pack "${id}". Packs: ${PACK_IDS.join(', ')}`);
      files.set(id, () => this.fetchPack(id, tick(id)));
      if (id === 'heroes' || id === 'skeletons') for (const rig of ['medium', 'large'] as const) files.set(`anims-${rig}`, () => this.fetchClips(rig, tick(`anims-${rig}`)));
    }
    const done = new Map<string, number>(); let best = 0;
    const report = () => {
      if (!onProgress) return;
      let sum = 0, all = 0;
      for (const f of files.keys()) { const w = this.bytes(f); all += w; sum += w * (done.get(f) ?? 0); }
      best = Math.max(best, all ? sum / all : 1); onProgress(best);
    };
    const tick = (f: string) => (p: number) => { done.set(f, p); report(); };
    const jobs: Promise<void>[] = [];
    void this.loadManifest();
    for (const [f, start] of files) {
      let job = this.packJobs.get(f);
      if (!job) { job = start(); this.packJobs.set(f, job); job.catch(() => this.packJobs.delete(f)); } // a failed download may be tried again
      jobs.push(job.then(() => tick(f)(1)));
    }
    await Promise.all(jobs);
    await this.loadManifest();
    onProgress?.(1);
  }

  private loadManifest(): Promise<Manifest | null> {
    return (this.manifestJob ??= fetch(`${BASE}manifest.json`).then((r) => (r.ok ? (r.json() as Promise<Manifest>) : null)).catch(() => null).then((m) => (this.manifest = m)));
  }
  private bytes(file: string): number {
    const m = this.manifest; if (!m) return 1e6;
    return file.startsWith('anims-') ? m.anims[file.slice(6) as RigId].bytes : m.packs[file as PackId].bytes;
  }

  private async fetchGltf(file: string, tick: (p: number) => void): Promise<GLTF> {
    try {
      return await this.loader.loadAsync(`${BASE}${file}.glb`, (e) => tick(Math.min(0.95, e.loaded / (this.manifest ? this.bytes(file) : e.total || 1e6))));
    } catch (e) { throw new Error(`Assets: could not load ${BASE}${file}.glb: ${(e as Error).message ?? e}`); }
  }

  /** GLTFLoader renames repeated nodes ('hips_1'); give everything its KayKit name back so clips and lookups work. */
  private restoreNames(gltf: GLTF): void {
    const json = gltf.parser.json as { nodes: { name?: string }[] };
    gltf.scene.traverse((o) => {
      const i = gltf.parser.associations.get(o)?.nodes;
      if (i !== undefined && json.nodes[i].name) o.name = THREE.PropertyBinding.sanitizeNodeName(json.nodes[i].name);
    });
  }

  private async fetchPack(id: PackId, tick: (p: number) => void): Promise<void> {
    const gltf = await this.fetchGltf(id, tick);
    this.restoreNames(gltf);
    const v = (gltf.userData as { variants?: Variants }).variants, models = new Map<string, Source>();
    gltf.scene.updateMatrixWorld(true);
    for (const node of gltf.scene.children) {
      models.set(node.name, { pack: id, node, shift: 0, cell: null });
      if (v && node.name.endsWith(v.suffix)) for (const [s, col] of Object.entries(v.to)) {
        models.set(node.name.slice(0, node.name.length - v.suffix.length) + s, { pack: id, node, shift: col / v.columns, cell: v.cell });
      }
    }
    this.packs.set(id, models);
    for (const [name, src] of models) {
      const other = this.byName.get(name);
      if (!other || PACK_IDS.indexOf(id) < PACK_IDS.indexOf(other.pack)) this.byName.set(name, src);
      this.byName.set(`${id}/${name}`, src);
    }
  }

  private async fetchClips(rig: RigId, tick: (p: number) => void): Promise<void> {
    const gltf = await this.fetchGltf(`anims-${rig}`, tick);
    for (const c of gltf.animations) this.clipMaps[rig].set(c.name, c);
  }

  // ---------------------------------------------------------------- lookup
  /** True when the model can be used now. */
  has(name: string): boolean { return this.byName.has(name); }

  names(pack: PackId): string[] {
    const m = this.packs.get(pack);
    if (!m) throw new Error(`Assets.names: pack "${pack}" is not loaded. Loaded: ${[...this.packs.keys()].join(', ') || 'nothing'}`);
    return [...m.keys()];
  }

  /** All clips of a rig by KayKit name ('Running_A'). Shared: never edit a clip, clone it. */
  clips(rig: RigId): Map<string, THREE.AnimationClip> {
    const m = this.clipMaps[rig];
    if (!m.size) throw new Error(`Assets.clips: the ${rig} clips are not loaded. Load 'heroes' or 'skeletons' first.`);
    return m;
  }

  private find(name: string): Source {
    const s = this.byName.get(name);
    if (s) return s;
    const where: string[] = [];
    if (this.manifest) for (const id of PACK_IDS) if (!this.packs.has(id)) {
      const p: PackInfo = this.manifest.packs[id], short = name.startsWith(`${id}/`) ? name.slice(id.length + 1) : name;
      const base = p.variants ? Object.keys(p.variants.to).reduce((n, x) => (n.endsWith(x) ? n.slice(0, -x.length) + p.variants!.suffix : n), short) : short;
      if (p.models[base]) where.push(id);
    }
    if (where.length) throw new Error(`Assets: "${name}" is in the pack "${where[0]}", which is not loaded. Add it to assets.load([...]).`);
    const known = [...this.byName.keys()].filter((k) => !k.includes('/'));
    throw new Error(`Assets: no model "${name}". Did you mean: ${closest(name, known, 5).join(', ') || 'nothing similar'}? Loaded packs: ${[...this.packs.keys()].join(', ') || 'none'}.`);
  }

  private mat(m: THREE.Material): THREE.Material {
    let p: THREE.Material | undefined = this.patched.get(m);
    if (!p) this.patched.set(m, (p = Assets.patch(m)));
    return p;
  }

  /** The palette-shifted copy of a UV attribute; positions, normals and indices stay shared between the colours. */
  private uvs(geo: THREE.BufferGeometry, s: Source): THREE.BufferAttribute | THREE.InterleavedBufferAttribute {
    const uv = geo.getAttribute('uv');
    if (!s.shift) return uv;
    const key = `${geo.uuid}|${s.shift}`;
    let out = this.shiftCache.get(key);
    if (!out) {
      const a = new Float32Array(uv.count * 2);
      for (let i = 0; i < uv.count; i++) {
        const u = uv.getX(i), v = uv.getY(i);
        const inCell = !s.cell || (Math.floor(u * 8) === s.cell[0] && Math.floor(v * 4) === s.cell[1]);
        a[i * 2] = inCell ? u + s.shift : u; a[i * 2 + 1] = v;
      }
      this.shiftCache.set(key, (out = new THREE.BufferAttribute(a, 2)));
    }
    return out;
  }

  // ---------------------------------------------------------------- models
  /** A new object that shares geometry and material. Moving parts (lids, doors, cannon barrels) are children with their own pivot. */
  model(name: string): THREE.Object3D {
    let proto = this.nodeCache.get(name);
    if (!proto) {
      const s = this.find(name);
      if (isSkinned(s.node)) throw new Error(`Assets: "${name}" is a hero, use hero('${name}').`);
      proto = s.node.clone(true);
      proto.name = name.slice(name.indexOf('/') + 1);
      proto.traverse((o) => {
        const m = o as THREE.Mesh; if (!m.isMesh) return;
        const tiling = (m.material as THREE.MeshStandardMaterial).name === 'threads';
        if (s.shift && !tiling) { const g = shareGeometry(m.geometry); g.setAttribute('uv', this.uvs(m.geometry, s)); m.geometry = g; }
        m.material = this.mat(m.material as THREE.Material);
        m.castShadow = m.receiveShadow = true;
      });
      this.nodeCache.set(name, proto);
    }
    return proto.clone(true);
  }

  /** The whole model as one geometry in model space. Treat it as read-only: everybody shares it. */
  part(name: string): Part {
    const cached = this.partCache.get(name);
    if (cached) return cached;
    const s = this.find(name);
    if (isSkinned(s.node)) throw new Error(`Assets: "${name}" is a hero, use hero('${name}').`);
    const inv = s.node.matrixWorld.clone().invert(), byMat = new Map<THREE.Material, Chunk[]>();
    s.node.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial, uv = mat.name === 'threads' ? m.geometry.getAttribute('uv') : this.uvs(m.geometry, s);
      (byMat.get(mat) ?? byMat.set(mat, []).get(mat)!).push({ geo: m.geometry, uv, matrix: inv.clone().multiply(m.matrixWorld) });
    });
    const geometry = joinChunks([...byMat.values()]), materials = [...byMat.keys()].map((m) => this.mat(m));
    geometry.name = name;
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    const { min, max } = geometry.boundingBox!;
    const part: Part = { geometry, material: materials[0], materials, min: min.clone(), max: max.clone(), size: max.clone().sub(min) };
    this.partCache.set(name, part);
    return part;
  }

  /**
   * `count` copies in one draw call, all at the origin. After setMatrixAt set instanceMatrix.needsUpdate, and call
   * computeBoundingSphere() once they are placed (or frustumCulled = false when they move): three.js culls by it.
   */
  instanced(name: string, count: number): THREE.InstancedMesh {
    const p = this.part(name);
    const mesh = new THREE.InstancedMesh(p.geometry, (p.materials.length > 1 ? p.materials : p.material) as THREE.Material, count);
    const e = mesh.instanceMatrix.array;
    for (let i = 0; i < count; i++) { const o = i * 16; e[o] = e[o + 5] = e[o + 10] = e[o + 15] = 1; }
    mesh.name = name; mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** Static scenery baked into one mesh per material (usually one per pack). Split a big world into areas so culling still works. */
  merged(items: { name: string; matrix: THREE.Matrix4 }[]): THREE.Mesh[] {
    const byMat = new Map<THREE.Material, Chunk[]>();
    for (const { name, matrix } of items) {
      const p = this.part(name), groups = p.materials.length > 1 ? p.geometry.groups : null;
      p.materials.forEach((mat, i) => {
        (byMat.get(mat) ?? byMat.set(mat, []).get(mat)!).push({ geo: p.geometry, uv: p.geometry.getAttribute('uv'), matrix, start: groups?.[i].start, count: groups?.[i].count });
      });
    }
    return [...byMat].map(([mat, chunks]) => {
      const mesh = new THREE.Mesh(joinChunks([chunks]), mat);
      mesh.geometry.computeBoundingBox(); mesh.geometry.computeBoundingSphere();
      mesh.name = 'merged'; mesh.castShadow = mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      return mesh;
    });
  }

  // ---------------------------------------------------------------- heroes
  /**
   * A hero in the rest pose: root > (one SkinnedMesh, root bone). Own skeleton and own material, so it can be recoloured alone.
   * userData: { id, rig, parts, mesh, material, texture }. See setPartVisible, tintPart and setHeroTexture below.
   */
  hero(id: HeroId): THREE.Object3D {
    const src = this.heroCache.get(id) ?? this.prepareHero(id);
    const root = new THREE.Group(); root.name = id;
    const rootBone = src.root.clone(true); // bones only
    const found = new Map<string, THREE.Bone>();
    rootBone.traverse((o) => found.set(o.name, o as THREE.Bone));
    const material = Assets.patch(src.material.clone());
    const geometry = shareGeometry(src.geometry);
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = 'body'; mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh, rootBone);
    mesh.bind(new THREE.Skeleton(src.bones.map((b) => found.get(b)!), src.inverses), IDENTITY);
    // Big enough for every clip: three.js would otherwise skin all vertices on the CPU to measure it.
    const h = src.geometry.boundingBox!.max.y;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h * 0.5, 0), h * 1.1);
    mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-h * 0.8, -h * 0.4, -h * 0.8), new THREE.Vector3(h * 0.8, h * 1.4, h * 0.8));
    const data: HeroData = { id, rig: rigOf(id), parts: src.parts, mesh, material: material as THREE.MeshStandardMaterial, texture: (material as THREE.MeshStandardMaterial).map! };
    // Not enumerable: Object3D.copy() runs userData through JSON, which a mesh would not survive.
    for (const [k, value] of Object.entries(data)) Object.defineProperty(root.userData, k, { value, writable: true, enumerable: typeof value === 'string' || Array.isArray(value) });
    HERO_STATE.set(root, { src, hidden: new Set() });
    return root;
  }

  private prepareHero(id: HeroId): HeroSource {
    const s = HERO_IDS.includes(id) ? this.find(id) : null;
    if (!s) throw new Error(`Assets.hero: no hero "${id}". Heroes: ${HERO_IDS.join(', ')}`);
    // rigid = a piece that hangs on one bone instead of being skinned: the skeletons' helmet, hood and hat.
    const meshes: { mesh: THREE.SkinnedMesh; part: string; rigid?: { bone: string; matrix: THREE.Matrix4 } }[] = [];
    let rootBone: THREE.Object3D | null = null;
    s.node.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) meshes.push({ mesh: m, part: partName(m.name || m.parent!.name, m.parent!.name) });
      else if (o.name === 'root' && !rootBone) rootBone = o;
      else if (m.isMesh) {
        const matrix = new THREE.Matrix4(); let b: THREE.Object3D = m;
        while (!(b as THREE.Bone).isBone && b.parent) { b.updateMatrix(); matrix.premultiply(b.matrix); b = b.parent; }
        meshes.push({ mesh: m, part: partName(m.name || m.parent!.name, m.parent!.name), rigid: { bone: b.name, matrix } });
      }
    });
    if (!rootBone || !meshes.length) throw new Error(`Assets.hero: "${id}" has no skeleton`);
    rootBone = (rootBone as THREE.Object3D).clone(true);
    for (const o of [...descendants(rootBone)]) if (!(o as THREE.Bone).isBone) o.removeFromParent();
    // Keep the parts in a fixed order, one index range each.
    const parts = [...new Set(meshes.map((m) => m.part))];
    meshes.sort((a, b) => parts.indexOf(a.part) - parts.indexOf(b.part));
    // KayKit gives every mesh the same bones; map through names in case the order differs.
    const bones: string[] = [], inverses: THREE.Matrix4[] = [];
    for (const { mesh, rigid } of meshes) if (!rigid) mesh.skeleton.bones.forEach((b, i) => { if (!bones.includes(b.name)) { bones.push(b.name); inverses.push(mesh.skeleton.boneInverses[i]); } });
    let nv = 0, ni = 0;
    for (const { mesh } of meshes) { nv += mesh.geometry.getAttribute('position').count; ni += mesh.geometry.index!.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), joints = new Uint8Array(nv * 4), weights = new Float32Array(nv * 4), partId = new Uint8Array(nv);
    const index = new Uint16Array(ni), ranges = new Map<string, [number, number]>();
    let v = 0, k = 0;
    for (const { mesh, part, rigid } of meshes) {
      const g = rigid ? stiff(mesh.geometry, rigid.matrix.premultiply(inverses[bones.indexOf(rigid.bone)].clone().invert())) : mesh.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal'), U = g.getAttribute('uv'), J = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight');
      const map = rigid ? [bones.indexOf(rigid.bone)] : mesh.skeleton.bones.map((b) => bones.indexOf(b.name)), at = k;
      for (let i = 0; i < g.index!.count; i++) index[k++] = g.index!.getX(i) + v;
      for (let i = 0; i < P.count; i++, v++) {
        pos.set([P.getX(i), P.getY(i), P.getZ(i)], v * 3); nor.set([N.getX(i), N.getY(i), N.getZ(i)], v * 3); uv.set([U.getX(i), U.getY(i)], v * 2);
        const w = [W.getX(i), W.getY(i), W.getZ(i), W.getW(i)], sum = w[0] + w[1] + w[2] + w[3] || 1;
        joints.set([map[J.getX(i)], map[J.getY(i)], map[J.getZ(i)], map[J.getW(i)]], v * 4); weights.set(w.map((x) => x / sum), v * 4);
        partId[v] = parts.indexOf(part);
      }
      const r = ranges.get(part); if (r) r[1] += k - at; else ranges.set(part, [at, k - at]);
    }
    const geometry = new THREE.BufferGeometry(); geometry.name = id;
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4)); geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    geometry.setAttribute('partId', new THREE.BufferAttribute(partId, 1));
    geometry.setIndex(new THREE.BufferAttribute(index, 1)); geometry.computeBoundingBox();
    const src: HeroSource = { root: rootBone, geometry, material: meshes[0].mesh.material as THREE.Material, bones, inverses, parts, ranges, indexCache: new Map([['', geometry.index!]]) };
    this.heroCache.set(id, src);
    return src;
  }
}

// ---------------------------------------------------------------- hero helpers
export interface HeroData {
  id: HeroId; rig: RigId;
  /** head, body, arm.l, arm.r, leg.l, leg.r and, per hero: cape, helmet, visor, hat, mask, goggles, backpack, quiver, crown, pelt, shoulder.l/r, eyes, jaw. */
  parts: string[];
  mesh: THREE.SkinnedMesh; material: THREE.MeshStandardMaterial;
  /** The shared KayKit palette (8 x 4 cells of vertical gradients). Draw a recoloured copy on a canvas and pass it to setHeroTexture. */
  texture: THREE.Texture;
}
const HERO_STATE = new WeakMap<THREE.Object3D, { src: HeroSource; hidden: Set<string> }>();
const IDENTITY = new THREE.Matrix4();
const state = (hero: THREE.Object3D) => { const s = HERO_STATE.get(hero); if (!s) throw new Error('Assets: not an object made by assets.hero()'); return s; };
const needPart = (src: HeroSource, name: string) => { if (!src.ranges.has(name)) throw new Error(`Assets: this hero has no part "${name}". Parts: ${src.parts.join(', ')}`); };

export const heroData = (hero: THREE.Object3D): HeroData => { state(hero); return hero.userData as HeroData; };

/** Show or hide a part ('helmet', 'cape', …). No extra draw call; the visor follows the helmet. Returns false when the hero has no such part. */
export function setPartVisible(hero: THREE.Object3D, name: string, on: boolean): boolean {
  const { src, hidden } = state(hero);
  if (!src.ranges.has(name)) return false;
  for (const p of name === 'helmet' && src.ranges.has('visor') ? ['helmet', 'visor'] : [name]) if (on) hidden.delete(p); else hidden.add(p);
  const key = src.parts.filter((p) => hidden.has(p)).join();
  let index = src.indexCache.get(key);
  if (!index) {
    const all = src.geometry.index!.array as Uint16Array, keep = src.parts.filter((p) => !hidden.has(p)).map((p) => src.ranges.get(p)!);
    const out = new Uint16Array(keep.reduce((n, r) => n + r[1], 0)); let o = 0;
    for (const [start, count] of keep) { out.set(all.subarray(start, start + count), o); o += count; }
    src.indexCache.set(key, (index = new THREE.BufferAttribute(out, 1)));
  }
  heroData(hero).mesh.geometry.setIndex(index);
  return true;
}
export const isPartVisible = (hero: THREE.Object3D, name: string): boolean => { const s = state(hero); return s.src.ranges.has(name) && !s.hidden.has(name); };

/** Multiply one part's colours (null resets it). White is unchanged. Uses vertex colours, still one draw call; do it at set-up, not every frame. */
export function tintPart(hero: THREE.Object3D, name: string, color: THREE.ColorRepresentation | null): void {
  const { src } = state(hero), { mesh, material } = heroData(hero);
  needPart(src, name);
  const ids = src.geometry.getAttribute('partId'), g = mesh.geometry, id = src.parts.indexOf(name), c = new THREE.Color(color ?? 0xffffff);
  let col = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (!col) { g.setAttribute('color', (col = new THREE.BufferAttribute(new Float32Array(ids.count * 3).fill(1), 3))); material.vertexColors = true; material.needsUpdate = true; }
  for (let i = 0; i < ids.count; i++) if (ids.getX(i) === id) col.setXYZ(i, c.r, c.g, c.b);
  col.needsUpdate = true;
}

/** Swap the palette of this hero only. null brings KayKit's back. */
export function setHeroTexture(hero: THREE.Object3D, texture: THREE.Texture | null): void {
  const d = heroData(hero), t = texture ?? d.texture;
  if (t !== d.texture) { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; }
  d.material.map = t;
}

/** Free what belongs to this hero alone (skeleton texture, material). Shared geometry and palettes stay. */
export function disposeHero(hero: THREE.Object3D): void {
  const { mesh, material } = heroData(hero);
  mesh.skeleton.dispose(); material.dispose(); hero.removeFromParent();
}

const PART_NAMES: Record<string, string> = {
  armleft: 'arm.l', armright: 'arm.r', legleft: 'leg.l', legright: 'leg.r', shoulderpadleft: 'shoulder.l', shoulderpadright: 'shoulder.r',
  skull: 'head', bearhat: 'hat', cloak: 'cape', helmetvisor: 'visor', bearpelt: 'pelt',
};
/** 'Knight_ArmLeft' -> 'arm.l'. */
function descendants(o: THREE.Object3D): THREE.Object3D[] { const out: THREE.Object3D[] = []; o.traverse((c) => { if (c !== o) out.push(c); }); return out; }
/** A rigid piece as skinned geometry: moved into the bind pose and tied to one bone. */
function stiff(geo: THREE.BufferGeometry, toBind: THREE.Matrix4): THREE.BufferGeometry {
  const g = geo.clone().applyMatrix4(toBind), n = g.getAttribute('position').count, w = new Float32Array(n * 4); for (let i = 0; i < n; i++) w[i * 4] = 1;
  g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(n * 4), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(w, 4)); return g;
}
function partName(name: string, parent: string): string {
  const n = (/_\d+$/.test(name) ? parent : name).split('_').pop()!.toLowerCase();
  return PART_NAMES[n] ?? n;
}

// ---------------------------------------------------------------- geometry helpers
interface Chunk { geo: THREE.BufferGeometry; uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute; matrix: THREE.Matrix4; start?: number; count?: number }
const isSkinned = (o: THREE.Object3D): boolean => { let s = false; o.traverse((c) => { s ||= (c as THREE.SkinnedMesh).isSkinnedMesh === true; }); return s; };

/** A new geometry object over the same buffers, so one user can swap an attribute without touching the others. */
function shareGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry(); out.name = g.name;
  for (const k in g.attributes) out.setAttribute(k, g.attributes[k]);
  if (g.index) out.setIndex(g.index);
  if (g.morphAttributes.position) { out.morphAttributes = { ...g.morphAttributes }; out.morphTargetsRelative = g.morphTargetsRelative; }
  out.boundingBox = g.boundingBox; out.boundingSphere = g.boundingSphere;
  return out;
}

/** Bake chunks into one plain Float32 geometry; each list becomes a group when there is more than one. */
function joinChunks(lists: Chunk[][]): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const l of lists) for (const c of l) { nv += c.geo.getAttribute('position').count; ni += c.count ?? c.geo.index!.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const out = new THREE.BufferGeometry(), p = new THREE.Vector3(), nm = new THREE.Matrix3();
  let v = 0, k = 0;
  lists.forEach((l, gi) => {
    const from = k;
    for (const { geo, uv: U, matrix, start = 0, count = geo.index!.count } of l) {
      const P = geo.getAttribute('position'), N = geo.getAttribute('normal'), I = geo.index!, flip = matrix.determinant() < 0;
      for (let i = 0; i < count; i++) index[k + (flip ? i - (i % 3) + 2 - (i % 3) : i)] = I.getX(start + i) + v;
      k += count;
      nm.getNormalMatrix(matrix);
      for (let i = 0; i < P.count; i++, v++) {
        p.fromBufferAttribute(P, i).applyMatrix4(matrix); pos[v * 3] = p.x; pos[v * 3 + 1] = p.y; pos[v * 3 + 2] = p.z;
        p.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[v * 3] = p.x; nor[v * 3 + 1] = p.y; nor[v * 3 + 2] = p.z;
        uv[v * 2] = U.getX(i); uv[v * 2 + 1] = U.getY(i);
      }
    }
    if (lists.length > 1) out.addGroup(from, k - from, gi);
  });
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  return out;
}

/** The names most like `name`: shared pieces first, then edit distance. */
function closest(name: string, all: readonly string[], n: number): string[] {
  const q = name.toLowerCase(), bits = q.split(/[_\s/-]+/).filter(Boolean);
  const dist = (a: string, b: string): number => {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length];
  };
  return all.map((k) => { const l = k.toLowerCase(); return { k, d: dist(q, l) - 4 * bits.filter((x) => l.includes(x)).length }; })
    .filter((x) => x.d < Math.max(4, q.length * 0.6)).sort((a, b) => a.d - b.d).slice(0, n).map((x) => x.k);
}
