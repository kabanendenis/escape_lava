// Where is the lava after a while? LAVA=2 AT=60 [Z=50|X=40] npx vitest run src/modes/flood/lab/lava  (from above: depth in blocks; or a cut)
import { it } from 'vitest';
import { play } from './headless';
import { Pilot } from '../pilot';
import { WINS } from './pilots';
import { SOLID } from '../../../voxel/blocks';
const L = Number(process.env.LAVA ?? 0), Z = process.env.Z, X = process.env.X;
it.runIf(L)('lava', async () => {
  const r = await play({ variant: 'levels', level: L }); const p = new Pilot(r.mode.g, process.env.WIN ? WINS[L] : function* () { /* nothing */ }); r.mode.pilot = (_g, dt) => p.step(dt); await r.step(Number(process.env.AT ?? 60)); const w = r.mode.g.world, { w: W, h: H, d: D } = w.grid, sea = w.seaLevel; let out = `sea ${sea} goal ${r.mode.g.goalKey}\n`, all = 0;
  for (const v of w.lava) if (v < 241) all += v;
  if (Z || X) for (let y = H - 1; y >= 0; y--) { out += String(y).padStart(3) + ' '; for (let k = 0; k < (Z ? W : D); k++) { const a = Z ? k : Number(X), b = Z ? Number(Z) : k, v = w.lavaAt(a, y, b); out += v ? (v > 240 ? '=' : String(Math.min(9, Math.ceil(v / 27)))) : SOLID[w.get(a, y, b)] ? '#' : '.'; } out += '\n'; }
  else for (let z = 0; z < D; z += 2) { out += String(z).padStart(3) + ' '; for (let x = 0; x < W; x++) { let v = 0; for (let y = H - 1; y > 0; y--) { const q = w.lavaAt(x, y, z); if (q > 0 && q < 241) v += q; } out += v ? (v > 240 ? String(Math.min(9, Math.round(v / 240))) : '~') : '.'; } out += '\n'; }
  process.stdout.write(out + `finite lava ${Math.round(all / 240)}\n`); r.end();
}, 60000);
