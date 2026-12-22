// Weapons and shields for the hand.
//   character.hold('r', weaponModel(assets, 'sword_flame')); character.hold('l', shieldModel(assets, 'shield_frost'));
// Geometry and both materials are built once and shared by everybody (userData.shared: the app leaves them alone when a world goes),
// so a copy costs one or two draw calls, no memory and no clean-up: just take it off the hand. The designs are in accessories/arsenal.ts.
import * as THREE from 'three';
import type { Assets } from '../core/assets';
import { ARSENAL, SHIELD_ART } from './accessories/arsenal';
import { airMaterial, gearMaterial, lookUniforms } from './accessories/materials';
import { Sculpt } from './accessories/sculpt';

interface Made { solid: THREE.BufferGeometry | null; air: THREE.BufferGeometry | null }
const made = new Map<string, Made>(), look = lookUniforms();
let mats: { solid: THREE.Material; air: THREE.Material } | null = null;
/** Fire and light move by the clock of the wall, also while the game is paused in the shop. */
const tick = (): void => { look.uT.value = (performance.now() / 1000) % 3600; };

function build(id: string, design: (s: Sculpt) => void): THREE.Group {
  let g = made.get(id);
  if (!g) {
    const s = new Sculpt(); design(s); g = { solid: s.bake('solid'), air: s.bake('air') }; made.set(id, g);
    g.solid?.computeBoundingSphere(); if (g.air) { g.air.computeBoundingSphere(); g.air.boundingSphere!.radius += 0.8; } // sparks fly out of their box
  }
  if (!mats) { mats = { solid: gearMaterial(look, false), air: airMaterial(look) }; mats.solid.userData.shared = mats.air.userData.shared = true; }
  const o = new THREE.Group(); o.name = id;
  if (g.solid) { const m = new THREE.Mesh(g.solid, mats.solid); m.castShadow = m.receiveShadow = true; m.onBeforeRender = tick; o.add(m); }
  if (g.air) { const m = new THREE.Mesh(g.air, mats.air); m.renderOrder = 6; o.add(m); }
  return o;
}

/** A new copy of any weapon from the catalogue; null for bare fists. For ids of your own give the KayKit model to use instead. */
export function weaponModel(assets: Assets, id: string | null | undefined, model?: string): THREE.Object3D | null {
  if (!id || id === 'none') return null; const d = ARSENAL[id]; return d ? build(id, d) : assets.model(model ?? id);
}
export const SHIELDS = Object.keys(SHIELD_ART) as readonly string[];
/** A new copy of a shield: one of SHIELDS, or a plain KayKit model name. */
export function shieldModel(assets: Assets, id: string): THREE.Object3D { const d = SHIELD_ART[id]; return d ? build(id, d) : assets.model(id); }
