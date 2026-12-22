#!/usr/bin/env node
// Lets a scripted clumsy child play and counts how it went.
//   node tools/child.mjs "?mode=tower&level=1&difficulty=1" [--runs 6] [--clumsy 0.6] [--mouse] [--json] [--trace]
//   --career 8: every child tries the level again and again, remembering what hurt, until it is won (at most 8 times)
//   more: --jobs 4 (pages at once) · --shots "hidden|unseen|burn|fall" --out dir (a picture of every such moment)
// clumsy 0 = a good ten-year-old … 1 = plays for the first time. Every run gets another seed for the level and the child.
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(n); return i < 0 ? d : args[i + 1]; }, query = args[0], runs = Number(opt('--runs', '6')), clumsy = Number(opt('--clumsy', '0.6')), from = Number(opt('--from', '1'));
const base = process.env.EL3D_URL ?? 'http://127.0.0.1:5190/', code = readFileSync(new URL('./child-player.js', import.meta.url), 'utf8'), kind = /mode=(\w+)/.exec(query)[1];
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gles-egl', '--ozone-platform=headless', '--mute-audio'] });
const errors = new Set(), all = [], jobs = Math.min(runs, Number(opt('--jobs', '4'))), shots = opt('--shots', ''), out = opt('--out', `${process.env.TMPDIR ?? '/tmp'}/el3d-child`); mkdirSync(out, { recursive: true });
let next = from; const career = Number(opt('--career', '1')), careers = [], lost = [];
await Promise.all(Array.from({ length: jobs }, async () => {
  // Every page in its own window, so that none of them counts as hidden and falls asleep.
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } }), page = await context.newPage(); let n = 0, seed = 0;
  page.on('pageerror', (e) => errors.add(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.add(m.text().slice(0, 300)); });
  if (shots) await page.exposeFunction('__snap', async (label) => { if (n++ < 14) { const f = `${out}/${kind}-${seed}-${String(n).padStart(2, '0')}-${label.replace(/[^\w]+/g, '_')}.png`; await page.screenshot({ path: f }); console.log('shot:', f); } });
  while (next < from + runs) {
    seed = next++; let memory = null; const tries = []; if (page.url().startsWith('http')) await page.evaluate(() => localStorage.clear());
    for (let k = 0; k < career; k++) {
      n = 0; await page.goto(new URL(`${query}&seed=${seed + k * 100}`, base).href); await page.waitForFunction(() => window.__ready === true || window.__failed, null, { timeout: 90000 }); await page.evaluate(code);
      const r = await page.evaluate(([k, o]) => window.__child[k](o), [kind, { clumsy, seed: seed + k * 100, mouse: args.includes('--mouse'), trace: args.includes('--trace'), shots, memory }]); all.push(r); memory = r.memory; tries.push(r);
      if (args.includes('--json')) console.log(JSON.stringify(r)); else if (!args.includes('--short')) console.log(line(kind, seed, r));
      if (r.won) break;
    }
    careers.push(tries.at(-1).won ? tries.length : Infinity); lost.push(...tries.filter((r) => !r.won).map((r) => r.seconds));
  }
}));
console.log(summary(kind, all)); if (career > 1) console.log(`   tries until won: ${careers.sort((a, b) => a - b).map((x) => (x === Infinity ? `>${career}` : x)).join(' ')}`); if (errors.size) console.log('errors:', [...errors].slice(0, 5)); await browser.close();

function line(k, i, r) { if (k === 'tower') return `#${i} ${r.people.map((p) => `${p.state === 'home' ? `HOME place ${p.place}` : `${p.state} at ${p.top}/${r.height} m`} ♥${p.hearts} burns ${p.burns} falls ${p.falls} coins ${p.coins}`).join(' | ')} · ${r.seconds}s · gems ${r.crystals} · hero hidden ${r.cams.hidden}% close ${r.cams.close}% next step unseen ${r.cams.unseen}\n    ${r.deaths.map((d) => (typeof d === 'string' ? d : `${d.t}s ${d.what} ${d.at}${d.saw === 'yes' ? '' : ` (unseen: ${d.saw})`}${d.hz ? ` ${d.hz}` : ''}`)).join('\n    ')}`; return `#${i} ${JSON.stringify(r)}`; }
function summary(k, a) {
  const mean = (f) => (a.reduce((s, x) => s + f(x), 0) / Math.max(1, a.length)).toFixed(1), sum = (f) => { const o = {}; for (const r of a) for (const [n, v] of Object.entries(f(r))) o[n] = (o[n] ?? 0) + v; return Object.entries(o).sort((x, y) => y[1] - x[1]).map(([n, v]) => `${n} ${(v / a.length).toFixed(1)}`).join(', '); };
  if (k === 'slope') return `== ${query} · first ${a.filter((r) => r.won).length}/${a.length} · podium ${a.filter((r) => r.podium).length}/${a.length} · places ${a.map((r) => r.place.join('+')).join(' ')} · time ${mean((r) => r.time)} (first ${mean((r) => r.bestTime)}) · coins ${mean((r) => r.coins)}\n   per race: ${sum((r) => r.count)}`;
  if (k === 'arena') return `== ${query} · won ${a.filter((r) => r.won).length}/${a.length} · ${a.map((r) => r.score).join(' ')} · KOs ${mean((r) => r.kos[0])} · ${mean((r) => r.seconds)}s · hidden ${mean((r) => r.hidden)}% · watching a hidden friend ${mean((r) => r.watchHidden)}% · own outs: ${sum((r) => r.falls)}`;
  const p = a.flatMap((r) => r.people), home = p.filter((x) => x.state === 'home'), avg = (l, f) => (l.reduce((s, x) => s + f(x), 0) / Math.max(1, l.length)).toFixed(1), at = {}, un = {}, sp = {};
  for (const r of a) { for (const d of r.deaths) if (d.at) { const n = d.at.replace(/^\d+:/, ''); at[n] = (at[n] ?? 0) + 1; } for (const [n, v] of Object.entries(r.unseen)) un[n] = (un[n] ?? 0) + v; for (const [n, v] of Object.entries(r.spots)) sp[n] = (sp[n] ?? 0) + v; }
  const top = (o, n = 10) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map(([n, v]) => `${n} ×${v}`).join(', ');
  return `== finished ${home.length}/${p.length} · burns ${avg(p, (x) => x.burns)} falls ${avg(p, (x) => x.falls)} per run · coins ${avg(p, (x) => x.coins)} · time ${avg(a, (r) => r.seconds)}s · places ${home.map((x) => x.place).join(' ')}\n   deaths: ${top(at)}\n   next step not in the picture: ${top(un)}\n   hero hidden at: ${top(sp, 8)}`;
}
