#!/usr/bin/env node
// Drives the game in headless Chrome on the real GPU. See --help.
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const HELP = `node tools/shot.mjs [url-or-query] [options]
  url-or-query         "?mode=tower&level=1&seed=1", "fx-lab.html", or a full URL. Default "/"
  --do "<script>"      steps separated by spaces, run in order after the page is ready:
                         w:800          hold key W for 800 ms (KeyboardEvent.code or a letter; w+Space:300 holds both)
                         Space          tap
                         +500           wait 500 ms
                         mouse:300,40   move the mouse by dx,dy (camera)     click / rclick
                         click:640,360  click a point                        sel:<css>  click an element
                         shot[:name]    screenshot                           state      print window.__game.state()
                         ff:10          simulate 10 s of game time at once (window.__game.ff)
                         perf:3000      measure 3 s of frames (fps, CPU ms, garbage per second, draw calls, triangles)
                         js:<expr>      evaluate, no spaces in expr; use --eval for longer code
  --eval "<js>"        evaluate before the steps (async ok), print the result
  --out <dir>          where screenshots go (default: $TMPDIR or /tmp/el3d)
  --size WxH           default 1280x720        --touch   emulate a phone
  --ready <ms>         max wait for window.__ready (default 25000; pages that never set it wait 2500)
  EL3D_CHROME=<path> EL3D_ANGLE=d3d11-warp EL3D_LIMIT=<ms>   another browser, graphics layer (Windows), time limit
Prints console errors last and exits 1 if there were any.`;

const args = process.argv.slice(2);
if (args.includes('--help')) { console.log(HELP); process.exit(0); }
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const flags = new Set(['--do', '--eval', '--out', '--size', '--ready']);
const pos = args.filter((a, i) => !a.startsWith('--') && !flags.has(args[i - 1]));
const target = pos[0] ?? '/';
const base = process.env.EL3D_URL ?? 'http://127.0.0.1:5190/';
const url = /^https?:/.test(target) ? target : new URL(target.replace(/^\//, ''), base).href;
const [width, height] = opt('--size', '1280x720').split('x').map(Number);
const out = resolve(opt('--out', `${process.env.TMPDIR ?? '/tmp'}/el3d`));
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.EL3D_CHROME ?? '/usr/bin/google-chrome-stable', headless: true,
  args: ['--ignore-gpu-blocklist', '--enable-gpu', ...(process.env.EL3D_ANGLE ? [`--use-angle=${process.env.EL3D_ANGLE}`] : ['--use-angle=gles-egl', '--ozone-platform=headless']), '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--enable-precise-memory-info'],
});
const hard = setTimeout(() => { console.error('error: run took too long, stopped'); browser.close().finally(() => process.exit(3)); }, Number(process.env.EL3D_LIMIT ?? 110000));
const errors = [];
let n = 0;
try {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: args.includes('--touch'), isMobile: args.includes('--touch') });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); else if (/^\[(shot|warn)\]/.test(m.text())) console.log(m.text()); });
  page.on('pageerror', (e) => errors.push(e.stack ?? e.message));
  page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
  if (process.env.EL3D_LIMIT) page.setDefaultTimeout(Number(process.env.EL3D_LIMIT));
  await page.route('**/favicon.ico', (r) => r.fulfill({ status: 204 }));
  await page.goto(url, { waitUntil: 'load' });
  const max = Number(opt('--ready', '25000'));
  await page.waitForFunction(() => window.__ready !== undefined, null, { timeout: Math.min(2500, max) }).catch(() => {});
  if (await page.evaluate(() => window.__ready === false)) await page.waitForFunction(() => window.__ready === true || window.__failed, null, { timeout: max }).catch(() => console.log('[warn] never became ready'));
  const ev = opt('--eval'); if (ev) console.log('eval:', JSON.stringify(await page.evaluate(ev)));
  const code = (k) => (/^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k);
  const shot = async (name) => { const f = `${out}/${String(++n).padStart(2, '0')}${name ? '-' + name : ''}.png`; await page.screenshot({ path: f }); console.log('shot:', f); };
  for (const step of (opt('--do', '+1500 shot')).split(/\s+/).filter(Boolean)) {
    const [head, ...r] = step.split(':'); const arg = r.join(':');
    if (/^\+\d+$/.test(step)) await page.waitForTimeout(Number(step.slice(1)));
    else if (head === 'shot') await shot(arg);
    else if (head === 'state') console.log('state:', JSON.stringify(await page.evaluate(() => window.__game?.state?.())));
    else if (head === 'ff') console.log(`ff ${arg}s:`, JSON.stringify(await page.evaluate((s) => window.__game.ff(s), Number(arg))));
    else if (head === 'perf') {
      console.log('perf:', JSON.stringify(await page.evaluate(async (ms) => {
        const t = []; let last = performance.now(); const end = last + ms, heap = () => performance.memory?.usedJSHeapSize ?? 0; let was = heap(), made = 0;
        window.__game?.perfReset?.();
        await new Promise((ok) => { const f = (now) => { const h = heap(); if (h > was) made += h - was; was = h; t.push(now - last); last = now; now < end ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); });
        t.shift(); t.sort((a, b) => a - b);
        const avg = t.reduce((a, b) => a + b, 0) / t.length;
        return { fps: +(1000 / avg).toFixed(1), p95ms: +t[Math.floor(t.length * 0.95)].toFixed(1), worstMs: +t.at(-1).toFixed(1), garbageMBs: +(made / 1048576 / (ms / 1000)).toFixed(2), ...(window.__game?.perf?.() ?? {}) };
      }, Number(arg || 3000))));
    } else if (head === 'js') console.log('js:', JSON.stringify(await page.evaluate(arg)));
    else if (head === 'sel') await page.click(arg);
    else if (head === 'mouse') { const [dx, dy] = arg.split(',').map(Number); await page.evaluate(([x, y]) => window.dispatchEvent(new CustomEvent('el-look', { detail: { x, y } })), [dx, dy]); await page.waitForTimeout(60); }
    else if (step === 'click') await page.mouse.click(width / 2, height / 2);
    else if (step === 'rclick') await page.mouse.click(width / 2, height / 2, { button: 'right' });
    else if (head === 'click') { const [x, y] = arg.split(',').map(Number); await page.mouse.click(x, y); }
    else { const keys = head.split('+').map(code); for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(Number(arg || 60)); for (const k of keys.reverse()) await page.keyboard.up(k); await page.waitForTimeout(40); }
  }
} catch (e) { errors.push(`shot.mjs: ${e.message}`); }
clearTimeout(hard);
await browser.close();
if (errors.length) { console.log(`console errors (${errors.length}):`); [...new Set(errors)].slice(0, 12).forEach((e) => console.log('error:', e.slice(0, 900))); process.exit(1); }
console.log('console errors: none');
