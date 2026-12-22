// Controls shared by the screens.
import { add, div, h, span, type Child } from '../dom';
import { icon, type IconName } from '../icons';
import { onDir } from '../nav';
import { t } from '../strings';
import type { Ui, UiSound } from '../ui';

export interface BtnOptions { icon?: IconName; k?: string; primary?: boolean; first?: boolean; cls?: string; sub?: string; right?: Child; disabled?: boolean; sound?: UiSound }
/** Stone slab. One primary (molten) slab per screen. */
export function btn(ui: Ui, label: string, onclick: () => void, o: BtnOptions = {}): HTMLButtonElement {
  return h('button', { class: `slab ${o.primary ? 'primary' : ''} ${o.cls ?? ''}`, 'data-f': true, 'data-k': o.k ?? label, 'data-first': o.first, disabled: o.disabled, onclick: () => { ui.sound(o.sound ?? 'ok'); onclick(); } },
    o.icon ? icon(o.icon) : null, span('slab-t', label, o.sub ? h('small', null, o.sub) : null), o.right);
}

export interface Option<T> { v: T; label: string; icon?: IconName }
/** One focusable row; left and right change the value, a click picks a segment directly. */
export function picker<T>(ui: Ui, label: string, options: Option<T>[], value: T, change: (v: T) => void, o: { k?: string; big?: boolean; note?: (v: T) => string } = {}): HTMLElement {
  let i = Math.max(0, options.findIndex((x) => x.v === value)); const note = o.note ? span('row-note') : null;
  const segs = options.map((x, n) => h('span', { class: 'seg', onclick: (e: Event) => { e.stopPropagation(); go(n); } }, x.icon ? icon(x.icon) : null, x.label ? span('', x.label) : null));
  const draw = (): void => { segs.forEach((s, n) => s.classList.toggle('on', n === i)); if (note) note.textContent = o.note!(options[i].v); };
  const go = (n: number): void => { if (n === i || n < 0 || n >= options.length) return; i = n; draw(); ui.sound('tab'); change(options[i].v); };
  draw();
  return onDir(h('div', { class: `row pick${o.big ? ' big' : ''}`, tabindex: 0, 'data-f': true, 'data-k': o.k ?? label, role: 'radiogroup', 'aria-label': label, onclick: () => go((i + 1) % options.length) }, div('row-l', span('row-n', label), note), div('segs', ...segs)),
    (d) => { if (d === 'left') go(i - 1); else if (d === 'right') go(i + 1); else return false; return true; });
}
/** Long lists of options in little room: ‹ value ›. */
export function stepper<T>(ui: Ui, label: string, options: Option<T>[], value: T, change: (v: T) => void, k?: string): HTMLElement {
  let i = Math.max(0, options.findIndex((x) => x.v === value)); const out = span('step-v', options[i].label);
  const go = (d: number): void => { i = (i + d + options.length) % options.length; out.textContent = options[i].label; ui.sound('tab'); change(options[i].v); };
  const arrow = (d: 1 | -1): HTMLElement => h('span', { class: 'step-a', onclick: (e: Event) => { e.stopPropagation(); go(d); } }, icon(d < 0 ? 'left' : 'right'));
  return onDir(h('div', { class: 'row step', tabindex: 0, 'data-f': true, 'data-k': k ?? label, role: 'spinbutton', 'aria-label': label, onclick: () => go(1) }, span('row-n', label), div('step-b', arrow(-1), out, arrow(1))), (d) => { if (d === 'left') go(-1); else if (d === 'right') go(1); else return false; return true; });
}
export function slider(ui: Ui, label: string, value: number, change: (v: number) => void, o: { min?: number; max?: number; step?: number; k?: string; icon?: IconName; show?: (v: number) => string } = {}): HTMLElement {
  const a = o.min ?? 0, b = o.max ?? 1, st = o.step ?? 0.1, show = o.show ?? ((v: number) => String(Math.round(v * 100))); let v = value;
  const fill = h('i'), out = span('slide-v'), track = div('slide-t', fill);
  const draw = (): void => { track.style.setProperty('--v', String((v - a) / (b - a))); out.textContent = show(v); };
  const go = (n: number, quiet = false): void => { n = Math.round(Math.min(b, Math.max(a, n)) / st) * st; if (Math.abs(n - v) < 1e-6) return; v = Math.min(b, Math.max(a, n)); draw(); if (!quiet) ui.sound('tab'); change(v); };
  const drag = (e: PointerEvent): void => { const r = track.getBoundingClientRect(); go(a + ((e.clientX - r.left) / r.width) * (b - a)); };
  draw();
  return onDir(h('div', { class: 'row slide', tabindex: 0, 'data-f': true, 'data-k': o.k ?? label, role: 'slider', 'aria-label': label, onpointerdown: (e: PointerEvent) => { if (!(e.target as Element).closest('.slide-b')) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); drag(e); }, onpointermove: (e: PointerEvent) => { if (e.buttons && (e.currentTarget as Element).hasPointerCapture(e.pointerId)) drag(e); } },
    div('row-l', o.icon ? icon(o.icon) : null, span('row-n', label)), div('slide-b', track, out)), (d) => { if (d === 'left') go(v - st); else if (d === 'right') go(v + st); else return false; return true; });
}
export function toggle(ui: Ui, label: string, value: boolean, change: (v: boolean) => void, k?: string): HTMLElement {
  let v = value; const out = span('tog-v'), draw = (): void => { row.classList.toggle('on', v); out.textContent = t(v ? 'on' : 'off'); }, go = (n: boolean): void => { if (n === v) return; v = n; draw(); ui.sound('tab'); change(v); };
  const row = h('div', { class: 'row tog', tabindex: 0, 'data-f': true, 'data-k': k ?? label, role: 'switch', 'aria-label': label, onclick: () => go(!v) }, span('row-n', label), div('tog-b', out, div('tog-s', h('i')))); draw();
  return onDir(row, (d) => { if (d === 'left') go(false); else if (d === 'right') go(true); else return false; return true; });
}

/** Tabs along the top. Q/E and LB/RB move between them: pass the same list to `spec.tab`. */
export function tabs<T extends string>(ui: Ui, list: { id: T; label: string; icon: IconName }[], now: T, pick: (id: T) => void): HTMLElement {
  return h('nav', { class: 'tabs' }, span('keycap k-prev'), ...list.map((x) => h('button', { class: `tab${x.id === now ? ' on' : ''}`, 'data-f': true, 'data-k': `tab-${x.id}`, onclick: () => { if (x.id !== now) { ui.sound('tab'); pick(x.id); } } }, icon(x.icon), span('', x.label))), span('keycap k-next'));
}
export function nextTab<T extends string>(list: { id: T }[], now: T, d: 1 | -1): T { const i = list.findIndex((x) => x.id === now); return list[(i + d + list.length) % list.length].id; }

/** Key hints along the bottom; the CSS shows the row that fits the device in hand. */
export function hints(...what: ('ok' | 'back' | 'change' | 'tabs')[]): HTMLElement {
  const KEYS = { ok: ['Enter', 'A'], back: ['Esc', 'B'], change: ['← →', '← →'], tabs: ['Q  E', 'LB  RB'] } as const, NAME = { ok: 'select', back: 'back', change: 'change', tabs: 'tabs' } as const;
  return h('footer', { class: 'hints' }, ...what.map((w) => span('hint', h('kbd', { class: 'keycap for-key' }, KEYS[w][0]), h('kbd', { class: `keycap for-pad pad-${w}` }, KEYS[w][1]), t(NAME[w]))));
}
export const crystals = (n: number, cls = ''): HTMLElement => div(`crystals ${cls}`, ...[0, 1, 2].map((i) => span(i < n ? 'cr on' : 'cr', icon('crystal'))));
export const panel = (cls: string, ...kids: Child[]): HTMLElement => { const e = div(`panel ${cls}`); add(e, kids); return e; };
