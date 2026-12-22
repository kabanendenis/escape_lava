// Towers of players stand on their foot: what has lost the ground under it comes down, block by block.
import { SOLID } from '../../voxel';
import type { Game } from './game';

export class Towers {
  private readonly own = new Set<number>(); private readonly held = new Set<number>(); private stack: number[] = []; private t = 0; private n = 0; private dirty = false;
  constructor(private readonly g: Game) {}
  placed(x: number, y: number, z: number): void { this.own.add(this.g.world.grid.index(x, y, z)); }
  touch(): void { this.dirty = true; }
  /** Every so often, or right after somebody has dug: whatever is not joined to the ground falls. */
  step(dt: number): void {
    if ((this.t += dt) < (this.dirty ? 0.12 : 0.9)) return; this.t = 0; this.dirty = false; const w = this.g.world, G = w.grid, b = G.blocks, sea = w.seaLevel, { own, held, stack } = this; held.clear(); stack.length = 0;
    for (const i of own) {
      if (!SOLID[b[i]]) { own.delete(i); continue; } let ok = ((i / G.sy) | 0) <= sea + 1.6;
      for (const d of [-G.sy, 1, -1, G.w, -G.w, G.sy]) { const j = i + d; if (!ok && j >= 0 && j < b.length && SOLID[b[j]] && !own.has(j)) ok = true; }
      if (ok) { held.add(i); stack.push(i); }
    }
    while (stack.length) { const i = stack.pop()!; for (const d of [-G.sy, 1, -1, G.w, -G.w, G.sy]) { const j = i + d; if (own.has(j) && !held.has(j)) { held.add(j); stack.push(j); } } }
    this.n = 0; for (const i of own) if (!held.has(i)) { own.delete(i); const x = i % G.w, z = ((i / G.w) | 0) % G.d, y = (i / G.sy) | 0, id = b[i]; w.set(x, y, z, 0); w.cubes.crumbs(id, x, y, z, 5, 4); this.n++; }
    if (this.n > 2) { this.g.sfx('giant_slam', null, 0.45, 1.2); this.g.ctx.engine.shake(0.25); }
  }
  get fell(): number { return this.n; }
}
