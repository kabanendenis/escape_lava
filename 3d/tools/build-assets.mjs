#!/usr/bin/env node
// Rebuilds public/assets from the original KayKit downloads (all CC0, by Kay Lousberg).
//   KAYKIT_SRC=/path/to/downloads node tools/build-assets.mjs [pack ...]
// One GLB per pack: every model is a named root node, one palette texture, meshopt + WebP. Clips go to anims-<rig>.glb.
import { Document, NodeIO, PropertyType, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization, KHRMaterialsEmissiveStrength } from '@gltf-transform/extensions';
import { dedup, mergeDocuments, prune, quantize, reorder, resample, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.env.KAYKIT_SRC;
if (!SRC || !existsSync(SRC)) { console.error('Set KAYKIT_SRC to the folder with the KayKit downloads (see public/assets/CREDITS.md).'); process.exit(1); }
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/assets');
mkdirSync(OUT, { recursive: true });
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

// ---------------------------------------------------------------- sources
const CH = 'assets-kaykit-3d-characters/assets/kaykit', EN = 'assets-kaykit-3d-environments/assets/kaykit', PR = 'assets-kaykit-3d-props/assets/kaykit';
const HEX = 'KayKit-Medieval-Hexagon-Pack-1.0/addons/kaykit_medieval_hexagon_pack/Assets/gltf';
const plain = (f) => f.replace(/\.(gltf|glb)/g, '');
/** All models of a folder: { name, file }. `pick` filters by name, `rename` changes it. */
const dir = (path, pick = () => true, rename = (n) => n) =>
  readdirSync(join(SRC, path)).filter((f) => /\.(gltf|glb)$/.test(f)).sort()
    .map((f) => ({ name: plain(f), file: join(SRC, path, f) })).filter((m) => pick(m.name)).map((m) => ({ ...m, name: rename(m.name) }));

const HERO = {
  heroes: { knight: 'Knight', barbarian: 'Barbarian', mage: 'Mage', rogue: 'Rogue', rogue_hooded: 'Rogue_Hooded', ranger: 'Ranger', engineer: 'Engineer', druid: 'Druid', barbarian_large: 'Barbarian_Large' },
  skeletons: { skeleton_warrior: 'Skeleton_Warrior', skeleton_rogue: 'Skeleton_Rogue', skeleton_minion: 'Skeleton_Minion', skeleton_mage: 'Skeleton_Mage', necromancer: 'Necromancer', golem: 'Skeleton_Golem' },
};
const heroes = (pack, path) => Object.entries(HERO[pack]).map(([name, f]) => ({ name, file: join(SRC, path, `${f}.glb`) }));
const HEX_NATURE = /^(mountain|cloud|hill)/, HEX_PROPS = /^(tent|target|weaponrack|wheelbarrow|ladder|sack|flag_red|trough|bucket|resource)/;

const PACKS = {
  heroes: { skinned: true, models: heroes('heroes', `${CH}/adventurers-2.0/Characters/gltf`) },
  skeletons: { skinned: true, models: heroes('skeletons', `${CH}/skeletons-1.1/characters/gltf`) },
  weapons: { models: [...dir(`${CH}/adventurers-2.0/Assets/gltf`), ...dir(`${CH}/skeletons-1.1/assets/gltf`), ...dir(`${PR}/fantasy-weapons-bits-1.0/Assets/gltf`)] },
  // Every colour has the same mesh; only the palette column moves. Ship blue, the loader makes the rest (checked in checkVariants).
  platformer: {
    models: [...dir(`${EN}/platformer-pack-1.0/Assets/gltf/neutral`), ...dir(`${EN}/platformer-pack-1.0/Assets/gltf/blue`)],
    variants: { suffix: '_blue', cell: [0, 3], columns: 8, to: { _red: 1, _yellow: 2, _green: 3 } },
    check: (n, s) => `${EN}/platformer-pack-1.0/Assets/gltf/${s.slice(1)}/${n}${s}.gltf`,
  },
  nature: {
    models: dir(`${EN}/forest-nature-pack-1.0/Assets/gltf/Color1`, undefined, (n) => n.replace('_Color1', '')),
    variants: { suffix: '', cell: null, columns: 8, to: { _Color1: 0, _Color2: 1, _Color3: 2, _Color4: 3, _Color5: 4, _Color6: 5, _Color7: 6, _Color8: 7 } },
    check: (n, s) => `${EN}/forest-nature-pack-1.0/Assets/gltf/${s.slice(1)}/${n}${s}.gltf`,
  },
  dungeon: {
    models: [
      ...dir('KayKit-Dungeon-Remastered-1.0/addons/kaykit_dungeon_remastered/Assets/gltf'),
      ...dir('KayKit-Halloween-Bits-1.0/addons/kaykit_halloween_bits/Assets/gltf', (n) => !/^(candle|pillar$)/.test(n)),
      ...dir(`${HEX}/buildings/red`), ...dir(`${HEX}/buildings/neutral`, (n) => /^building_/.test(n)),
      ...dir(`${HEX}/decoration/nature`, (n) => HEX_NATURE.test(n)), ...dir(`${HEX}/decoration/props`, (n) => HEX_PROPS.test(n)),
    ],
  },
  holiday: { models: dir(`${PR}/holiday-bits-1.0/Assets/gltf`) },
  blocks: { models: dir(`${PR}/block-bits-1.0/Assets/gltf`) },
  resources: { models: dir(`${PR}/resource-bits-1.0/Assets/gltf`) },
};

// ---------------------------------------------------------------- textures: one palette per source texture, glow folded in
const COLS = 8, ROWS = 4, TEX = 512;
const cellOf = (u, v) => `${Math.min(COLS - 1, Math.floor(u * COLS))},${Math.min(ROWS - 1, Math.floor(v * ROWS))}`;
const srgb = (x) => Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055));

/**
 * KayKit paints glowing parts with a second material on the same palette. That costs a second draw call for every such
 * model, so move those UVs to a free palette cell and light only that cell with an emissive map: one material again.
 */
async function foldGlow(doc) {
  const root = doc.getRoot(), jobs = new Map();
  const prims = root.listMeshes().flatMap((m) => m.listPrimitives().map((p) => ({ m, p })));
  for (const { m, p } of prims) {
    const mat = p.getMaterial();
    if (!/glow/i.test(mat.getName())) continue;
    const base = mat.getBaseColorTexture()
      ? root.listMaterials().find((x) => x !== mat && x.getBaseColorTexture() === mat.getBaseColorTexture() && !/glow/i.test(x.getName()))
      : root.listMaterials().find((x) => x.getName() === 'skeleton');
    if (!base) throw new Error(`no base material for ${mat.getName()}`);
    (jobs.get(base) ?? jobs.set(base, []).get(base)).push({ m, p, mat });
  }
  for (const [base, list] of jobs) {
    const used = new Set(), a = [];
    for (const { p } of prims) if (p.getMaterial() === base) { const U = p.getAttribute('TEXCOORD_0'); for (let i = 0; i < U.getCount(); i++) { U.getElement(i, a); used.add(cellOf(a[0], a[1])); } }
    const free = []; for (let y = ROWS - 1; y >= 0; y--) for (let x = COLS - 1; x >= 0; x--) if (!used.has(`${x},${y}`)) free.push([x, y]);
    const tex = base.getBaseColorTexture(), { data, info } = await sharp(Buffer.from(tex.getImage())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height, cw = W / COLS, ch = H / ROWS, glow = Buffer.alloc(W * H * 3), map = new Map();
    const place = (key, paint) => {
      if (map.has(key)) return map.get(key);
      const to = free.shift(); if (!to) throw new Error('palette is full');
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        const d = (to[1] * ch + y) * W + to[0] * cw + x, c = paint(x, y);
        for (let k = 0; k < 3; k++) { data[d * 4 + k] = c[k]; glow[d * 3 + k] = c[k]; }
        data[d * 4 + 3] = 255;
      }
      map.set(key, to); return to;
    };
    let strength = 1;
    for (const { m, p, mat } of list) {
      const s = mat.getExtension('KHR_materials_emissive_strength'); strength = Math.max(strength, s?.getEmissiveStrength() ?? 1);
      const U = p.getAttribute('TEXCOORD_0').clone(); p.setAttribute('TEXCOORD_0', U);
      if (mat.getEmissiveTexture()) {
        for (let i = 0; i < U.getCount(); i++) {
          U.getElement(i, a);
          const [cx, cy] = cellOf(a[0], a[1]).split(',').map(Number);
          const to = place(`${cx},${cy}`, (x, y) => { const o = ((cy * ch + y) * W + cx * cw + x) * 4; return [data[o], data[o + 1], data[o + 2]]; });
          U.setElement(i, [a[0] + (to[0] - cx) / COLS, a[1] + (to[1] - cy) / ROWS]);
        }
      } else {
        const c = mat.getEmissiveFactor().map(srgb), to = place(`flat${c}`, () => c);
        for (let i = 0; i < U.getCount(); i++) U.setElement(i, [(to[0] + 0.5) / COLS, (to[1] + 0.5) / ROWS]);
        strength = Math.max(strength, 2);
      }
      p.setMaterial(base);
      mergeInto(doc, m);
    }
    const png = async (buf, channels) => new Uint8Array(await sharp(buf, { raw: { width: W, height: H, channels } }).png().toBuffer());
    const own = tex.clone().setImage(await png(data, 4)).setMimeType('image/png');
    for (const mat of root.listMaterials()) if (mat.getBaseColorTexture() === tex) mat.setBaseColorTexture(own);
    base.setEmissiveTexture(doc.createTexture(`${base.getName()}_glow`).setImage(await png(glow, 3)).setMimeType('image/png')).setEmissiveFactor([1, 1, 1]);
    base.setExtension('KHR_materials_emissive_strength', doc.createExtension(KHRMaterialsEmissiveStrength).createEmissiveStrength().setEmissiveStrength(strength));
  }
}

/** Join the primitives of one mesh that now share a material (skinned meshes keep them apart: the loader merges heroes itself). */
function mergeInto(doc, mesh) {
  const by = new Map();
  for (const p of mesh.listPrimitives()) (by.get(p.getMaterial()) ?? by.set(p.getMaterial(), []).get(p.getMaterial())).push(p);
  for (const [, group] of by) {
    if (group.length < 2 || group[0].getAttribute('JOINTS_0')) continue;
    const [first, ...rest] = group;
    for (const sem of first.listSemantics()) {
      const src = group.map((p) => p.getAttribute(sem)), n = src[0].getElementSize();
      const arr = new Float32Array(src.reduce((s, x) => s + x.getCount() * n, 0)); let o = 0; const e = [];
      for (const s of src) for (let i = 0; i < s.getCount(); i++, o += n) arr.set(s.getElement(i, e), o);
      first.setAttribute(sem, doc.createAccessor().setType(src[0].getType()).setArray(arr).setBuffer(src[0].getBuffer()));
    }
    const idx = []; let base = 0;
    for (const p of group) { for (const i of p.getIndices().getArray()) idx.push(i + base); base += p.getAttribute(first.listSemantics()[0]).getCount(); }
    first.setIndices(doc.createAccessor().setType('SCALAR').setArray(base > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)).setBuffer(first.getIndices().getBuffer()));
    for (const p of rest) { mesh.removePrimitive(p); p.dispose(); }
  }
}

async function webpTextures(doc) {
  doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const t of doc.getRoot().listTextures()) {
    const img = sharp(Buffer.from(t.getImage())), meta = await img.metadata();
    const flat = (await img.clone().stats()).isOpaque ? img.removeAlpha() : img;
    // Palettes are smooth gradients inside 1/8 x 1/4 cells: half size loses nothing visible and saves 4x GPU memory.
    const small = meta.width > TEX ? flat.resize(TEX, TEX, { kernel: 'linear' }) : flat;
    t.setImage(new Uint8Array(await small.webp({ quality: 92, smartSubsample: true, effort: 6 }).toBuffer())).setMimeType('image/webp').setURI('');
  }
}

// ---------------------------------------------------------------- geometry
/** Round to a 1/2048 grid: short mantissas compress like quantized integers but stay plain floats, so no hidden node scales. */
function snap(doc, grid = 2048) {
  const done = new Set();
  const round = (acc, g) => { if (!acc || done.has(acc)) return; done.add(acc); const a = new Float32Array(acc.getArray()); for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * g) / g; acc.setArray(a); };
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    round(p.getAttribute('POSITION'), grid);
    for (const t of p.listTargets()) round(t.getAttribute('POSITION'), grid);
  }
}

const write = async (doc, file) => {
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await doc.transform(unpartition());
  const bin = await io.writeBinary(doc);
  writeFileSync(join(OUT, file), bin);
  return bin.byteLength;
};

const r3 = (x) => +x.toFixed(3);
const manifest = existsSync(join(OUT, 'manifest.json')) ? JSON.parse(readFileSync(join(OUT, 'manifest.json'), 'utf8')) : {};
manifest.about = 'Built by tools/build-assets.mjs. models: name -> [sizeX, sizeY, sizeZ, minX, minY, minZ, triangles], units = game units. variants: extra colours the loader makes from the same mesh.';
manifest.packs ??= {}; manifest.anims ??= {};

function turnY90(mesh) {
  for (const p of mesh.listPrimitives()) for (const t of [p, ...p.listTargets()]) for (const sem of ['POSITION', 'NORMAL', 'TANGENT']) {
    const a = t.getAttribute(sem), e = []; if (!a) continue;
    for (let i = 0; i < a.getCount(); i++) { a.getElement(i, e); [e[0], e[2]] = [e[2], -e[0]]; a.setElement(i, e); }
  }
}

async function buildPack(id, pack) {
  const doc = new Document(), scene = doc.createScene(id);
  doc.getRoot().setDefaultScene(scene);
  const seen = new Set();
  for (const { name, file } of pack.models) {
    if (seen.has(name)) { console.warn(`  ${id}: duplicate ${name} skipped (${file.replace(SRC, '')})`); continue; }
    seen.add(name);
    const one = await io.read(file), roots = one.getRoot().listScenes()[0].listChildren();
    if (roots.length !== 1) throw new Error(`${file}: expected one root node`);
    for (const a of one.getRoot().listAnimations()) a.dispose();
    roots[0].setName(name);
    if (id === 'weapons' && /^bow_[ABC]/.test(name)) turnY90(roots[0].getMesh()); // these three lie across the hand slot, the other bows along it
    const map = mergeDocuments(doc, one);
    const s = map.get(one.getRoot().listScenes()[0]);
    for (const c of s.listChildren()) scene.addChild(c);
    s.dispose();
  }
  for (const m of doc.getRoot().listMaterials()) {
    m.setExtras({});
    if (pack.skinned) m.setDoubleSided(true); // capes and cloaks are single sheets
  }
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    p.setAttribute('TANGENT', null); p.setAttribute('COLOR_0', null); // no normal maps, no vertex colours in KayKit
    p.setExtras({});
  }
  // Same image, any file name or folder: one texture. The conveyor belt is the only tiling one.
  await doc.transform(dedup({ propertyTypes: [PropertyType.TEXTURE, PropertyType.MATERIAL], keepUniqueNames: false }));
  await foldGlow(doc);
  await doc.transform(prune({ propertyTypes: [PropertyType.MATERIAL, PropertyType.TEXTURE, PropertyType.ACCESSOR, PropertyType.MESH], keepAttributes: true }));
  snap(doc);
  await doc.transform(
    weld(),
    dedup({ propertyTypes: [PropertyType.ACCESSOR] }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: /^(TEXCOORD|JOINTS|WEIGHTS)/, quantizeTexcoord: 12, quantizeWeight: 8 }),
  );
  await webpTextures(doc);
  const extras = { pack: id }; if (pack.variants) extras.variants = pack.variants;
  doc.getRoot().setExtras(extras);

  const models = {}; let tris = 0;
  for (const n of scene.listChildren()) {
    const b = getBounds(n); let t = 0;
    n.traverse((c) => c.getMesh()?.listPrimitives().forEach((p) => { t += p.getIndices().getCount() / 3; }));
    tris += t;
    models[n.getName()] = [...b.max.map((v, i) => r3(v - b.min[i])), ...b.min.map(r3), t];
  }
  const root = doc.getRoot(), mats = root.listMaterials().length, texs = root.listTextures(), texKB = texs.reduce((s, t) => s + t.getImage().byteLength, 0) / 1024;
  const bytes = await write(doc, `${id}.glb`);
  manifest.packs[id] = { file: `${id}.glb`, bytes, ...(pack.variants ? { variants: pack.variants } : {}), models };
  console.log(`${id.padEnd(11)} ${(bytes / 1024).toFixed(0).padStart(5)} KB  ${String(Object.keys(models).length).padStart(3)} models  ${tris} tris  ${mats} materials  ${texs.length} textures (${texKB.toFixed(0)} KB)`);
  if (pack.variants) await checkVariants(id, pack);
}

/** Proves that a colour made by moving the palette column is the same triangle soup as KayKit's own file. */
async function checkVariants(id, pack) {
  const v = pack.variants;
  const soup = async (file, move) => {
    const out = [], a = [], b = [];
    for (const n of (await io.read(file)).getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) {
      const P = p.getAttribute('POSITION'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices().getArray(), o = n.getWorldTranslation();
      for (let i = 0; i < I.length; i += 3) out.push([0, 1, 2].map((k) => { P.getElement(I[i + k], a); U.getElement(I[i + k], b); const m = move(b); return `${a.map((x, j) => Math.round((x + o[j]) * 100))}|${m.map((x) => Math.round(x * 100))}`; }).sort().join(' '));
    }
    return out;
  };
  let bad = 0, n = 0;
  for (const { name, file } of pack.models) {
    if (!name.endsWith(v.suffix)) continue;
    for (const [suffix, col] of Object.entries(v.to)) {
      const other = join(SRC, pack.check(name.slice(0, name.length - v.suffix.length), suffix));
      if (!existsSync(other)) { console.warn('  no original for', name, suffix); continue; }
      n++;
      const A = await soup(file, ([u, w]) => (!v.cell || cellOf(u, w) === v.cell.join() ? [u + col / v.columns, w] : [u, w])), have = new Map();
      for (const t of A) have.set(t, (have.get(t) ?? 0) + 1);
      const B = await soup(other, (x) => x); let miss = Math.abs(A.length - B.length);
      for (const t of B) { const c = have.get(t) ?? 0; if (c) have.set(t, c - 1); else miss++; }
      if (miss / B.length > 0.05) { bad++; console.warn(`  ${name} -> ${suffix}: ${miss}/${B.length} triangles differ from the original`); }
    }
  }
  console.log(`  colour variants of ${id}: ${n} compared with KayKit's own files, ${bad} differ`);
}

// ---------------------------------------------------------------- animations
async function buildAnims(rig) {
  const path = join(SRC, CH, `character-animations-1.1/Animations/gltf/Rig_${rig}`), id = rig.toLowerCase();
  const doc = new Document(), root = doc.getRoot(), buffer = doc.createBuffer();
  const scene = doc.createScene(`anims-${id}`); root.setDefaultScene(scene);
  const nodes = new Map(), rest = new Map();
  const model = rig === 'Large' ? 'Barbarian_Large' : 'Knight';
  // The skeleton as the heroes have it, without meshes, so a clip can be checked against real rest poses.
  (await io.read(join(SRC, CH, `adventurers-2.0/Characters/gltf/${model}.glb`))).getRoot().listNodes().forEach((n) => { if (!n.getMesh()) rest.set(n.getName(), n); });
  // Every hero of this rig must rest the same way, or one set of clips would not fit them all.
  for (const [pack, sub] of [['heroes', 'adventurers-2.0/Characters'], ['skeletons', 'skeletons-1.1/characters']]) for (const f of Object.values(HERO[pack])) {
    if (/Large|Golem/.test(f) !== (rig === 'Large')) continue;
    const bones = (await io.read(join(SRC, CH, `${sub}/gltf/${f}.glb`))).getRoot().listNodes().filter((n) => !n.getMesh() && n.getName() !== `Rig_${rig}`);
    const off = bones.filter((n) => { const r = rest.get(n.getName()); return !r || n.getTranslation().some((x, k) => Math.abs(x - r.getTranslation()[k]) > 2e-3) || Math.abs(n.getRotation().reduce((q, x, k) => q + x * r.getRotation()[k], 0)) < 0.9999; });
    if (off.length || bones.length !== rest.size - 1) console.warn(`  ${f}: ${bones.length} bones, different rest pose in ${off.map((n) => n.getName())}`);
  }
  const clips = {}, moved = [], drift = [];
  let dropped = 0, kept = 0;
  for (const f of readdirSync(path).filter((x) => x.endsWith('.glb')).sort()) {
    const src = await io.read(join(path, f));
    await src.transform(resample({ tolerance: 1e-4 }));
    for (const n of src.getRoot().listNodes()) if (!nodes.has(n.getName()) && !n.getMesh()) nodes.set(n.getName(), { src: n, dst: doc.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale()) });
    for (const n of src.getRoot().listNodes()) { const me = nodes.get(n.getName()), up = n.getParentNode(); if (me && !me.linked) { me.linked = true; (up && nodes.has(up.getName()) ? nodes.get(up.getName()).dst : scene).addChild(me.dst); } }
    for (const a of src.getRoot().listAnimations()) {
      const name = a.getName();
      if (name === 'T-Pose' || clips[name] !== undefined) continue;
      const out = doc.createAnimation(name), net = [0, 0]; let end = 0;
      for (const c of a.listChannels()) {
        const s = c.getSampler(), key = c.getTargetPath(), bone = c.getTargetNode().getName(), input = s.getInput(), output = s.getOutput(), e = [], e0 = [];
        end = Math.max(end, input.getMax([0])[0]);
        if (!rest.has(bone)) throw new Error(`${name}: bone ${bone} is not in the ${rig} heroes`);
        // In place: the game moves the character, a dash or a death must not. The other skeleton clips (awaken, spawn) also use the
        // root, but only to arrive exactly at the origin, so those are right as they are.
        if (key === 'translation' && bone === 'root' && /^Skeletons_Death/.test(name)) for (let i = 0; i < output.getCount(); i++) { output.getElement(i, e); output.setElement(i, [0, e[1], 0]); }
        // KayKit's lying pose is 0.5 off the last frame of its own death clip: line them up so the body does not jump.
        if (key === 'translation' && bone === 'hips' && name === 'Skeletons_Death_Pose') for (let i = 0; i < output.getCount(); i++) { output.getElement(i, e); output.setElement(i, [e[0], e[1], e[2] - 0.5]); }
        if (key === 'translation' && /^Dodge/.test(name) && (bone === 'root' || bone === 'hips')) {
          const last = output.getCount() - 1, T = input.getArray();
          output.getElement(0, e0); const from = bone === 'root' ? [0, 0, 0] : [...e0];
          const to = [...output.getElement(last, e)], d = Math.hypot(to[0] - from[0], to[2] - from[2]);
          for (let i = 0; i <= last; i++) {
            output.getElement(i, e); const t = bone === 'root' ? 1 : T[i] / T[last];
            output.setElement(i, bone === 'root' ? [0, e[1], 0] : [e[0] - (to[0] - from[0]) * t, e[1], e[2] - (to[2] - from[2]) * t]);
          }
          if (d > 0.01) moved.push(`${name}/${bone} ${d.toFixed(2)}`);
        }
        if (key === 'translation' && (bone === 'root' || bone === 'hips')) { output.getElement(0, e0); output.getElement(output.getCount() - 1, e); net[0] += e[0] - e0[0]; net[1] += e[2] - e0[2]; }
        // A track that never leaves the rest pose only costs CPU: three.js falls back to the rest pose by itself.
        const r = key === 'translation' ? rest.get(bone).getTranslation() : key === 'rotation' ? rest.get(bone).getRotation() : rest.get(bone).getScale();
        let same = true;
        for (let i = 0; i < output.getCount() && same; i++) { output.getElement(i, e); const sign = key === 'rotation' && e.reduce((q, x, k) => q + x * r[k], 0) < 0 ? -1 : 1; same = e.every((x, k) => Math.abs(x * sign - r[k]) < 1e-3); }
        if (same) { dropped++; continue; }
        kept++;
        const inp = doc.createAccessor().setType('SCALAR').setArray(input.getArray().slice()).setBuffer(buffer);
        const val = doc.createAccessor().setType(output.getType()).setArray(output.getArray().slice()).setBuffer(buffer);
        const smp = doc.createAnimationSampler().setInput(inp).setOutput(val).setInterpolation(s.getInterpolation());
        out.addSampler(smp).addChannel(doc.createAnimationChannel().setTargetNode(nodes.get(bone).dst).setTargetPath(key).setSampler(smp));
      }
      if (Math.hypot(...net) > 0.1) drift.push(`${name} ${Math.hypot(...net).toFixed(2)}`);
      clips[name] = r3(end);
    }
  }
  await doc.transform(dedup({ propertyTypes: [PropertyType.ACCESSOR] }));
  const bytes = await write(doc, `anims-${id}.glb`);
  manifest.anims[id] = { file: `anims-${id}.glb`, bytes, clips };
  console.log(`anims-${id.padEnd(6)}${(bytes / 1024).toFixed(0).padStart(5)} KB  ${Object.keys(clips).length} clips  ${kept} tracks kept, ${dropped} rest-pose tracks dropped`);
  console.log(`  root motion removed from: ${moved.join(', ') || 'none had any'}`);
  if (drift.length) console.log(`  body ends away from where it starts (falls and sitting, left as is): ${drift.join(', ')}`);
}

// ---------------------------------------------------------------- run
const only = process.argv.slice(2);
const want = (id) => !only.length || only.includes(id);
for (const [id, pack] of Object.entries(PACKS)) if (want(id)) await buildPack(id, pack);
for (const rig of ['Medium', 'Large']) if (want(`anims-${rig.toLowerCase()}`)) await buildAnims(rig);

// Names that live in more than one pack: the loader gives the bare name to the first pack in this order; `pack/name` always works.
const owner = {}; manifest.shared = {};
for (const id of Object.keys(PACKS)) for (const n of Object.keys(manifest.packs[id]?.models ?? {})) (owner[n] ??= []).push(id);
for (const [n, ids] of Object.entries(owner)) if (ids.length > 1) manifest.shared[n] = ids;
console.log('names in several packs:', JSON.stringify(manifest.shared));
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest));
const total = readdirSync(OUT).reduce((s, f) => s + statSync(join(OUT, f)).size, 0);
const first = ['heroes.glb', 'anims-medium.glb', 'platformer.glb', 'nature.glb', 'holiday.glb'].reduce((s, f) => s + (existsSync(join(OUT, f)) ? statSync(join(OUT, f)).size : 0), 0);
console.log(`total ${(total / 1048576).toFixed(2)} MB, first screen ${(first / 1048576).toFixed(2)} MB`);
