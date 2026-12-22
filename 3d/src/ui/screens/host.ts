// The stack of open screens: focus, keyboard, gamepad, back button, open and close motion. The top screen gets all keys;
// while any screen is open the game gets none (keydown stops here, `ui.modal` is true).
import { onLang } from '../../core/i18n';
import { add, div, h, span, type Child } from '../dom';
import { icon } from '../icons';
import { focusables, focusOn, PadNav, step, type Device, type Dir } from '../nav';
import type { Ui } from '../ui';

export interface ScreenHandle<R> { readonly el: HTMLElement; readonly result: Promise<R>; close(r: R): void; /** Build again, for example after the save changed. */ refresh(): void }
export interface ScreenCtx<R> { ui: Ui; el: HTMLElement; close(r: R): void; refresh(): void }
export interface ScreenSpec<R> {
  /** CSS class and debug name. */ name: string;
  /** Called at the start, after refresh() and when the language changes. */ build(c: ScreenCtx<R>): Child[];
  /** Esc, B, the back slab. Left out = this screen cannot be closed that way. */ back?(c: ScreenCtx<R>): void;
  /** Q / E, LB / RB. */ tab?(d: 1 | -1, c: ScreenCtx<R>): void;
  /** Title screen: any key, button or tap. */ any?(c: ScreenCtx<R>): void;
  opened?(c: ScreenCtx<R>): void; closed?(): void;
}
interface Open { el: HTMLElement; spec: ScreenSpec<unknown>; ctx: ScreenCtx<unknown>; memory: HTMLElement | null }

const DIRS: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' };
const typing = (): boolean => document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text';

export class ScreenHost {
  readonly el = div('screens'); private stack: Open[] = []; private pad: PadNav; private mx = -1; private my = -1; /** True while a moving mouse is what moves the focus: looking is not choosing. */ hovering = false; device: Device = 'keyboard';
  constructor(private ui: Ui) {
    this.pad = new PadNav({ dir: (d) => this.dir(d), ok: () => this.ok(), back: () => this.back(), tab: (d) => this.tab(d), device: (d) => this.setDevice(d) });
    window.addEventListener('keydown', (e) => this.key(e), true);
    window.addEventListener('pointerdown', (e) => { this.setDevice(e.pointerType === 'touch' ? 'touch' : 'keyboard'); }, true);
    this.el.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' || (e.clientX === this.mx && e.clientY === this.my)) return; this.mx = e.clientX; this.my = e.clientY; const f = (e.target as Element).closest<HTMLElement>('[data-f]'); if (f && f !== document.activeElement && !typing() && this.top?.el.contains(f) && !(f as HTMLButtonElement).disabled) { this.hovering = true; f.focus({ preventScroll: true }); this.hovering = false; this.ui.sound('move'); } });
    window.addEventListener('gamepadconnected', () => this.setDevice('gamepad'));
    onLang(() => this.stack.forEach((s) => s.ctx.refresh()));
    if (matchMedia('(pointer: coarse)').matches) queueMicrotask(() => this.setDevice('touch')); // a phone knows it has no keys before the first tap
  }
  get top(): Open | undefined { return this.stack.at(-1); }
  get open(): boolean { return this.stack.length > 0; }
  setDevice(d: Device): void { if (d === this.device && this.ui.el.dataset.device === d) return; this.device = d; this.ui.el.dataset.device = d; this.ui.onDevice?.(d); }

  show<R>(spec: ScreenSpec<R>): ScreenHandle<R> {
    let done!: (r: R) => void, closed = false; const result = new Promise<R>((ok) => { done = ok; }), el = div(`scr s-${spec.name}`), under = this.top;
    if (under) { under.memory = document.activeElement as HTMLElement; under.el.classList.add('under'); }
    const build = (): void => { el.replaceChildren(); add(el, spec.build(ctx)); };
    const ctx: ScreenCtx<R> = {
      ui: this.ui, el,
      refresh: () => { if (closed) return; const k = (document.activeElement as HTMLElement | null)?.dataset?.k, scroll = el.querySelector('.scroll')?.scrollTop ?? 0; build(); const s = el.querySelector('.scroll'); if (s) s.scrollTop = scroll; if (this.top === me) this.focus(k); },
      close: (r) => {
        if (closed) return; closed = true; const i = this.stack.indexOf(me); this.stack.splice(i, 1); el.classList.remove('in'); el.inert = true; setTimeout(() => el.remove(), this.ui.calm ? 120 : 260); spec.closed?.();
        const t = this.top; if (t) { t.el.classList.remove('under'); if (t.memory?.isConnected) focusOn(t.memory); else this.focus(); } else { this.pad.stop(); (document.activeElement as HTMLElement | null)?.blur?.(); }
        this.ui.modalChanged_(); done(r);
      },
    };
    const me: Open = { el, spec: spec as ScreenSpec<unknown>, ctx: ctx as ScreenCtx<unknown>, memory: null };
    if (spec.any) el.addEventListener('click', () => spec.any!(ctx));
    build(); this.ui.hush_(); this.el.append(el); this.stack.push(me); this.pad.start(); if (document.pointerLockElement) document.exitPointerLock();
    void el.offsetWidth; el.classList.add('in'); this.focus(); this.ui.modalChanged_(); spec.opened?.(ctx);
    return { el, result, close: ctx.close, refresh: ctx.refresh };
  }
  /** Close everything without a result: the promises stay pending on purpose, nobody is waiting any more. */
  clear(): void { for (const s of this.stack.splice(0)) { s.spec.closed?.(); s.el.remove(); } this.pad.stop(); this.ui.modalChanged_(); }

  focus(k?: string): void { const t = this.top; if (!t) return; const l = focusables(t.el); focusOn((k ? l.find((e) => e.dataset.k === k) : undefined) ?? l.find((e) => e.hasAttribute('data-first')) ?? l[0]); }
  private dir(d: Dir): void { const t = this.top; if (!t) return; if (t.spec.any) { t.spec.any(t.ctx); return; } const a = document.activeElement; if (step(t.el, d) && a !== document.activeElement) this.ui.sound('move'); }
  private ok(): void { const t = this.top; if (!t) return; if (t.spec.any) { t.spec.any(t.ctx); return; } const a = document.activeElement as HTMLElement | null; if (!a || !t.el.contains(a)) { this.focus(); return; }
    if (typing()) { const go = a.dataset.enter; if (go) t.el.querySelector<HTMLElement>(`[data-k=${go}]`)?.click(); else this.dir('down'); return; } // a gamepad has no letters: the name stays as it is
    a.click(); }
  back(): void { const t = this.top; if (!t) return; if (t.spec.any) { t.spec.any(t.ctx); return; } if (t.spec.back) { this.ui.sound('back'); t.spec.back(t.ctx); } }
  private tab(d: 1 | -1): void { const t = this.top; t?.spec.tab?.(d, t.ctx); }
  private key(e: KeyboardEvent): void {
    if (!this.open) return; e.stopImmediatePropagation(); if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key)) return;
    this.setDevice('keyboard'); const t = this.top!;
    if (t.spec.any) { if (!e.repeat && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) { e.preventDefault(); t.spec.any(t.ctx); } return; }
    if (typing()) { const go = e.key === 'Enter' ? (document.activeElement as HTMLElement).dataset.enter : undefined; if (go) { e.preventDefault(); t.el.querySelector<HTMLElement>(`[data-k=${go}]`)?.click(); } else if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'Tab') { e.preventDefault(); this.dir('down'); } else if (e.key === 'ArrowUp') { e.preventDefault(); this.dir('up'); } else if (e.key === 'Escape') { e.preventDefault(); this.back(); } return; }
    const d = DIRS[e.code]; e.preventDefault();
    if (d) this.dir(d); else if (e.repeat) return; else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') this.ok(); else if (e.code === 'Escape' || e.code === 'Backspace' || (e.code === 'KeyP' && t.spec.name === 'pause')) this.back(); else if (e.code === 'KeyQ') this.tab(-1); else if (e.code === 'KeyE') this.tab(1);
    else if (e.code === 'Tab') { const l = focusables(t.el), i = l.indexOf(document.activeElement as HTMLElement); focusOn(l[(i + (e.shiftKey ? -1 : 1) + l.length) % l.length]); this.ui.sound('move'); }
  }
}

/** Panel head: back slab, title, one line under it, and something on the right. */
export function head(c: ScreenCtx<never> | ScreenCtx<any>, title: string, sub?: string | null, right?: Child, back = true): HTMLElement {
  return h('header', { class: 'head' }, back ? h('button', { class: 'slab mini back', onclick: () => c.ui.screens.back(), 'data-f': true, 'data-k': 'back', 'aria-label': 'back' }, icon('left')) : null, div('head-t', h('h1', null, title), sub ? h('p', null, sub) : null), right);
}
export const caps = (...keys: string[]): Child[] => keys.map((k) => span('keycap', k));
