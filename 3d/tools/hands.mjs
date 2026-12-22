#!/usr/bin/env node
// A person at the game, move by move: keeps one browser open between commands, so somebody who looks at screenshots can play.
//   node tools/hands.mjs open "?mode=tower&level=1" [--size 1280x720] [--touch] [--port 5231] [--out dir] [--save file.json]
//   node tools/hands.mjs do "<steps>" [--port 5231]        steps run in order, separated by spaces
//   node tools/hands.mjs close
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
