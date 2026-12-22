// RU/EN strings. Every module keeps its own dictionary next to its code:
//   const s = defineStrings({ ru: { hello: 'Привет, {name}!' }, en: { hello: 'Hi, {name}!' } });
//   s('hello', { name })            // typed keys, and both languages must have the same ones or tsc fails
import type { Lang } from './types';

let lang: Lang = 'ru';
const listeners = new Set<(l: Lang) => void>();

export const getLang = (): Lang => lang;
export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  listeners.forEach((f) => f(next));
}
/** Returns an unsubscribe function. */
export function onLang(f: (l: Lang) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export type Vars = Record<string, string | number>;
export type Strings<K extends string> = (key: K, vars?: Vars) => string;

export function defineStrings<K extends string>(dict: { ru: Record<K, string>; en: Record<NoInfer<K>, string> }): Strings<K> {
  return (key, vars) => {
    const raw = dict[lang][key] ?? dict.ru[key] ?? key;
    return vars ? raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : raw;
  };
}

/** Russian plural: plural(5, 'монета', 'монеты', 'монет'). English callers pass one, many, many. */
export function plural(n: number, one: string, few: string, many: string): string {
  if (lang === 'en') return Math.abs(n) === 1 ? one : many;
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}
export const num = (n: number): string => Math.round(n).toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US');
export function clock(ms: number): string {
  const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, '0')}`;
}
