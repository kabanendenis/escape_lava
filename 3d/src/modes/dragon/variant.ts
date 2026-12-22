import type { Ctx, ModeSetup } from '../../core/types';
/** One of the three games in this mode. index.ts passes everything through. */
export interface Variant {
  init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void>;
  start(): void; fixedUpdate(dt: number): void; update(dt: number, alpha: number): void; debugState(): Record<string, unknown>; earned?(): number; dispose(): void;
}
/** 150–500 for a first win; a repeat is worth less than half of it, so that nobody has to farm the dragon. */
export function reward(difficulty: number, quality: number, again: boolean): number { const v = 150 + difficulty * 30 + quality * 200; return Math.round((again ? v * 0.4 : v) / 5) * 5; }
