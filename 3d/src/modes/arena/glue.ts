// Thin, tolerant views of Fx and Ui: exactly what this mode uses. Widgets that do not exist (stand-in Ui) become no-ops.
import type * as THREE from 'three';
import type { Ctx } from '../../core/types';

export interface EmitterLike { position?: THREE.Vector3; active?: boolean; rate?: number; stop?(): void }
export interface FxLike {
  burst(name: string, pos: THREE.Vector3, o?: { count?: number; dir?: THREE.Vector3; color?: THREE.ColorRepresentation; scale?: number }): void;
  ring(pos: THREE.Vector3, o?: { from?: number; to?: number; life?: number; color?: THREE.ColorRepresentation; kind?: string }): void;
  decal(pos: THREE.Vector3, normal: THREE.Vector3, o?: { size?: number; life?: number }): void;
  emitter(name: string, o?: { position?: THREE.Vector3; rate?: number; scale?: number; color?: THREE.ColorRepresentation; area?: number; dir?: THREE.Vector3 }): EmitterLike;
  trail(o?: { color?: THREE.ColorRepresentation; glow?: number; life?: number }): { push(a: THREE.Vector3, b: THREE.Vector3): void; clear(): void };
  weather?(name: string, amount?: number): void;
}
export const fxOf = (ctx: Ctx): FxLike => ctx.fx as unknown as FxLike;

export interface Bar { set(value: number, shield?: number, max?: number, shieldMax?: number): void; remove(): void }
export interface Teams { score(a: number, b: number): void; fighter(side: 0 | 1, i: number, hp: number): void; remove(): void }
export interface Plate { at(x: number, y: number, visible?: boolean, scale?: number): void; hp(v: number): void; remove(): void; readonly el?: HTMLElement }
export interface Arrow { at(x: number, y: number, behind?: boolean): void; hide(): void; remove(): void }
export interface HudLike {
  bar?(o: object): Bar; teams?(o: object): Teams; plate?(o: object): Plate; arrow?(o: object): Arrow; damage?(x: number, y: number, v: number | string, kind?: string, view?: 0 | 1): void;
  combo?(o: object): { set(n: number, left?: number): void; remove(): void }; ring?(o: object): { set(v: number): void; remove(): void }; show?(on: boolean): void; layout?(v: unknown): void; timer?(o: object): { set(ms: number): void; remove(): void };
}
export const hudOf = (ctx: Ctx): HudLike => ctx.ui.hud as unknown as HudLike;
export interface UiLike { banner(text: string, o?: { sub?: string; tone?: 'lava' | 'ice' | 'gold'; seconds?: number }): void; toast(text: string, o?: { icon?: string; tone?: string }): void; say(name: string, text: string, o?: { portrait?: string; seconds?: number }): void; prompt(t: string | null, view?: 0 | 1): void; countdown(last?: string): Promise<void>; sound?(n: string): void; readonly el?: HTMLElement }
export const uiOf = (ctx: Ctx): UiLike => ctx.ui as unknown as UiLike;
