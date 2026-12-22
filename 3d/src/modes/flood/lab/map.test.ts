// Look at a level without a picture: MAP=2 [Z=50] npx vitest run src/modes/flood/lab/map
// Heights from above (every second column), or a cut through the land at one z (or X=..).
import { it } from 'vitest';
import { Land } from '../shape';
import { levelSpec } from '../levels';
import { SOLID } from '../../../voxel/blocks';
const L = Number(process.env.MAP ?? 0), Z = process.env.Z, X = process.env.X;
it.runIf(L)('map', () => {
  const s = levelSpec(L), l = new Land(s.dims, s.seed, s.look); s.build(l); const { w, h, d } = s.dims; let out = '';
  if (Z || X) for (let y = h - 1; y >= 0; y--) { out += String(y).padStart(3) + ' '; for (let k = 0; k < (Z ? w : d); k++) { const a = Z ? k : Number(X), b = Z ? Number(Z) : k, id = l.grid.get(a, y, b); out += SOLID[id] ? '#' : id ? '*' : l.lava?.[l.grid.index(a, y, b)] ? '~' : y < s.sea ? '-' : '.'; } out += '\n'; }
  else for (let z = 0; z < d; z += 2) { out += String(z).padStart(3) + ' '; for (let x = 0; x < w; x += 1) { const t = l.top(x, z); out += t <= s.sea ? ' ' : (t).toString(36).slice(-1); } out += '\n'; }
  process.stdout.write(out);
});
