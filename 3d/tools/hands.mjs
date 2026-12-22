#!/usr/bin/env node
// A person at the game, move by move: keeps one browser open between commands, so somebody who looks at screenshots can play.
//   node tools/hands.mjs open "?mode=tower&level=1" [--size 1280x720] [--touch] [--port 5231] [--out dir] [--save file.json]
//   node tools/hands.mjs do "<steps>" [--port 5231]        steps run in order, separated by spaces
//   node tools/hands.mjs close
//        lmb:800 / rmb:80+w,Space   hold a mouse button, together with keys
//        face:x,y,z   look at a place   go:x,z,8   run to a place, for at most 8 s
// Steps: w:800 (hold; w+Space:300 both) · Space (tap) · +500 (wait) · shot[:name] · state · sel:<css> · click:x,y · tap:x,y · look:dx,dy · js:<expr>
//        freeze / thaw   the world stands still while you think   turn:w+Space:400   thaw, hold, freeze, screenshot
//        goto:<query> · size:WxH · texts (visible UI text) · log (console, foreign requests) · ff:<s> · perf:<ms>
import { chromium } from 'playwright-core';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';

const [cmd, ...args] = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; };
const port = Number(opt('--port', '5231'));
if (cmd !== 'open') {
  const r = await fetch(`http://127.0.0.1:${port}/`, { method: 'POST', body: cmd === 'close' ? 'close' : args[0] });
  console.log(await r.text()); process.exit(0);
}
const base = process.env.EL3D_URL ?? 'http://127.0.0.1:5190/', origin = new URL(base).origin;
const [width, height] = opt('--size', '1280x720').split('x').map(Number), touch = args.includes('--touch');
const out = opt('--out', `${process.env.TMPDIR ?? '/tmp'}/el3d-hands`); mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gles-egl', '--ozone-platform=headless', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
const page = await context.newPage(), log = [], foreign = new Set();
page.on('console', (m) => { if (!/\[vite\]/.test(m.text())) log.push(`${m.type()}: ${m.text().slice(0, 400)}`); });
page.on('pageerror', (e) => log.push(`pageerror: ${e.stack ?? e.message}`));
page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !/^(data|blob):/.test(u)) foreign.add(u); });
const store = opt('--save'); if (store) await page.addInitScript((s) => { if (!sessionStorage.seeded) { sessionStorage.seeded = '1'; for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } }, JSON.parse(readFileSync(store, 'utf8')));
const go = async (q) => { await page.goto(/^https?:/.test(q) ? q : new URL(q.replace(/^\//, ''), base).href, { waitUntil: 'load' }); await page.waitForFunction(() => window.__ready === true || window.__failed, null, { timeout: 60000 }).catch(() => log.push('never ready')); };
const code = (k) => (/^[a-z]$/i.test(k) ? `Key${k.toUpperCase()}` : /^\d$/.test(k) ? `Digit${k}` : k);
const hold = async (keys, ms) => { const list = keys.split('+').filter(Boolean).map(code); for (const k of list) await page.keyboard.down(k); await page.waitForTimeout(ms); for (const k of list.reverse()) await page.keyboard.up(k); };
const where = () => page.evaluate(() => window.__game.state().pos);
/** Turns the head towards a place, as a mouse would: `part` of the way at a time. */
async function face(x, y, z, part = 0.85) {
  for (let i = 0; i < (part < 0.8 ? 1 : 5); i++) {
    const [a, b] = await page.evaluate(([x, y, z]) => { const c = window.__game.app.engine.views[0].camera ?? window.__game.app.engine.views[0], e = c.matrixWorld.elements, dx = x - e[12], dy = y - e[13], dz = z - e[14], l = Math.hypot(dx, dz), w = Math.atan2(-e[8], -e[10]), g = Math.atan2(dx, dz); let d = g - w; d = Math.atan2(Math.sin(d), Math.cos(d)); return [d, Math.asin(-e[9]) - Math.atan2(dy, l)]; }, [x, y, z]);
    if (Math.abs(a) + Math.abs(b) < 0.02) break; await page.evaluate(([x, y]) => window.dispatchEvent(new CustomEvent('el-look', { detail: { x, y } })), [-a * part * 400, b * part * 400]); await page.waitForTimeout(60);
  }
}
let n = 0;
async function step(s, say) {
  const [head, ...r] = s.split(':'), arg = r.join(':');
  if (/^\+\d+$/.test(s)) await page.waitForTimeout(Number(s.slice(1)));
  else if (head === 'shot') { const f = `${out}/${String(++n).padStart(3, '0')}${arg ? '-' + arg : ''}.png`; await page.screenshot({ path: f }); say(f); }
  else if (head === 'state') say(JSON.stringify(await page.evaluate(() => window.__game.state())));
  else if (head === 'freeze' || head === 'thaw') await page.evaluate((v) => { window.__game.app.engine.paused = v; }, head === 'freeze');
  else if (head === 'turn') { await step('thaw', say); const [k, ms] = arg.split(':'); if (k === '-') await page.waitForTimeout(Number(ms)); else await hold(k, Number(ms ?? 100)); await step('freeze', say); await step('shot:t', say); }
  else if (head === 'sel') await page.click(arg.replaceAll('_', ' '), { timeout: 4000 });
  else if (head === 'click') await page.mouse.click(...arg.split(',').map(Number));
  else if (head === 'lmb' || head === 'rmb') { // lmb:800 or rmb:80+w  the button is held, with keys if named
    const [ms, keys] = arg.split('+'), list = keys ? keys.split(',').map(code) : [], button = head === 'lmb' ? 'left' : 'right'; for (const k of list) await page.keyboard.down(k);
    await page.mouse.down({ button }); await page.waitForTimeout(Number(ms || 80)); await page.mouse.up({ button }); for (const k of list) await page.keyboard.up(k);
  }
  else if (head === 'face') await face(...arg.split(',').map(Number));
  else if (head === 'go') { // go:x,z[,s]  run there, eyes ahead, hop when stuck
    const [x, z, max] = arg.split(',').map(Number), end = Date.now() + (max || 8) * 1000; let was = null, stuck = 0; await page.keyboard.down('KeyW');
    while (Date.now() < end) { const p = await where(), d = Math.hypot(p[0] - x, p[2] - z); if (d < 1.1) break; await face(x, p[1] + 0.9, z, 0.6); if (was && Math.hypot(p[0] - was[0], p[2] - was[2]) < 0.25) { if (++stuck % 2) { await page.keyboard.down('Space'); await page.waitForTimeout(180); await page.keyboard.up('Space'); await page.waitForTimeout(120); await page.keyboard.press('Space'); } } was = p; await page.waitForTimeout(90); }
    await page.keyboard.up('KeyW'); say((await where()).map((v) => v.toFixed(1)).join(','));
  }
  else if (head === 'tap') await page.touchscreen.tap(...arg.split(',').map(Number));
  else if (head === 'look') await page.evaluate(([x, y]) => window.dispatchEvent(new CustomEvent('el-look', { detail: { x, y } })), arg.split(',').map(Number));
  else if (head === 'js') say(JSON.stringify(await page.evaluate(arg.replaceAll('~', ' '))));
  else if (head === 'pad') { // pad:A:80 presses a button, pad:0,1:600 pushes the left stick (x right, y up)
    const [k, ms] = arg.split(':'), i = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right'].indexOf(k), axes = i < 0 ? k.split(',').map(Number) : null;
    await page.evaluate(([i, axes]) => { const pad = window.__pad ??= { connected: true, mapping: 'standard', index: 0, id: 'mock', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; navigator.getGamepads = () => [pad, null, null, null]; if (axes) pad.axes = [axes[0], -axes[1], 0, 0]; else pad.buttons[i] = { pressed: true, value: 1 }; }, [i, axes]);
    await page.waitForTimeout(Number(ms ?? 90)); await page.evaluate(() => { window.__pad.axes = [0, 0, 0, 0]; window.__pad.buttons = window.__pad.buttons.map(() => ({ pressed: false, value: 0 })); }); await page.waitForTimeout(60);
  }
  else if (head === 'goto') await go(arg);
  else if (head === 'size') { const [w, h] = arg.split('x').map(Number); await page.setViewportSize({ width: w, height: h }); }
  else if (head === 'texts') say(await page.evaluate(() => document.body.innerText.replace(/\n+/g, ' | ')));
  else if (head === 'log') say(JSON.stringify({ log: [...new Set(log)], foreign: [...foreign] }, null, 1));
  else if (head === 'ff') say(JSON.stringify(await page.evaluate((x) => window.__game.ff(x), Number(arg))));
  else if (head === 'perf') { await page.evaluate(() => window.__game.perfReset()); await page.waitForTimeout(Number(arg || 3000)); say(JSON.stringify(await page.evaluate(() => window.__game.perf()))); }
  else await hold(head, Number(arg || 70));
}
await go(args[0]?.startsWith('--') ? '/' : args[0] ?? '/');
createServer((req, res) => {
  let body = ''; req.on('data', (d) => { body += d; }); req.on('end', async () => {
    if (body === 'close') { res.end('closed'); await browser.close(); process.exit(0); }
    const lines = []; try { for (const s of body.split(/\s+/).filter(Boolean)) await step(s, (l) => lines.push(l)); } catch (e) { lines.push(`! ${e.message.slice(0, 500)}`); }
    res.end(lines.join('\n') || 'ok');
  });
}).listen(port, '127.0.0.1', () => console.log('open'));
