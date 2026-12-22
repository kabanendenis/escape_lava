// Messages between the main thread and the workers. Big arrays are transferred; only lists of changes are copied.
import type { Dims } from './grid';
import type { TerrainOptions, TerrainResult } from './terrain';

export type MeshJob =
  /** Every mesh worker keeps its own copy of the world and is told what changed, so a job is only a few numbers. */
  | { kind: 'world'; dims: Dims; blocks: Uint8Array; lava: Uint8Array; me: number; of: number; fancy: boolean }
  | { kind: 'edit'; idx: Int32Array; id: Uint8Array; lavaIdx: Int32Array; lavaVal: Uint8Array }
  | { kind: 'solid'; id: number; x: number; y: number; z: number }
  /** Sent to all workers: each meshes its share of the sections, then all remember what is on screen now. sections: x, y, z triples. */
  | { kind: 'lava'; id: number; sections: number[]; seaShown: number }
  | { kind: 'paint'; id: number; size: number; from: number; to: number }
  | { kind: 'noise'; id: number; size: number };
export type MeshReply =
  | { kind: 'solid'; id: number; opaque: Uint32Array; cutout: Uint32Array; translucent: Uint32Array; ms: number }
  | { kind: 'lava'; id: number; at: number[]; data: Uint32Array[]; ms: number }
  | { kind: 'paint'; id: number; from: number; albedo: Uint8Array; normal: Uint8Array; ms: number }
  | { kind: 'noise'; id: number; data: Uint8Array; ms: number };

export interface Edits { idx: Int32Array; id: Uint8Array; placed: Uint8Array }
export type SimJob =
  | { kind: 'generate'; dims: Dims; options: TerrainOptions; sea: 'lava' | 'none'; seaLevel: number }
  | { kind: 'load'; dims: Dims; blocks: Uint8Array; lava: Uint8Array; placed?: Uint8Array; sea: 'lava' | 'none'; seaLevel: number }
  | { kind: 'step'; edits: Edits | null; focus: [number, number, number]; steps: number; seaLevel: number }
  | { kind: 'source'; i: number; rate: number; total: number } | { kind: 'clearSources' } | { kind: 'drain' } | { kind: 'ignite'; i: number; energy: number };
export type SimReply =
  | { kind: 'world'; blocks: Uint8Array; lava: Uint8Array; spots: TerrainResult['spots'] | null; ms: number }
  | { kind: 'step'; lavaIdx: Int32Array; lavaVal: Uint8Array; blockIdx: Int32Array; blockNew: Uint8Array; blockOld: Uint8Array; eventIdx: Int32Array; eventType: Uint8Array; active: number; ms: number };

export type LightJob =
  | { kind: 'init'; dims: Dims; blocks: Uint8Array; lava: Uint8Array; sun: [number, number, number] }
  | { kind: 'update'; idx: Int32Array; id: Uint8Array; lavaIdx: Int32Array; lavaVal: Uint8Array; focus: [number, number, number]; max: number; sun: [number, number, number] | null };
export type LightReply =
  | { kind: 'init'; light: Uint8Array; sun: Uint8Array; ms: number }
  | { kind: 'update'; bricks: Int32Array; data: Uint8Array; sun: Uint8Array | null; more: boolean; ms: number };
