// Unified player profile (Escape Lava 4.0). Owner: "core-profile".
// Exported signatures are a shared contract used by screens — keep them.
//
// Persistence: one new key (`escape_lava_profile_v1`) holds xp, settings and
// last-played. Coins / skins / achievements / trophies stay in the legacy
// `escape_lava_data` store (see `src/game/utils/storage.ts`) and are read
// fresh on every call, so legacy scenes keep working unchanged. Records live
// under `escape_lava_records_v1` and are merged on read with every legacy
// score store (tower scores, daily times, endless floor, telemetry local
// leaderboard, runner 2.5D leaderboard + best distance), so no legacy record
// is ever lost and scores still written by old scenes stay visible.

import { ACHIEVEMENTS } from '../../game/config/SkinsConfig';
import { loadGameData, setPlayerName } from '../../game/utils/storage';
import { MODES } from '../../modes/registry';
import { getLang, setLang, type Lang } from '../i18n';

export interface RecordEntry {
  name: string;
  /** Primary value: ms for time, meters for distance, floor number, or placement (1 = best). */
  value: number;
  /** Optional secondary info, e.g. difficulty id, dragons defeated, coins. */
  meta?: Record<string, string | number>;
  date: string; // YYYY-MM-DD
}

export interface PlayerSettings {
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  uiVolume: number; // 0..1
  theme: 'obsidian' | 'bright';
  reduceMotion: boolean;
  showTouchControls: 'auto' | 'on' | 'off';
  lang: Lang;
}

export interface ProfileSummary {
  name: string;
  coins: number;
  level: number;
  /** XP progress inside the current level (0 .. xpToNext - 1). */
  xp: number;
  xpToNext: number;
  lastModeId: string | null;
  lastSetup: Record<string, string | number> | null;
  achievementsUnlocked: number;
  achievementsTotal: number;
}

export const DEFAULT_SETTINGS: PlayerSettings = {
  musicVolume: 0.6,
  sfxVolume: 0.8,
  uiVolume: 0.6,
  theme: 'obsidian',
  reduceMotion: false,
  showTouchControls: 'auto',
  lang: 'ru',
};

export const PROFILE_STORAGE_KEY = 'escape_lava_profile_v1';
export const RECORDS_STORAGE_KEY = 'escape_lava_records_v1';
const LEGACY_DATA_KEY = 'escape_lava_data';
const RUNNER_LEADERBOARD_KEY = 'escape_lava_runner25d_leaderboard_v1';
const RUNNER_BEST_KEY = 'escape_lava_runner_best';
const TELEMETRY_LOCAL_KEY = 'escape_lava_local_leaderboard_v1';
const MAX_STORED_RECORDS = 25;
const DIFFICULTY_IDS = ['VERY_EASY', 'EASY', 'NORMAL', 'HARD', 'HARDCORE', 'EXTREME'];

// ---- Small storage helpers (all guarded: storage may be blocked) ----

function readJson<T extends object>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore storage errors */
  }
}

function todayKey(date: Date = new Date()): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

// ---- Profile store (xp / settings / last played) ----

interface ProfileStore {
  version: 1;
  totalXp?: number;
  settings?: Partial<PlayerSettings>;
  lastModeId?: string | null;
  lastSetup?: Record<string, string | number> | null;
}

function loadProfileStore(): ProfileStore {
  const store = readJson<ProfileStore>(PROFILE_STORAGE_KEY);
  if (!store || store.version !== 1) return { version: 1 };
  return store;
}

function saveProfileStore(store: ProfileStore): void {
  writeJson(PROFILE_STORAGE_KEY, { ...store, version: 1 });
}

// ---- Level curve: level N needs 100*N xp to leave; xp is in-level progress ----

function deriveLevel(totalXp: number): { level: number; xp: number; xpToNext: number } {
  let remaining = Math.max(0, Math.floor(totalXp));
  let level = 1;
  while (remaining >= 100 * level) {
    remaining -= 100 * level;
    level += 1;
  }
  return { level, xp: remaining, xpToNext: 100 * level };
}

function totalXp(): number {
  const value = loadProfileStore().totalXp;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

// ---- Settings ----

function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, value));
}

function sanitizeSettings(base: PlayerSettings, patch: Partial<PlayerSettings>): PlayerSettings {
  const next: PlayerSettings = { ...base };
  if (patch.musicVolume !== undefined)
    next.musicVolume = clampVolume(patch.musicVolume, base.musicVolume);
  if (patch.sfxVolume !== undefined) next.sfxVolume = clampVolume(patch.sfxVolume, base.sfxVolume);
  if (patch.uiVolume !== undefined) next.uiVolume = clampVolume(patch.uiVolume, base.uiVolume);
  if (patch.theme === 'obsidian' || patch.theme === 'bright') next.theme = patch.theme;
  if (typeof patch.reduceMotion === 'boolean') next.reduceMotion = patch.reduceMotion;
  if (
    patch.showTouchControls === 'auto' ||
    patch.showTouchControls === 'on' ||
    patch.showTouchControls === 'off'
  ) {
    next.showTouchControls = patch.showTouchControls;
  }
  if (patch.lang === 'ru' || patch.lang === 'en') next.lang = patch.lang;
  return next;
}

function systemPrefersReducedMotion(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

/** Settings before the hub ever saved any: derived from legacy mute flags + OS preference. */
function derivedDefaultSettings(): PlayerSettings {
  const legacy = loadGameData();
  return {
    ...DEFAULT_SETTINGS,
    musicVolume: legacy.musicMuted ? 0 : DEFAULT_SETTINGS.musicVolume,
    sfxVolume: legacy.soundMuted ? 0 : DEFAULT_SETTINGS.sfxVolume,
    reduceMotion: systemPrefersReducedMotion(),
    lang: getLang(),
  };
}

function applyLang(lang: Lang): void {
  try {
    setLang(lang);
  } catch {
    // setLang also touches `document` (absent outside the browser); the
    // language was already persisted before that point, so just re-write it.
    writeJsonRaw('escape_lava_language', lang);
  }
}

function writeJsonRaw(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* ignore */
  }
}

function applyTheme(theme: PlayerSettings['theme']): void {
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.theme = theme;
    }
  } catch {
    /* ignore */
  }
}

/** Patch legacy mute flags only (raw JSON, every other legacy field preserved verbatim). */
function syncLegacyMuted(settings: PlayerSettings): void {
  try {
    const raw = localStorage.getItem(LEGACY_DATA_KEY);
    if (!raw) return;
    const data = JSON.parse(raw) as Record<string, unknown>;
    data.musicMuted = settings.musicVolume === 0;
    data.soundMuted = settings.sfxVolume === 0;
    localStorage.setItem(LEGACY_DATA_KEY, JSON.stringify(data));
  } catch {
    /* legacy store is optional */
  }
}

export function getSettings(): PlayerSettings {
  const stored = loadProfileStore().settings;
  const base = stored ? sanitizeSettings(derivedDefaultSettings(), stored) : derivedDefaultSettings();
  // Language has a single source of truth: `src/core/i18n`.
  return { ...base, lang: getLang() };
}

export function updateSettings(patch: Partial<PlayerSettings>): PlayerSettings {
  const next = sanitizeSettings(getSettings(), patch);
  const store = loadProfileStore();
  store.settings = { ...next, lang: next.lang };
  saveProfileStore(store);
  if (patch.lang === 'ru' || patch.lang === 'en') applyLang(patch.lang);
  applyTheme(next.theme);
  syncLegacyMuted(next);
  return { ...next, lang: getLang() };
}

// ---- Summary / name / last played / xp ----

export function getProfileSummary(): ProfileSummary {
  const legacy = loadGameData();
  const store = loadProfileStore();
  const { level, xp, xpToNext } = deriveLevel(totalXp());
  const unlocked = legacy.achievements.length;
  return {
    name: legacy.playerName ?? '',
    coins: legacy.coins,
    level,
    xp,
    xpToNext,
    lastModeId: store.lastModeId ?? null,
    lastSetup: store.lastSetup ? { ...store.lastSetup } : null,
    achievementsUnlocked: unlocked,
    achievementsTotal: Math.max(ACHIEVEMENTS.length, unlocked),
  };
}

export function setPlayerDisplayName(name: string): void {
  // Same legacy field the runner leaderboard and old scenes read.
  setPlayerName(name.trim().slice(0, 24));
}

export function setLastPlayed(
  modeId: string,
  setup: Record<string, string | number> | null
): void {
  const store = loadProfileStore();
  store.lastModeId = modeId || null;
  store.lastSetup = setup ? { ...setup } : null;
  saveProfileStore(store);
}

export function addXp(amount: number): { levelUp: boolean; level: number } {
  const before = deriveLevel(totalXp());
  const gained = Math.floor(amount);
  if (!Number.isFinite(gained) || gained <= 0) {
    return { levelUp: false, level: before.level };
  }
  const store = loadProfileStore();
  store.totalXp = totalXp() + gained;
  saveProfileStore(store);
  const after = deriveLevel(store.totalXp);
  return { levelUp: after.level > before.level, level: after.level };
}

// ---- Records (new store merged on read with every legacy score store) ----

interface RecordsStore {
  version: 1;
  records: Record<string, RecordEntry[]>;
}

function loadRecordsStore(): RecordsStore {
  const store = readJson<RecordsStore>(RECORDS_STORAGE_KEY);
  if (!store || store.version !== 1 || !store.records || typeof store.records !== 'object') {
    return { version: 1, records: {} };
  }
  return store;
}

/** `tower`, `tower:HARD`, `daily:2026-12-16` -> base mode recordsKey + optional suffix. */
function splitRecordsKey(recordsKey: string): { base: string; suffix: string | null } {
  const parts = recordsKey.split(/[:.]/);
  return { base: parts[0] ?? recordsKey, suffix: parts.length > 1 ? parts.slice(1).join(':') : null };
}

/** Lower is better for time/placement formats, higher for distance/floor. */
function isAscending(recordsKey: string): boolean {
  const { base } = splitRecordsKey(recordsKey);
  const mode = MODES.find((m) => m.recordsKey === base || m.id === base);
  return mode?.recordFormat === 'time' || mode?.recordFormat === 'placement';
}

function sortRecords(recordsKey: string, entries: RecordEntry[]): RecordEntry[] {
  const dir = isAscending(recordsKey) ? 1 : -1;
  return [...entries].sort((a, b) => {
    if (a.value !== b.value) return dir * (a.value - b.value);
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.name.localeCompare(b.name);
  });
}

function recordSignature(entry: RecordEntry): string {
  const meta = entry.meta
    ? Object.keys(entry.meta)
        .sort()
        .map((k) => `${k}=${entry.meta?.[k]}`)
        .join(',')
    : '';
  return `${entry.name}|${entry.value}|${entry.date}|${meta}`;
}

function cloneRecord(entry: RecordEntry): RecordEntry {
  return entry.meta
    ? { name: entry.name, value: entry.value, meta: { ...entry.meta }, date: entry.date }
    : { name: entry.name, value: entry.value, date: entry.date };
}

function sanitizeRecord(entry: unknown): RecordEntry | null {
  if (!entry || typeof entry !== 'object') return null;
  const e = entry as RecordEntry;
  if (typeof e.name !== 'string' || typeof e.value !== 'number' || !Number.isFinite(e.value)) {
    return null;
  }
  const meta: Record<string, string | number> = {};
  if (e.meta && typeof e.meta === 'object') {
    for (const [k, v] of Object.entries(e.meta)) {
      if (typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))) meta[k] = v;
    }
  }
  return {
    name: e.name,
    value: e.value,
    meta: Object.keys(meta).length ? meta : undefined,
    date: typeof e.date === 'string' && e.date ? e.date.slice(0, 10) : todayKey(),
  };
}

// ---- Legacy sources (read-only; old scenes keep writing these keys) ----

interface LegacyRunnerEntry {
  name: string;
  distance: number;
  timeMs: number;
  coins: number;
  dragons: number;
  placement?: number;
  date: string;
}

function legacyRunnerEntries(mode: 'endless' | 'race'): LegacyRunnerEntry[] {
  const raw = readJson<Record<string, LegacyRunnerEntry[]>>(RUNNER_LEADERBOARD_KEY);
  const list = raw?.[mode];
  return Array.isArray(list) ? list.filter((e) => e && Number.isFinite(e.distance)) : [];
}

function legacyTelemetryEntries(
  difficulty: string | null
): Array<{ name: string; timeMs: number; createdAt?: string }> {
  const raw = readJson<Record<string, Array<{ name: string; timeMs: number; createdAt?: string }>>>(
    TELEMETRY_LOCAL_KEY
  );
  if (!raw) return [];
  if (difficulty) return Array.isArray(raw[difficulty]) ? raw[difficulty] : [];
  return Object.values(raw).flatMap((list) => (Array.isArray(list) ? list : []));
}

function legacyEntriesFor(recordsKey: string): RecordEntry[] {
  const { base, suffix } = splitRecordsKey(recordsKey);
  const legacy = loadGameData();
  const name = legacy.playerName?.trim() || 'Эрик';
  switch (base) {
    case 'tower': {
      const difficultyFilter = suffix && DIFFICULTY_IDS.includes(suffix) ? suffix : null;
      const entries: RecordEntry[] = [];
      for (const [difficulty, score] of Object.entries(legacy.scores)) {
        if (difficultyFilter && difficulty !== difficultyFilter) continue;
        if (!score || !Number.isFinite(score.time)) continue;
        entries.push({
          name,
          value: score.time,
          meta: { difficulty },
          date: (score.date || '').slice(0, 10) || todayKey(),
        });
      }
      for (const t of legacyTelemetryEntries(difficultyFilter)) {
        if (!Number.isFinite(t.timeMs)) continue;
        entries.push({
          name: t.name?.trim() || name,
          value: t.timeMs,
          meta: difficultyFilter ? { difficulty: difficultyFilter } : undefined,
          date: (t.createdAt || '').slice(0, 10) || todayKey(),
        });
      }
      return entries;
    }
    case 'daily': {
      const dateFilter = suffix && /^\d{4}-\d{2}-\d{2}$/.test(suffix) ? suffix : null;
      return Object.entries(legacy.dailyBestTimes)
        .filter(([dateKey, time]) => (!dateFilter || dateKey === dateFilter) && Number.isFinite(time))
        .map(([dateKey, time]) => ({
          name,
          value: time,
          meta: { dateKey },
          date: /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : todayKey(),
        }));
    }
    case 'endless-tower': {
      return legacy.endlessBestFloor > 0
        ? [{ name, value: legacy.endlessBestFloor, date: todayKey() }]
        : [];
    }
    case 'run25d': {
      const entries: RecordEntry[] = legacyRunnerEntries('endless').map((e) => ({
        name: e.name?.trim() || name,
        value: Math.floor(e.distance),
        meta: { timeMs: e.timeMs, coins: e.coins, dragons: e.dragons },
        date: (e.date || '').slice(0, 10) || todayKey(),
      }));
      let best = 0;
      try {
        best = Math.max(0, Math.floor(Number(localStorage.getItem(RUNNER_BEST_KEY)) || 0));
      } catch {
        best = 0;
      }
      if (best > 0 && !entries.some((e) => e.value === best)) {
        entries.push({ name, value: best, date: todayKey() });
      }
      return entries;
    }
    case 'race25d': {
      return legacyRunnerEntries('race').map((e) => ({
        name: e.name?.trim() || name,
        value: e.placement ?? 9,
        meta: { distance: Math.floor(e.distance), timeMs: e.timeMs, coins: e.coins, dragons: e.dragons },
        date: (e.date || '').slice(0, 10) || todayKey(),
      }));
    }
    default:
      return [];
  }
}

function mergedRecords(recordsKey: string): RecordEntry[] {
  const stored = (loadRecordsStore().records[recordsKey] ?? [])
    .map(sanitizeRecord)
    .filter((e): e is RecordEntry => e !== null);
  const seen = new Set<string>();
  const merged: RecordEntry[] = [];
  for (const entry of [...stored, ...legacyEntriesFor(recordsKey)]) {
    const sig = recordSignature(entry);
    if (seen.has(sig)) continue;
    seen.add(sig);
    merged.push(cloneRecord(entry));
  }
  return sortRecords(recordsKey, merged);
}

/** Top-N records for a records key from the mode registry (sorted best first). */
export function getRecords(recordsKey: string, limit = 10): RecordEntry[] {
  const n = Math.max(0, Math.floor(limit));
  if (n === 0) return [];
  return mergedRecords(recordsKey).slice(0, n);
}

export function getPersonalBest(recordsKey: string): RecordEntry | null {
  return getRecords(recordsKey, 1)[0] ?? null;
}

export function submitRecord(
  recordsKey: string,
  entry: Omit<RecordEntry, 'date'>
): { rank: number | null } {
  if (!Number.isFinite(entry.value)) return { rank: null };
  const name =
    entry.name?.trim().slice(0, 24) || loadGameData().playerName?.trim() || 'Эрик';
  const submitted: RecordEntry = {
    name,
    value: entry.value,
    meta: entry.meta ? { ...entry.meta } : undefined,
    date: todayKey(),
  };
  const store = loadRecordsStore();
  const stored = (store.records[recordsKey] ?? [])
    .map(sanitizeRecord)
    .filter((e): e is RecordEntry => e !== null);
  stored.push(submitted);
  store.records[recordsKey] = sortRecords(recordsKey, stored).slice(0, MAX_STORED_RECORDS);
  writeJson(RECORDS_STORAGE_KEY, store);

  const merged = mergedRecords(recordsKey);
  const idx = merged.findIndex((e) => recordSignature(e) === recordSignature(submitted));
  return { rank: idx >= 0 && idx < MAX_STORED_RECORDS ? idx + 1 : null };
}
