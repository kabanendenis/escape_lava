// Pictures of people. In a test there is no document and no model: then everybody is a quiet stand-in, and the rules run the same.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Character, type CharacterOptions } from '../../game/character';

export const HEADLESS = typeof document === 'undefined';
/** Swallows any call, any property: a stand-in for things that only draw. */
export function nothing<T>(): T { const f: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : f), apply: () => f, construct: () => f as object, set: () => true }); return f as T; }
export const makeBody = (ctx: Ctx, o: CharacterOptions): Character => (HEADLESS ? nothing<Character>() : new Character(ctx, { marker: false, ...o }));

let skin: THREE.Material | null = null, many: THREE.Material | null = null;
/**
 * three draws all shadows with one material and changes its program whenever a skinned, an instanced and a plain mesh follow each
 * other: hundreds of kilobytes of garbage per second. With a material of its own for each kind nothing changes any more.
 */
export function splitShadows(root: THREE.Object3D): void {
  skin ??= new THREE.MeshDepthMaterial(); many ??= new THREE.MeshDepthMaterial();
  root.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !m.castShadow || m.customDepthMaterial || Array.isArray(m.material) || m.material.alphaTest > 0) return; if ((o as THREE.SkinnedMesh).isSkinnedMesh) m.customDepthMaterial = skin!; else if ((o as THREE.InstancedMesh).isInstancedMesh) m.customDepthMaterial = many!; });
}
