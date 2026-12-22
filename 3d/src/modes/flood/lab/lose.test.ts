// Every level can be lost: nobody touches the controls.
import { expect, it } from 'vitest';
import { play } from './headless';
for (let level = 1; level <= 8; level++) it(`level ${level} is lost when nobody moves`, async () => {
  const r = await play({ variant: 'levels', level }); r.mode.pilot = () => {}; for (let k = 0; k < 24 && !r.result(); k++) await r.step(15); const q = r.result(); r.end(); expect(q?.won).toBe(false); expect(q?.coins).toBeGreaterThan(0);
}, 60000);
