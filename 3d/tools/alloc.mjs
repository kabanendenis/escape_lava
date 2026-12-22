#!/usr/bin/env node
// Who makes garbage: samples allocations for a few seconds of play. node tools/alloc.mjs "?mode=tower&level=5&auto=1" [seconds=6]
import { chromium } from 'playwright-core';
const [q = '?mode=tower&level=5&auto=1', sec = '6'] = process.argv.slice(2), url = new URL(q, process.env.EL3D_URL ?? 'http://127.0.0.1:5190/').href;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=gles-egl', '--ozone-platform=headless', '--mute-audio'] });
const stop = setTimeout(() => browser.close().finally(() => process.exit(3)), 70000);
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }); await page.goto(url);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 30000 }); await page.waitForTimeout(4000);
const cdp = await page.context().newCDPSession(page);
await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
await page.waitForTimeout(Number(sec) * 1000);
const { profile } = await cdp.send('HeapProfiler.stopSampling');
const self = new Map(), path = new Map(); let total = 0;
const walk = (n, up) => {
  const f = n.callFrame, own = `${f.functionName || '(anonymous)'} ${f.url.split('/').slice(-2).join('/').replace(/\?.*/, '')}:${f.lineNumber + 1}`, here = [own, ...up].slice(0, 4);
  if (n.selfSize) { total += n.selfSize; self.set(own, (self.get(own) ?? 0) + n.selfSize); const p = here.join(' < '); path.set(p, (path.get(p) ?? 0) + n.selfSize); }
  n.children.forEach((c) => walk(c, here));
};
walk(profile.head, []); clearTimeout(stop); await browser.close();
const mb = (v) => (v / 1048576 / Number(sec)).toFixed(2).padStart(6), top = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).forEach(([n, v]) => console.log(mb(v), n));
console.log(`${mb(total)} MB/s in all`); top(self, 22); console.log('— by caller'); top(path, 14);
