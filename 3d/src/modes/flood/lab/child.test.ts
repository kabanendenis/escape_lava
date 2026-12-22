// How forgiving is a level? The scripted winner plays it like a child: works for a moment, then stops to look around.
//   CHILD=1 npx vitest run src/modes/flood/lab/child --silent=false        BUSY=0.65,0.5,0.35  share of the time the hands work    SEEDS=4  DIFF=3
import { it } from 'vitest';
import { play } from './headless';
import { Pilot } from '../pilot';
import { WINS } from './pilots';
const L = Number(process.env.CHILD ?? 0), busy = (process.env.BUSY ?? '1,0.65,0.5,0.35').split(',').map(Number), seeds = Number(process.env.SEEDS ?? 3);
const random = (s: number) => (): number => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
it.runIf(L)('child', async () => {
  for (const b of busy) for (let seed = 1; seed <= (b === 1 ? 1 : seeds); seed++) {
    const r = await play({ variant: 'levels', level: L, difficulty: Number(process.env.DIFF ?? 3) as 3 }), g = r.mode.g, p = new Pilot(g, WINS[L]), rnd = random(seed * 977 + 3); let left = 0, on = true;
    r.mode.pilot = (_g, dt) => { if (b < 1 && (left -= dt) <= 0) { on = !on; const work = 0.7 + rnd() * 1.6; left = on ? work : work * (1 / b - 1); } if (on || b === 1) p.step(dt); else { const w = p.m.intent; w.x = w.z = 0; w.jump = w.jumpHeld = w.dash = w.attack = w.attackHeld = w.block = w.use = false; } };
    let t = 0; while (t < 420 && !r.result()) { await r.step(5); t += 5; } const o = r.result(), m = g.miners[0];
    process.stdout.write(`level ${L} busy ${b} seed ${seed}: ${o ? (o.won ? `WON ${o.stars}*` : 'lost') : 'no end'} at ${Math.round(g.time)} s, hearts lost ${m.burns}, back at start ${m.falls}, ${(o?.rows ?? []).map((q) => `${q.label} ${q.value}`).join(', ')}\n`); r.end();
  }
}, 300000);
