// Magnus himself: his hand for the finale piece, and all of him for the way out. Headless runs never load him.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { createMagnus, createMagnusHand, loadMagnus, type Magnus, type MagnusHand } from '../../creatures/magnus';

let ready = false;
export async function loadGiant(): Promise<void> { try { await loadMagnus(); ready = true; } catch (e) { console.warn('tower: no Magnus today', e); } }
export function giantHand(): MagnusHand | null { return ready ? createMagnusHand(1, { mood: 0.9 }) : null; }
export function giant(ctx: Ctx): Magnus | null {
  if (!ready) return null; const m = createMagnus({ mood: 0.95, shadows: false }); m.root.visible = false; ctx.scene.add(m.root); return m;
}
export const basis = (() => {
  const x = new THREE.Vector3(), m = new THREE.Matrix4();
  /** Turns a hand so that its arm points along `arm` and its palm looks along `palm`. */
  return (o: THREE.Object3D, arm: THREE.Vector3, palm: THREE.Vector3): void => { x.crossVectors(arm, palm); m.makeBasis(x, arm, palm); o.quaternion.setFromRotationMatrix(m); };
})();
