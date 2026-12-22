// Generates the world, then runs lava, fire and melting on its own copy of the blocks.
import { Grid, type Dims } from './grid';
import { LavaSim } from './fluid';
import { generate } from './terrain';
import type { SimJob, SimReply } from './protocol';

let sim: LavaSim | null = null;
const send = (m: SimReply, t: Transferable[]): void => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, t);
function start(dims: Dims, blocks: Uint8Array, lava: Uint8Array, sea: 'lava' | 'none', level: number, placed?: Uint8Array): void {
  sim = new LavaSim(new Grid(dims, blocks), lava); if (placed) sim.placed.set(placed); if (sea === 'lava') sim.initSea(level); sim.wakeAll();
}
self.onmessage = (e: MessageEvent<SimJob>) => {
  const j = e.data, t0 = performance.now();
  if (j.kind === 'generate') {
    const r = generate(j.dims, { ...j.options, seaLevel: j.seaLevel }); start(j.dims, r.grid.blocks, r.lava, j.sea, j.seaLevel);
    const blocks = r.grid.blocks.slice(), lava = (sim as LavaSim).lava.slice(); send({ kind: 'world', blocks, lava, spots: r.spots, ms: performance.now() - t0 }, [blocks.buffer, lava.buffer]); return;
  }
  if (j.kind === 'load') { start(j.dims, j.blocks, j.lava, j.sea, j.seaLevel, j.placed); const blocks = j.blocks.slice(), lava = (sim as LavaSim).lava.slice(); send({ kind: 'world', blocks, lava, spots: null, ms: performance.now() - t0 }, [blocks.buffer, lava.buffer]); return; }
  if (!sim) return;
  if (j.kind === 'source') sim.addSource(j.i, j.rate, j.total);
  else if (j.kind === 'clearSources') sim.clearSources();
  else if (j.kind === 'drain') sim.removeAll();
  else if (j.kind === 'ignite') sim.ignite(j.i, j.energy);
  else if (j.kind === 'step') {
    if (j.edits) for (let k = 0; k < j.edits.idx.length; k++) sim.setBlock(j.edits.idx[k], j.edits.id[k], j.edits.placed[k] === 1);
    [sim.fx, sim.fy, sim.fz] = j.focus; if (j.seaLevel !== sim.seaLevel) sim.rise(j.seaLevel);
    const r = sim.step(), lavaIdx = r.lavaIdx.slice(0, r.lava), lavaVal = r.lavaVal.slice(0, r.lava), blockIdx = r.blockIdx.slice(0, r.blocks), blockNew = r.blockNew.slice(0, r.blocks), blockOld = r.blockOld.slice(0, r.blocks), eventIdx = r.eventIdx.slice(0, r.events), eventType = r.eventType.slice(0, r.events);
    send({ kind: 'step', lavaIdx, lavaVal, blockIdx, blockNew, blockOld, eventIdx, eventType, active: r.active, ms: performance.now() - t0 }, [lavaIdx.buffer, lavaVal.buffer, blockIdx.buffer, blockNew.buffer, blockOld.buffer, eventIdx.buffer, eventType.buffer]);
  }
};
