// Every level can be lost: nobody touches the controls.
import { expect, it } from 'vitest';
import { play } from './headless';
for (let level = 1; level <= 8; level++) it(`level ${level} is lost when nobody moves`, async () => {
  const r = await play({ variant: 'levels', level }); r.mode.pilot = () => {}; for (let k = 0; k < 24 && !r.result(); k++) await r.step(15); const q = r.result(); r.end(); expect(q?.won).toBe(false); expect(q?.coins).toBeGreaterThan(0);
}, 60000);
it('endless ends by itself and pays by the time', async () => {
  const r = await play({ variant: 'endless', seed: 3 }); r.mode.pilot = () => {}; for (let k = 0; k < 24 && !r.result(); k++) await r.step(15); const q = r.result() as unknown as { record: { board: string; value: number }; coins: number }; r.end(); expect(q.record.board).toBe('flood.endless'); expect(q.record.value).toBeGreaterThan(30000); expect(q.coins).toBeGreaterThan(10); expect(q.coins).toBeLessThan(320);
}, 60000);
it('free building has no danger and no end', async () => {
  const r = await play({ variant: 'free', seed: 3 }); r.mode.pilot = () => {}; const m = r.mode.g.miners[0]; m.motor.teleport({ x: 3, y: 8, z: 3 }); await r.step(20); expect(r.result()).toBeNull(); expect(m.hearts).toBe(3); r.end();
}, 60000);
