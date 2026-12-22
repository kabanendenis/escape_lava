// What a level is: a piece of land, a kit for the hands and a small script.
import * as THREE from 'three';
import type { EnvPreset } from '../../../fx/sky';
import type { Dims } from '../../../voxel/grid';
import type { PlayerInput } from '../../../core/input';
import type { Game } from '../game';
import type { Slot } from '../items';
import type { Miner } from '../miner';
import type { Land, Look } from '../shape';
import type { Key } from '../strings';
import { s } from '../strings';
import type { ModeResult } from '../../../core/types';
import { clock } from '../../../core/i18n';

export interface Result { won: boolean; stars: [boolean, boolean, boolean]; rows: { label: string; value: string }[]; /** Extra coins on top of the crystals. */ bonus?: number; note?: string }
/** What the result screen gets when a variant does not count crystals. */
export type Finish = Pick<ModeResult, 'won' | 'title' | 'subtitle' | 'coins' | 'record'>;
export interface Spec {
  id: number; name: Key; line: Key; seed: number; dims: Dims; look: Look; env: EnvPreset; sea: number; par: number; night?: boolean;
  spawn: [number, number, number?]; yaw: number; kit: () => Slot[]; build(l: Land): void; make(g: Game): Level;
}
export type P3 = { x: number; y: number; z: number };

export abstract class Level {
  /** Hero of the last picture: the camera circles around it. */
  readonly focus = new THREE.Vector3(64, 20, 64); view = 34;
  constructor(readonly g: Game, readonly spec: Spec) {}
  abstract update(dt: number): void;
  abstract stars(): [boolean, boolean, boolean];
  rows(): { label: string; value: string }[] { return []; }
  /** Models that only this level needs. */
  async load(): Promise<void> {}
  /** Called once when everything stands and the picture is on. */
  begin(): void {}
  /** A place to come back to that no trail knows of. */
  haven(_m: Miner): THREE.Vector3 | null { return null; }
  /** Light the hero carries, 0..1; in caves it comes by itself. */
  lamp = 0;
  /** Under the ground: the surface is not a place to come back to. */
  readonly deep: boolean = false;
  /** Hearts are gone. True = the level has dealt with it itself. */
  fallen(_m: Miner): boolean { return false; }
  /** This one is out for now: do not draw. */
  gone(_m: Miner): boolean { return false; }
  /** Extra controls of a variant, after the usual ones have been read. */
  input(_m: Miner, _p: PlayerInput, _dt: number): void {}
  /** The "item" button. True = used. */
  item(_m: Miner): boolean { return false; }
  finish(): Finish | null { return null; }
  /** No dry place is left. */
  drowned(_m: Miner): void { this.lose(); }
  get tidy(): boolean { return this.g.respawns === 0; }
  protected fast(): boolean { return this.g.time * 1000 <= this.spec.par * 1000; }
  win(): void { if (this.g.over) return; this.g.end({ won: true, stars: this.stars(), rows: [...this.rows(), { label: s('rowTime'), value: clock(this.g.time * 1000) }] }); }
  lose(note?: string): void { if (this.g.over) return; this.g.end({ won: false, stars: [false, false, false], rows: this.rows(), note }); }
  /** Something extra the mode draws every frame. */
  draw(_dt: number, _alpha: number): void {}
  dispose(): void {}
}
export const mid = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x + 0.5, y + 0.02, z + 0.5);
/** Which way to look from a to b: yaw 0 = +z. */
export const facing = (ax: number, az: number, bx: number, bz: number): number => Math.atan2(bx - ax, bz - az);
