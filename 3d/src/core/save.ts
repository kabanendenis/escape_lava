// The player's save. Owner: ui. One key in localStorage; if storage is blocked or full the game runs on from memory.
//
//   save.data                       read anything; change it only through the methods, or change it and call commit()
//   save.buy(id) / equip(id) / grant(id) / buyArmour()        prices and slots come from core/catalog
//   save.record(board, value, better)                         true when it is a new best
//   save.on(f)                                                called after every change; returns an unsubscribe
//
// Writes are gathered (0.3 s) and forced when the page is hidden. The first start imports the old 2D game's save and
// never touches the old keys.
import type { Lang, ModeId, ModeSetup, QualityTier } from './types';
import { armourPrice, ARMOUR_TIERS, itemById, STARTERS, type DecorSlot } from './catalog';

export const SAVE_KEY = 'escape_lava_3d_v1';
export const SAVE_VERSION = 1;

export interface Settings {
  lang: Lang;
  quality: 'auto' | QualityTier;
  /** 0..1 */
  music: number; sfx: number;
  /** 0.3..2, 1 = normal */
  sensitivity: number;
  invertY: boolean;
  /** 0 off · 0.5 soft · 1 full */
  shake: number;
  /** Less movement in menus and effects. Starts from the system's prefers-reduced-motion. */
  calm: boolean;
  touch: 'auto' | 'on' | 'off';
}
export interface Equipped {
  skin: string; weapon: string; board: string;
  hat: string | null; garland: string | null; trail: string | null; aura: string | null;
}
/** Best first, at most 5. */
export interface BoardRecord { better: 'low' | 'high'; top: { value: number; name: string; date: string }[] }

export interface SaveData {
  version: number;
  name: string;
  coins: number;
  /** Item ids of all kinds, starters included. */
  owned: string[];
  equipped: Equipped;
  /** Endless. See armourTier / armourPrice / armourShield. */
  armour: number;
  settings: Settings;
  records: Record<string, BoardRecord>;
  /** Best crystals, 0..3: stars[mode][level]. */
  stars: Partial<Record<ModeId, Record<string, number>>>;
  /** What the player chose last time in each mode's setup. */
  setups: Partial<Record<ModeId, ModeSetup>>;
  /** Small one-off facts: 'named', 'gift', 'imported', 'dragon'… */
  flags: Record<string, boolean | number | string>;
}

export type BuyResult = 'ok' | 'owned' | 'poor' | 'trophy' | 'unknown';
const MAX_COINS = 99_999_999, TOP = 5, NAME_MAX = 14;
export const DEFAULT_NAME = 'Эрик';

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);
const bag = (v: unknown): Bag => (isBag(v) ? v : {});
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const number = (v: unknown, d: number, a: number, b: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d);
const oneOf = <T>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim() : '');

const prefersCalm = (): boolean => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
export const defaultSettings = (): Settings => ({ lang: 'ru', quality: 'auto', music: 0.6, sfx: 0.8, sensitivity: 1, invertY: false, shake: 1, calm: prefersCalm(), touch: 'auto' });
export const defaultData = (): SaveData => ({
  version: SAVE_VERSION, name: DEFAULT_NAME, coins: 0, owned: [...STARTERS],
  equipped: { skin: 'hero_knight', weapon: 'none', board: 'board_basalt', hat: null, garland: null, trail: null, aura: null },
  armour: 0, settings: defaultSettings(), records: {}, stars: {}, setups: {}, flags: {},
});

/** Makes any parsed JSON a valid save: wrong types fall back, unknown items are dropped, equipped things are owned. */
export function sanitize(raw: unknown): SaveData {
  const d = defaultData(), r = bag(raw), s = bag(r.settings), e = bag(r.equipped);
  const owned = new Set(STARTERS); for (const id of strings(r.owned)) if (itemById(id)) owned.add(id);
  const wear = (id: unknown, kind: string, fallback: string): string => (typeof id === 'string' && owned.has(id) && itemById(id)?.kind === kind ? id : fallback);
  const slot = (k: DecorSlot): string | null => { const id = e[k], it = typeof id === 'string' ? itemById(id) : undefined; return it?.kind === 'decoration' && it.slot === k && owned.has(it.id) ? it.id : null; };
  const records: SaveData['records'] = {};
  for (const [k, v] of Object.entries(bag(r.records))) {
    const b = bag(v), better = oneOf(b.better, ['low', 'high'] as const, 'high');
    const top = (Array.isArray(b.top) ? b.top : []).map(bag).filter((t) => typeof t.value === 'number' && Number.isFinite(t.value))
      .map((t) => ({ value: t.value as number, name: cleanName(t.name) || DEFAULT_NAME, date: typeof t.date === 'string' ? t.date.slice(0, 10) : '' }));
    if (top.length) records[k] = { better, top: top.sort((x, y) => (better === 'low' ? x.value - y.value : y.value - x.value)).slice(0, TOP) };
  }
  const stars: Record<string, Record<string, number>> = {};
  for (const [m, v] of Object.entries(bag(r.stars))) for (const [l, n] of Object.entries(bag(v))) (stars[m] ??= {})[l] = Math.round(number(n, 0, 0, 3));
  const flags: SaveData['flags'] = {};
  for (const [k, v] of Object.entries(bag(r.flags))) if (['boolean', 'number', 'string'].includes(typeof v)) flags[k] = v as string;
  const setups: Record<string, ModeSetup> = {};
  for (const [k, v] of Object.entries(bag(r.setups))) if (isBag(v)) setups[k] = v as ModeSetup;
  return {
    version: SAVE_VERSION, name: cleanName(r.name) || d.name, coins: Math.floor(number(r.coins, 0, 0, MAX_COINS)), owned: [...owned],
    equipped: { skin: wear(e.skin, 'skin', d.equipped.skin), weapon: wear(e.weapon, 'weapon', 'none'), board: wear(e.board, 'board', d.equipped.board), hat: slot('hat'), garland: slot('garland'), trail: slot('trail'), aura: slot('aura') },
    armour: Math.floor(number(r.armour, 0, 0, 1e6)),
    settings: {
      lang: oneOf(s.lang, ['ru', 'en'] as const, d.settings.lang), quality: oneOf(s.quality, ['auto', 'low', 'medium', 'high', 'ultra'] as const, 'auto'),
      music: number(s.music, d.settings.music, 0, 1), sfx: number(s.sfx, d.settings.sfx, 0, 1), sensitivity: number(s.sensitivity, 1, 0.3, 2),
      invertY: s.invertY === true, shake: number(s.shake, 1, 0, 1), calm: typeof s.calm === 'boolean' ? s.calm : d.settings.calm, touch: oneOf(s.touch, ['auto', 'on', 'off'] as const, 'auto'),
    },
    records, stars, setups, flags,
  };
}

/** Reads the old 2D game. Returns null when there is nothing to import. `get` is localStorage.getItem in the game. */
export function importOldGame(get: (key: string) => string | null): SaveData | null {
  const json = (key: string): Bag | null => { try { const v: unknown = JSON.parse(get(key) ?? 'null'); return isBag(v) ? v : null; } catch { return null; } };
  const old = json('escape_lava_data'), profile = json('escape_lava_profile_v1'), lang = get('escape_lava_language');
  if (!old && !profile && !lang) return null;
  const o = old ?? {}, s = bag(profile?.settings), d = defaultData();
  const owned = [...strings(o.unlockedSkins), ...strings(o.unlockedDecorations), ...strings(o.unlockedWeapons)];
  const equipped: Bag = { skin: o.selectedSkin, weapon: o.selectedWeapon };
  for (const id of strings(o.equippedDecorations)) { const it = itemById(id); if (it?.kind === 'decoration') equipped[it.slot] = id; }
  // Armour was "a suit plus bought plates". The suit gives the level where its look begins, every plate one more level.
  const suits = strings(o.unlockedArmors), plates = Array.isArray(o.armorPlates) ? o.armorPlates : [];
  const suit = Math.max(0, ...ARMOUR_TIERS.filter((t) => suits.includes(t.id)).map((t) => t.from));
  const armour = suit + Math.max(plates.length - 1, plates.filter((p) => p === true).length, 0);
  return sanitize({
    ...d, name: cleanName(o.playerName) || DEFAULT_NAME, coins: o.coins, owned, equipped, armour,
    settings: {
      ...d.settings, lang: lang === 'en' ? 'en' : 'ru', calm: s.reduceMotion === true || d.settings.calm, touch: s.showTouchControls,
      music: o.musicMuted === true ? 0 : s.musicVolume, sfx: o.soundMuted === true ? 0 : s.sfxVolume,
    },
    flags: old ? { imported: true } : {},
  });
}

export class Save {
  data: SaveData;
  /** False when the browser does not let us store anything: the game works, but forgets. */
  readonly persistent: boolean;
  private listeners = new Set<() => void>();
  private timer = 0;
  private dirty = false;

  constructor() {
    let raw: string | null = null, ok = false;
    try { raw = localStorage.getItem(SAVE_KEY); localStorage.setItem(`${SAVE_KEY}_test`, '1'); localStorage.removeItem(`${SAVE_KEY}_test`); ok = true; } catch { /* blocked or full */ }
    this.persistent = ok;
    let parsed: unknown = null;
    if (raw) try { parsed = JSON.parse(raw); } catch { try { localStorage.setItem(`${SAVE_KEY}_broken`, raw); } catch { /* nothing to be done */ } }
    if (isBag(parsed)) this.data = sanitize(parsed);
    else {
      this.data = importOldGame((k) => { try { return localStorage.getItem(k); } catch { return null; } }) ?? defaultData();
      this.dirty = true; this.flush();
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.flush());
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.flush(); });
    }
  }

  /** Something changed: tell the listeners now, write soon. */
  commit(): void {
    this.dirty = true;
    if (!this.timer) this.timer = setTimeout(() => this.flush(), 300) as unknown as number;
    for (const f of [...this.listeners]) f();
  }
  flush(): void {
    clearTimeout(this.timer); this.timer = 0;
    if (!this.dirty) return;
    this.dirty = false;
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { /* blocked or full: memory only */ }
  }
  on(f: () => void): () => void { this.listeners.add(f); return () => { this.listeners.delete(f); }; }

  addCoins(n: number): void {
    if (!Number.isFinite(n)) return;
    this.data.coins = Math.min(MAX_COINS, Math.max(0, this.data.coins + Math.floor(n))); this.commit();
  }
  spend(n: number): boolean {
    const cost = Math.max(0, Math.ceil(n));
    if (!Number.isFinite(cost) || this.data.coins < cost) return false;
    this.data.coins -= cost; this.commit(); return true;
  }
  setName(name: string): void { this.data.name = cleanName(name) || DEFAULT_NAME; this.commit(); }
  set(patch: Partial<Settings>): void { this.data.settings = sanitize({ ...this.data, settings: { ...this.data.settings, ...patch } }).settings; this.commit(); }
  flag(key: string, value: boolean | number | string = true): void { this.data.flags[key] = value; this.commit(); }

  owns(id: string): boolean { return this.data.owned.includes(id); }
  /** A gift, a drop or a trophy. True when it is new. */
  grant(id: string): boolean {
    if (!itemById(id) || this.owns(id)) return false;
    this.data.owned.push(id); this.commit(); return true;
  }
  buy(id: string): BuyResult {
    const it = itemById(id);
    if (!it) return 'unknown';
    if (this.owns(id)) return 'owned';
    if (it.kind === 'weapon' && it.trophy) return 'trophy';
    if (this.data.coins < it.price) return 'poor';
    this.data.coins -= it.price; this.data.owned.push(id); this.commit(); return 'ok';
  }
  isEquipped(id: string): boolean {
    const it = itemById(id), e = this.data.equipped;
    return !!it && (it.kind === 'decoration' ? e[it.slot] : e[it.kind]) === id;
  }
  equip(id: string): boolean {
    const it = itemById(id);
    if (!it || !this.owns(id)) return false;
    this.data.equipped[it.kind === 'decoration' ? it.slot : it.kind] = id; this.commit(); return true;
  }
  unequip(slot: DecorSlot): void { this.data.equipped[slot] = null; this.commit(); }
  buyArmour(): BuyResult {
    if (!this.spend(armourPrice(this.data.armour))) return 'poor';
    this.data.armour++; this.commit(); return 'ok';
  }

  /** Keeps the best five. True when it beats the old best, and also for the very first result. */
  record(board: string, value: number, better: 'low' | 'high'): boolean {
    if (!Number.isFinite(value)) return false;
    const r = (this.data.records[board] ??= { better, top: [] }), best = r.top[0]?.value;
    r.better = better;
    r.top.push({ value, name: this.data.name, date: today() });
    r.top.sort((a, b) => (better === 'low' ? a.value - b.value : b.value - a.value)); r.top.length = Math.min(TOP, r.top.length);
    this.commit();
    return best === undefined || (better === 'low' ? value < best : value > best);
  }
  best(board: string): number | null { return this.data.records[board]?.top[0]?.value ?? null; }
  stars(mode: ModeId, level: number): number { return this.data.stars[mode]?.[level] ?? 0; }
  /** Keeps the best. True when it went up. */
  setStars(mode: ModeId, level: number, n: number): boolean {
    if (n <= this.stars(mode, level)) return false;
    (this.data.stars[mode] ??= {})[level] = Math.min(3, Math.round(n)); this.commit(); return true;
  }
}
function today(): string { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
