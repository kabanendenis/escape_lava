// Turns a skin, decorations and armour into a dressed hero: KayKit's body repainted, one skinned mesh with everything solid that is
// worn, one see-through mesh with fire, glass and sparks. Three draw calls in all, whatever is put on.
//   const o = dress(assets, { skin: 'phoenix', decorations: ['frost_hat', 'solar_aura'], armour: 12, fx: ctx.fx });
//   parent.add(o.model); every frame o.update(dt); at the end o.dispose()
// The looks themselves are in accessories/: skins.ts (paint and extras), parts.ts (the catalogue's accessories), decor.ts, plates.ts.
import * as THREE from 'three';
import { disposeHero, heroData, rigOf, setPartVisible, type Assets, type HeroId } from '../core/assets';
import { armourTier, decorById, skinById, type DecorDef, type SkinDef } from '../core/catalog';
import type { Fx } from '../fx/fx';
import { airMaterial, bodyMaterial, gearMaterial, lookUniforms } from './accessories/materials';
import { AURAS, GARLANDS, HATS, Wake, hasWake } from './accessories/decor';
import { ACCESSORIES, type Kit } from './accessories/parts';
import { GLOW_MAX, paletteAt, repaint, type BodyPaint } from './accessories/paint';
import { armourPlates } from './accessories/plates';
import { Rig, type Motion } from './accessories/rig';
import { Sculpt, type Joint } from './accessories/sculpt';
import { HEADS, SKIN_ART, type SkinArt } from './accessories/skins';

export interface DressOptions {
  skin?: string; hero?: HeroId; decorations?: readonly string[];
  /** Armour level from the save, 0 = none. */
  armour?: number;
  /** Lets trails and auras leave ribbons and sparks in the world. */
  fx?: Fx | null;
}
export interface Outfit {
  hero: HeroId; model: THREE.Object3D;
  /** 0..1 white flash. */
  flash(k: number): void;
  /** Screen-door see-through while the hero cannot be hit. */
  ghost(on: boolean): void;
  /** 0..1 burns the hero away from the feet up (needs fx/materials). */
  dissolve(k: number): void;
  /** Call after a teleport, so capes and trails do not stretch across the map. */
  settle(): void;
  update(dt: number): void;
  dispose(): void;
}

interface Gear { solid: THREE.BufferGeometry | null; air: THREE.BufferGeometry | null; joints: Joint[]; motions: Motion[]; users: number; used: number }
const gears = new Map<string, Gear>(); let clock = 0;
/** Outfits nobody wears any more; the shop tries on hundreds. */
const KEEP_GEARS = 24;
/** Finished skins without decorations and armour, so that another hat costs only the hat. */
const bases = new Map<string, { s: Sculpt; motion: Motion[] }>(), KEEP_BASES = 6;

const IDENTITY = new THREE.Matrix4();
const place = (x: number, y: number, z: number, s: number, from: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z).scale(new THREE.Vector3(s, s, s)).multiply(new THREE.Matrix4().makeTranslation(0, -from, 0));
/** From the standard body (see parts.ts) to this one's. */
const headOf = (h: HeroId): THREE.Matrix4 => { if (rigOf(h) === 'large') return place(0, h === 'golem' ? 3.72 : 3.62, 0.27, 0.92, 1.72); const f = HEADS[h] ?? {}; return place(0, 1.72 + (f.y ?? 0), f.z ?? 0, f.s ?? 1, 1.72); };
const bodyOf = (h: HeroId): THREE.Matrix4 => (rigOf(h) === 'large' ? place(0, 2.35, 0, 2.05, 1.0) : IDENTITY);

const BONY: BodyPaint = { 'eyes/': { glow: 1.6 }, 'head/7,3': { glow: 1.6 } };
const PLAIN: SkinArt = { paint: BONY };

function sculpt(def: SkinDef, art: SkinArt, hero: HeroId, wears: readonly DecorDef[], armour: number, rigid: readonly THREE.Mesh[], palette: THREE.Texture, bones: readonly THREE.Bone[]): Gear {
  const index = (n: string): number => { const i = bones.findIndex((b) => b.name === n); if (i < 0) throw new Error(`wardrobe: hero "${hero}" has no bone "${n}"`); return i; };
  const hatOn = wears.some((d) => d.slot === 'hat'), body = bodyOf(hero), key = `${hero}|${hero === def.hero ? def.id : ''}|${hatOn}`; let base = bases.get(key);
  if (!base) {
    const s = new Sculpt(index), motion: Motion[] = [], kit: Kit = { s, motion, look: def.look, skin: def.id, hat: hatOn };
    if (hero === def.hero) { for (const a of def.look.accessories) ACCESSORIES[a](kit); art.extra?.(kit); }
    for (const m of rigid) { // the skeletons' helmet, hood and hat are loose meshes: bake them in, a hat replaces them
      if (hatOn) continue; const part = /hood|helmet|hat|cape/i.exec(m.name)?.[0].toLowerCase() ?? 'helmet', uv = m.geometry.getAttribute('uv'); let bone: THREE.Object3D | null = m.parent; while (bone && !(bone as THREE.Bone).isBone) bone = bone.parent;
      s.on(bone?.name ?? 'head').fit(m.matrixWorld).at().import(m.geometry, { c: '#ffffff' }, (i, out) => paletteAt(palette, uv.getX(i), uv.getY(i), art.paint, part, out)); s.fit(null);
    }
    base = { s, motion };
  }
  bases.delete(key); bases.set(key, base); if (bases.size > KEEP_BASES) bases.delete(bases.keys().next().value!);
  const s = base.s.fork(), motion = [...base.motion], kit: Kit = { s, motion, look: def.look, skin: def.id, hat: hatOn };
  s.fit(body); if (armour > 0) armourPlates(kit, armourTier(armour), { shoulders: !art.shoulders && !(hero !== def.hero) });
  for (const d of wears) { s.fit(d.slot === 'hat' ? headOf(hero) : body); if (d.slot === 'hat') HATS[d.id]?.(kit, d); else if (d.slot === 'garland') GARLANDS[d.id]?.(kit, d); else if (d.slot === 'aura') AURAS[d.id]?.(kit, d); }
  return { solid: s.bake('solid', bones.length), air: s.bake('air', bones.length), joints: s.joints, motions: motion, users: 0, used: 0 };
}
function trim(): void {
  while (gears.size > KEEP_GEARS) { let old: string | null = null, when = Infinity; for (const [k, g] of gears) if (!g.users && g.used < when) { when = g.used; old = k; } if (old === null) return; const g = gears.get(old)!; g.solid?.dispose(); g.air?.dispose(); gears.delete(old); }
}

const BASS = (t: number): number => { const b = (t * 2.1) % 1; return Math.exp(-b * 5) + (b > 0.5 ? 0.55 * Math.exp(-((b * 2 + 0.5) % 1) * 7) : 0); };
let seeds = 0;

export function dress(assets: Assets, o: DressOptions): Outfit {
  const def = skinById(o.skin), hero = o.hero ?? def.hero, own = hero === def.hero, model = assets.hero(hero), data = heroData(model), art = (own && SKIN_ART[def.id]) || PLAIN;
  const wears: DecorDef[] = []; for (const id of o.decorations ?? []) { const d = decorById(id); if (d && !wears.some((w) => w.slot === d.slot)) wears.push(d); }
  const level = Math.max(0, Math.floor(o.armour ?? 0)), hat = wears.some((d) => d.slot === 'hat'), u = lookUniforms(), { mesh, material } = data;

  // ---- the body
  const glows = repaint(model, art === PLAIN ? hero : def.id, art.paint, art.shape); bodyMaterial(material, u);
  for (const p of art.hide ?? []) setPartVisible(model, p, false);
  if (hat) for (const p of ['helmet', 'visor', 'hat', 'crown', 'goggles']) setPartVisible(model, p, false);

  // ---- everything worn, in one skeleton with the body
  model.updateMatrixWorld(true); const rigid: THREE.Mesh[] = []; model.traverse((n) => { if ((n as THREE.Mesh).isMesh && n !== mesh) rigid.push(n as THREE.Mesh); });
  const key = [hero, own ? def.id : '', armourTier(level).id, ...wears.filter((d) => d.slot !== 'trail').map((d) => d.id).sort()].join('|'); let gear = gears.get(key);
  if (!gear) gears.set(key, (gear = sculpt(def, art, hero, wears, level, rigid, data.texture, mesh.skeleton.bones)));
  const g = gear; g.users++; g.used = ++clock; trim(); for (const m of rigid) m.removeFromParent();
  const old = mesh.skeleton, rig = new Rig(model, model.getObjectByName('chest')!, old, g.joints, g.motions, seeds++ % 17), skeleton = new THREE.Skeleton([...old.bones, ...rig.bones], [...old.boneInverses, ...rig.inverses]);
  mesh.bind(skeleton, IDENTITY); old.dispose();
  const mats: THREE.Material[] = [], add = (geo: THREE.BufferGeometry | null, mat: () => THREE.Material, name: string, shadow: boolean): THREE.SkinnedMesh | null => {
    if (!geo) return null; const m = mat(), k = new THREE.SkinnedMesh(geo, m); mats.push(m); k.name = name; k.castShadow = shadow; k.receiveShadow = shadow; k.bind(skeleton, IDENTITY);
    k.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, mesh.boundingSphere!.center.y, 0), mesh.boundingSphere!.radius * 1.15); k.boundingBox = mesh.boundingBox; model.add(k); return k;
  };
  const solid = add(g.solid, () => gearMaterial(u), 'gear', true), air = add(g.air, () => airMaterial(u), 'air', false); if (air) air.renderOrder = 6;
  const hit = { flash: 0, dissolve: 0, color: new THREE.Color(1, 1, 1) };
  for (const m of [mesh, solid]) if (m) Object.defineProperty(m.userData, 'hit', { value: hit, enumerable: false });

  // ---- what it leaves in the world
  const wakes: Wake[] = []; if (o.fx) for (const d of wears) if (hasWake(d.id)) wakes.push(new Wake(o.fx, d.id));
  const at = new THREE.Vector3(), beat = art.beat; let alive = true;
  return {
    hero, model,
    flash(k) { hit.flash = k; },
    ghost(on) { u.uGhost.value = on ? 0.5 : 0; },
    dissolve(k) { hit.dissolve = k; if (air) air.visible = k < 0.25; },
    settle() { rig.settle(); },
    update(dt) {
      const t = (u.uT.value += dt); rig.update(dt);
      if (glows) material.emissiveIntensity = GLOW_MAX * (beat === 'bass' ? 0.42 + 0.95 * BASS(t) : beat === 'cracks' ? 0.85 + 0.3 * Math.sin(t * 1.7) * Math.sin(t * 0.9 + 1) : 0.9 + 0.16 * Math.sin(t * 2.2));
      if (wakes.length) { at.setFromMatrixPosition(model.matrixWorld); let seen = true; for (let n: THREE.Object3D | null = model; n; n = n.parent) if (!n.visible) { seen = false; break; } const e = model.matrixWorld.elements, scale = Math.hypot(e[4], e[5], e[6]); for (let i = 0; i < wakes.length; i++) wakes[i].update(dt, at, seen, scale); }
    },
    dispose() { if (!alive) return; alive = false; g.users--; for (const w of wakes) w.dispose(); for (const m of mats) m.dispose(); solid?.removeFromParent(); air?.removeFromParent(); disposeHero(model);
      // The body's geometry is a thin wrapper round buffers that all heroes share: let go of those first, or dispose() would delete them under the others.
      const own = mesh.geometry; for (const n of Object.keys(own.attributes)) own.deleteAttribute(n); own.setIndex(null); own.dispose();
    },
  };
}
