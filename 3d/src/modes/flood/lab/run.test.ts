// Watch one level from the command line: LEVEL=3 npx vitest run src/modes/flood/lab/run --silent=false
import { it } from 'vitest';
import { play } from './headless';
import { Pilot } from '../pilot';
import { WINS } from './pilots';
const L = Number(process.env.LEVEL ?? 0), idle = process.env.IDLE;
it.runIf(L)('run', async () => {
  const r = await play({ variant: 'levels', level: L }), g = r.mode.g, p = new Pilot(g, idle ? function* () { /* nothing */ } : WINS[L]); r.mode.pilot = (_g, dt) => p.step(dt); let out = '';
  for (let k = 0; k < 100 && !r.result(); k++) { await r.step(Number(process.env.EVERY ?? 5)); const d = r.mode.debugState!() as Record<string, unknown>; delete d.stats; out += JSON.stringify(d).slice(0, 420) + '\n'; }
  process.stdout.write(out + JSON.stringify(r.result()) + '\n'); r.end();
}, 100000);
