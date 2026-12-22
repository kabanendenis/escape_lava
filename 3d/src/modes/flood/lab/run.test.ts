// Watch one level from the command line: LEVEL=3 npx vitest run src/modes/flood/lab/run --silent=false
import { it } from 'vitest';
import { play } from './headless';
import { Pilot } from '../pilot';
import { WINS } from './pilots';
const L = Number(process.env.LEVEL ?? 0), V = process.env.VAR, idle = process.env.IDLE;
it.runIf(L || V)('run', async () => {
  const r = await play({ variant: V ?? 'levels', level: L || 1, seed: process.env.SEED ? Number(process.env.SEED) : undefined, difficulty: Number(process.env.DIFF ?? 3) as 3 }), g = r.mode.g, p = new Pilot(g, idle ? function* () { /* nothing */ } : WINS[V ? 100 : L]); r.mode.pilot = (_g, dt) => p.step(dt); let out = '';
  const every = Number(process.env.EVERY ?? 5); for (let k = 0; k * every < 360 && !r.result(); k++) { await r.step(every); const d = r.mode.debugState!() as Record<string, unknown>; delete d.stats; delete d.yaw; delete d.over; delete d.level; d.rivals = g.rivals.map((q) => (q.out ? 'out' : q.m.motor.pos.toArray().map(Math.round).join(',') + 'n' + q.m.slots[0].n)); d.n = g.miners[0].slots.map((q) => q.n); out += JSON.stringify(d).slice(0, 420) + '\n'; }
  process.stdout.write(out + JSON.stringify(r.result()) + '\n'); r.end();
}, 100000);
