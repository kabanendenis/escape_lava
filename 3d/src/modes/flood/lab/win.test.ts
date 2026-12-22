// Every level can be won by somebody with ordinary hands: an eye ray, buttons and legs.
import { expect, it } from 'vitest';
import { play } from './headless';
import { Pilot } from '../pilot';
import { WINS } from './pilots';
for (let level = 1; level <= 8; level++) it(`level ${level} can be won`, async () => {
  const r = await play({ variant: 'levels', level }), p = new Pilot(r.mode.g, WINS[level]); r.mode.pilot = (_g, dt) => p.step(dt); for (let k = 0; k < 24 && !r.result(); k++) await r.step(15); const q = r.result(); r.end(); expect(q?.won).toBe(true); expect(q?.stars).toBeGreaterThan(0); expect(q?.coins).toBeGreaterThanOrEqual(60); expect(q?.coins).toBeLessThanOrEqual(320);
}, 60000);
