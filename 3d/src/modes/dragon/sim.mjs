#!/usr/bin/env node
// Plays the dragon mode without a person: a bot with a chosen skill (1..5) at a chosen difficulty, faster than real time.
// Skill 0 stands still. Q='&from=2' starts at a later part.
//   node src/modes/dragon/sim.mjs hunt "1:1,1:3,3:3,5:5" [seeds] [seconds]     pairs are difficulty:skill
// Prints, per run: won or not, seconds of play, seconds per part, how often each part was lost.
import { chromium } from 'playwright-core';
const [variant = 'hunt', pairs = '1:1,1:3,3:2,3:4,5:3,5:5', seeds = '1', limit = '900'] = process.argv.slice(2);
const base = process.env.EL3D_URL ?? 'http://127.0.0.1:5190/', t0 = Date.now(), WALL = 85000;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gles-egl', '--ozone-platform=headless', '--mute-audio'] });
const jobs = []; for (const p of pairs.split(',')) for (let s = 1; s <= Number(seeds); s++) { const [d, k] = p.split(':'); jobs.push({ d, k, s }); }
const rows = [], errors = [];
const work = async () => {
  for (;;) {
    const j = jobs.shift(); if (!j || Date.now() - t0 > WALL) return;
    const page = await (await browser.newContext({ viewport: { width: 320, height: 180 } })).newPage(); page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${base}?mode=dragon&variant=${variant}&difficulty=${j.d}&bot=${j.k}&seed=${j.s}&skip=true&quality=low${process.env.Q ?? ''}`); await page.waitForFunction(() => window.__ready === true && window.__game.state().state !== 'intro', null, { timeout: 40000 });
    let s = null, g = 0; while (g < Number(limit) && Date.now() - t0 < WALL) { await page.evaluate(() => window.__game.ff(10)); g += 10; s = await page.evaluate(() => window.__game.state()); if (s.state === 'over') break; }
    rows.push(`difficulty ${j.d}  skill ${j.k}  seed ${j.s}  ${s?.state === 'over' ? 'WON ' : 'open'}  play ${s?.t} s  parts ${JSON.stringify(s?.log)}  restarts ${s?.retries ?? 0}  ${s?.note ?? ''}`); await page.context().close();
  }
};
await Promise.all([work(), work(), work(), work()]); await browser.close(); rows.sort().forEach((r) => console.log(r)); if (jobs.length) console.log(`not run: ${jobs.length} (time)`); console.log(errors.length ? `errors: ${[...new Set(errors)].slice(0, 5).join(' | ')}` : 'console errors: none', ` ${((Date.now() - t0) / 1000).toFixed(0)} s`);
