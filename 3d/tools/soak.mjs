#!/usr/bin/env node
// Starts every mode again and again in one page, as a long evening of play would, and watches what stays behind.
//   node tools/soak.mjs [--times 10] [--modes hub,tower,slope,arena] [--seconds 6]
// Prints per start: geometries, textures, programs, JS heap after a forced clean-up, DOM nodes; then errors and foreign requests.
import { chromium } from 'playwright-core';
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; }, times = Number(opt('--times', '10')), sec = Number(opt('--seconds', '6'));
const base = process.env.EL3D_URL ?? 'http://127.0.0.1:5190/', own = new URL(base).host;
const SETUPS = { hub: () => ['hub', {}], flood: () => ['flood', { level: Number(opt('--level', 1)) }], free: () => ['flood', { variant: 'free' }], hunt: () => ['dragon', { variant: 'hunt', difficulty: 1, bot: 1, skip: true }], fly: () => ['dragon', { variant: 'fly', bot: 2 }], magnus: () => ['dragon', { variant: 'magnus', difficulty: 1, bot: 2 }], tower: (i) => ['tower', { level: Number(opt('--level', (i % 4) + 1)), difficulty: 2, auto: 1 }], slope: (i) => ['slope', { track: (i % 3) + 1, difficulty: 2, auto: true }], arena: (i) => ['arena', { arena: ['ring', 'ship', 'frost', 'gears'][i % 4], allies: 1, enemies: 2, difficulty: 2, auto: 1 }] };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gles-egl', '--ozone-platform=headless', '--mute-audio', '--js-flags=--expose-gc'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage(), errors = new Set(), foreign = new Set();
page.on('pageerror', (e) => errors.add(e.message)); page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.add(`${m.type()}: ${m.text().slice(0, 240)}`); });
page.on('request', (r) => { const u = new URL(r.url()); if (/^http|^ws/.test(u.protocol) && u.host !== own) foreign.add(r.url()); });
await page.goto(new URL('?mode=hub', base).href); await page.waitForFunction(() => window.__ready, null, { timeout: 90000 });
for (const mode of opt('--modes', 'hub,tower,slope,arena').split(',')) {
  const rows = [];
  for (let i = 0; i < times; i++) {
    const [id, setup] = SETUPS[mode](i); await page.evaluate(([id, setup]) => window.__game.app.start(id, { ...setup, seed: 5 }), [id, setup]);
    await page.evaluate((s) => window.__game.ff(s), sec); await page.waitForTimeout(250);
    rows.push(await page.evaluate(() => { window.gc?.(); const r = window.__game.app.engine.renderer.info; return { geo: r.memory.geometries, tex: r.memory.textures, prog: r.programs.length, heap: Math.round(performance.memory.usedJSHeapSize / 1048576), dom: document.querySelectorAll('*').length }; }));
  }
  for (const k of ['geo', 'tex', 'prog', 'heap', 'dom']) console.log(`${mode.padEnd(6)} ${k.padEnd(5)} ${rows.map((r) => String(r[k]).padStart(5)).join('')}`);
}
console.log('errors:', [...errors]); console.log('foreign:', [...foreign]); await browser.close();
