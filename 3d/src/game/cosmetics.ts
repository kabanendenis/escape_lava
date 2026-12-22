// Turns a skin id from the catalogue into a dressed hero. Placeholder until the wardrobe task replaces it.
import * as THREE from 'three';
import type { Assets, HeroId } from '../core/assets';
import { skinById } from '../core/catalog';

export interface Outfit {
  hero: HeroId; model: THREE.Object3D;
  /** 0..1 white flash. */
  flash(k: number): void;
  ghost(on: boolean): void;
  update(dt: number): void;
  dispose(): void;
}
export function dress(assets: Assets, o: { skin?: string; hero?: HeroId; decorations?: string[] }): Outfit {
  const hero = o.hero ?? skinById(o.skin).hero, model = assets.hero(hero);
  const mats: THREE.MeshStandardMaterial[] = [];
  model.traverse((n) => { const m = (n as THREE.Mesh).material; if (m) mats.push(m as THREE.MeshStandardMaterial); });
  return {
    hero, model,
    flash: (k) => { for (const m of mats) { m.emissive?.setRGB(k, k, k); m.emissiveIntensity = k; } },
    ghost: (on) => { for (const m of mats) { m.transparent = on; m.opacity = on ? 0.55 : 1; } },
    update: () => {}, dispose: () => { for (const m of mats) m.dispose(); },
  };
}
