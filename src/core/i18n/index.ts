import { ru } from '../../locales/ru';
import { en } from '../../locales/en';

// i18n contract. Owner "i18n" may improve internals; exports and signatures must stay.

export type Lang = 'ru' | 'en';
type Dict = Record<string, string>;

const dictionaries: Record<Lang, Dict> = { ru, en };
const STORAGE_KEY = 'escape_lava_language';
const listeners = new Set<(lang: Lang) => void>();

let lang: Lang = (() => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ru';
  } catch {
    return 'ru';
  }
})();

/** Translate a key. `{name}` placeholders are replaced from `vars`. Falls back to ru, then to the key. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const raw = dictionaries[lang][key] ?? dictionaries.ru[key] ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}

export function getLang(): Lang {
  return lang;
}

export function setLang(next: Lang): void {
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* ignore */
  }
  try {
    document.documentElement.lang = next;
  } catch {
    /* Non-DOM environment (tests): language state still switches. */
  }
  listeners.forEach((fn) => fn(next));
}

export function onLangChange(fn: (lang: Lang) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Locale-aware number formatting: 1024 → "1 024" (ru) / "1,024" (en). */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat(lang === 'ru' ? 'ru-RU' : 'en-US').format(value);
}
