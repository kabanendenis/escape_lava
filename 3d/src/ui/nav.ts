// Focus for keyboard and gamepad. Everything that can be focused carries `data-f`. Focus is real DOM focus, so
// there is always exactly one bright thing on the screen; a moving mouse simply moves the same focus.
export type Dir = 'left' | 'right' | 'up' | 'down';
export type Device = 'keyboard' | 'gamepad' | 'touch';

/** Controls that use left/right themselves (slider, stepper): return true when the key was used. */
const handlers = new WeakMap<Element, (d: Dir) => boolean>();
export const onDir = <T extends Element>(el: T, f: (d: Dir) => boolean): T => { handlers.set(el, f); return el; };

export const focusables = (root: Element): HTMLElement[] =>
  [...root.querySelectorAll<HTMLElement>('[data-f]')].filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null);

export function focusOn(el: HTMLElement | null | undefined): void {
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** Nearest focusable in a direction. Overlap on the other axis counts as straight ahead. */
export function step(root: Element, dir: Dir): boolean {
  const cur = document.activeElement as HTMLElement | null, list = focusables(root);
  if (!cur || !root.contains(cur) || !cur.hasAttribute('data-f')) { focusOn(list.find((e) => e.hasAttribute('data-first')) ?? list[0]); return list.length > 0; }
  if (handlers.get(cur)?.(dir)) return true;
  const a = cur.getBoundingClientRect(), vert = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1;
  let best: HTMLElement | null = null, bestD = Infinity, wrap: HTMLElement | null = null, wrapD = -Infinity;
  for (const e of list) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect();
    const along = vert ? (b.top + b.bottom - a.top - a.bottom) / 2 : (b.left + b.right - a.left - a.right) / 2;
    const side = vert ? Math.max(0, Math.max(b.left - a.right, a.left - b.right)) + Math.abs(b.left + b.right - a.left - a.right) * 0.08 : Math.max(0, Math.max(b.top - a.bottom, a.top - b.bottom)) + Math.abs(b.top + b.bottom - a.top - a.bottom) * 0.3;
    const overlap = vert ? Math.min(a.right, b.right) - Math.max(a.left, b.left) : Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (along * sign > 4) {
      if (!vert && overlap < -a.height * 0.6) continue; // sideways never jumps to another row far away
      const d = along * sign + side * 2.4; if (d < bestD) { bestD = d; best = e; }
    } else if (vert && overlap > 0 && -along * sign > wrapD) { wrapD = -along * sign; wrap = e; }
  }
  best ??= wrap; if (best) focusOn(best);
  return !!best;
}

export interface NavTarget { dir(d: Dir): void; ok(): void; back(): void; tab(d: 1 | -1): void; device(d: Device): void }

/** Reads gamepads while a screen is open. Buttons held when it starts must be let go first. */
export class PadNav {
  private raf = 0; private held = new Set<string>(); private next = 0; private last = '';
  constructor(private t: NavTarget) {}
  start(): void { if (this.raf) return; this.read(true); const loop = (now: number): void => { this.raf = requestAnimationFrame(loop); this.read(false, now); }; this.raf = requestAnimationFrame(loop); }
  stop(): void { cancelAnimationFrame(this.raf); this.raf = 0; this.held.clear(); }
  private read(seed: boolean, now = 0): void {
    const on = new Set<string>();
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p?.connected) continue;
      const b = (i: number): boolean => !!p.buttons[i]?.pressed, x = p.axes[0] ?? 0, y = p.axes[1] ?? 0;
      if (b(0)) on.add('ok'); if (b(1) || b(9)) on.add('back'); if (b(4)) on.add('prev'); if (b(5)) on.add('next');
      if (b(12) || y < -0.6) on.add('up'); if (b(13) || y > 0.6) on.add('down'); if (b(14) || x < -0.6) on.add('left'); if (b(15) || x > 0.6) on.add('right');
    }
    for (const k of on) {
      const fresh = !this.held.has(k), dir = k === 'up' || k === 'down' || k === 'left' || k === 'right';
      if (seed || !(fresh || (dir && k === this.last && now > this.next))) continue;
      this.t.device('gamepad');
      if (dir) { this.last = k; this.next = now + (fresh ? 380 : 110); this.t.dir(k); } else if (k === 'ok') this.t.ok(); else if (k === 'back') this.t.back(); else this.t.tab(k === 'next' ? 1 : -1);
    }
    this.held = on;
  }
}
