import { expect, it } from 'vitest';
import { play } from './headless';
it('level 1 is lost when nobody moves', async () => {
  const t0 = performance.now(), r = await play({ variant: 'levels', level: 1 }); r.mode.pilot = () => {}; for (let k = 0; k < 10 && !r.result(); k++) { await r.step(40); console.log(k, JSON.stringify(r.mode.debugState!()), Math.round(performance.now() - t0)); }
  expect(r.result()?.won).toBe(false); r.end();
}, 120000);
