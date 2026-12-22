#!/usr/bin/env node
// What a frame really costs: draws as fast as the machine can (no 60 Hz limit) and switches parts of the picture off one by one.
//   node tools/cost.mjs "?mode=hub&env=islandDay" [WxH=1920x1080] [ms per test=1500] [slow the processor N times=1]
import { chromium } from 'playwright-core';
const [q = '?mode=hub', size = '1920x1080', ms = '1500', slow = '1'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gles-egl', '--ozone-platform=headless', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync'] });
const stop = setTimeout(() => browser.close().finally(() => process.exit(3)), 85000);
const page = await browser.newPage({ viewport: { width, height } }); page.on('pageerror', (e) => console.log('error', e.message));
await page.goto(new URL(q, process.env.EL3D_URL ?? 'http://127.0.0.1:5190/').href); await page.waitForFunction(() => window.__ready === true, null, { timeout: 40000 }); await page.waitForTimeout(4000);
if (Number(slow) > 1) { const c = await page.context().newCDPSession(page); await c.send('Emulation.setCPUThrottlingRate', { rate: Number(slow) }); await page.waitForTimeout(1500); }
const rows = await page.evaluate(async ([ms, quick]) => {
  const e = window.__game.app.engine, out = [], gl = e.renderer.getContext(); e.autoResolution = false;
  const set = (k) => { e.scale = k; e.resize(); };
  const run = async (name) => { await new Promise((r) => setTimeout(r, 350)); const t0 = performance.now(); let n = 0; await new Promise((ok) => { const f = () => { n++; performance.now() - t0 < ms ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); }); const p = e.perf(); out.push(`${name.padEnd(26)} ${((performance.now() - t0) / n).toFixed(1).padStart(5)} ms a frame   clock ${p.gpuMs} ms   cpu ${p.cpuAvgMs} ms   ${p.calls} calls   ${Math.round(p.triangles / 1000)}k triangles`); e.perfReset(); };
  set(1); await run('everything, scale 1'); if (quick) return out; set(0.7); await run('scale 0.7'); set(0.3); await run('scale 0.3'); set(1);
  const sm = e.renderer.shadowMap; sm.autoUpdate = false; await run('shadows frozen'); sm.autoUpdate = true;
  const s = e.scene; const big = []; s.traverse((o) => { if (o.isMesh && o.visible) { const g = o.geometry, t = ((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3) * (o.isInstancedMesh ? o.count : 1); big.push([t, o]); } }); big.sort((a, b) => b[0] - a[0]);
  out.push('largest: ' + big.slice(0, 12).map(([t, o]) => `${o.name || o.material?.name || o.type}${o.isInstancedMesh ? `×${o.count}` : ''} ${Math.round(t / 1000)}k${o.castShadow ? ' +shadow' : ''}`).join(', '));
  big.slice(0, 6).forEach(([, o]) => { o.visible = false; }); await run('without the 6 largest'); big.slice(0, 6).forEach(([, o]) => { o.visible = true; });
  const views = e.views; e.scene = null; await run('no picture at all'); e.scene = s; e.views = views;
  return out;
}, [Number(ms), Number(slow) > 1]);
rows.forEach((r) => console.log(r)); clearTimeout(stop); await browser.close();
