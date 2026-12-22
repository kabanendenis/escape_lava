// Tiny DOM helpers. No framework: screens are built once and changed by hand.
export type Child = Node | string | number | null | undefined | false | Child[];
type Props = { class?: string; style?: string; [k: string]: unknown };

export function add(el: Element, kids: Child[]): void {
  for (const k of kids) if (Array.isArray(k)) add(el, k); else if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : String(k));
}
/** h('button', { class: 'x', onclick: f, 'data-k': 'ok' }, 'text', child) */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v as string;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids); return el;
}
export const div = (cls: string, ...kids: Child[]): HTMLDivElement => h('div', { class: cls }, ...kids);
export const span = (cls: string, ...kids: Child[]): HTMLSpanElement => h('span', { class: cls }, ...kids);

/** Restarts a one-shot CSS animation class without forcing layout: two copies of the class take turns. */
export function replay(el: HTMLElement, cls: string): void {
  const a = el.classList.contains(`${cls}-a`); el.classList.toggle(`${cls}-a`, !a); el.classList.toggle(`${cls}-b`, a);
}
export const wait = (ms: number): Promise<void> => new Promise((ok) => setTimeout(ok, ms));
