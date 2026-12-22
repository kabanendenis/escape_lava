import type * as THREE from 'three';
import type { Assets } from '../core/assets';
import { weaponById } from '../core/catalog';
export const SHIELDS = ['shield_A', 'shield_B'];
export const weaponModel = (a: Assets, id: string): THREE.Object3D | null => { const w = weaponById(id); return w.model ? a.model(w.model) : null; };
export const shieldModel = (a: Assets, id: string): THREE.Object3D => a.model(id);
