import { App } from './core/app';
import { createShell } from './core/shell';
import type { ModeId, ModeSetup } from './core/types';

declare global {
  interface Window { __ready?: boolean; __failed?: string; __game?: Record<string, unknown> }
}
/** ?mode=tower&level=3&difficulty=5&players=2&seed=1 starts a mode at once: for checks, and for a link straight to a level. */
function fromUrl(): { mode: ModeId; setup: ModeSetup } | null {
  const q = new URLSearchParams(location.search), mode = q.get('mode') as ModeId | null;
  if (!mode) return null;
  const setup: ModeSetup = {};
  for (const [k, v] of q) if (k !== 'mode') setup[k] = v === 'true' ? true : v === 'false' ? false : v !== '' && Number.isFinite(Number(v)) ? Number(v) : v;
  return { mode, setup };
}
window.__ready = false;
const app = new App(document.querySelector<HTMLCanvasElement>('#game')!);
app.shell = createShell(app);
window.__game = {
  app,
  state: () => ({ mode: app.mode?.id, setup: app.setup, time: +app.engine.time.toFixed(2), paused: app.engine.paused, ...app.mode?.debugState?.() }),
  ff: (s: number) => app.engine.fastForward(s),
  perf: () => app.engine.perf(), perfReset: () => app.engine.perfReset(),
};
const direct = fromUrl();
await app.boot();
if (direct) await app.start(direct.mode, direct.setup); else await app.shell.begin();
