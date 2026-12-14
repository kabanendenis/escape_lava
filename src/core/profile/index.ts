// Unified player profile contract (Escape Lava 4.0). Owner: "core-profile" agent implements internals.
// Exports and signatures below are a shared contract used by screens — keep them.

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
}

export interface ProfileSummary {
  name: string;
  coins: number;
  level: number;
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
};

// ---- Temporary stubs (replaced by core-profile agent; keep signatures) ----

export function getProfileSummary(): ProfileSummary {
  return {
    name: '',
    coins: 0,
    level: 1,
    xp: 0,
    xpToNext: 100,
    lastModeId: null,
    lastSetup: null,
    achievementsUnlocked: 0,
    achievementsTotal: 0,
  };
}

export function setPlayerDisplayName(name: string): void {
  void name;
}

export function getSettings(): PlayerSettings {
  return { ...DEFAULT_SETTINGS };
}

export function updateSettings(patch: Partial<PlayerSettings>): PlayerSettings {
  return { ...DEFAULT_SETTINGS, ...patch };
}

export function setLastPlayed(modeId: string, setup: Record<string, string | number> | null): void {
  void modeId;
  void setup;
}

/** Top-N records for a records key from the mode registry (sorted best first). */
export function getRecords(recordsKey: string, limit = 10): RecordEntry[] {
  void recordsKey;
  void limit;
  return [];
}

export function getPersonalBest(recordsKey: string): RecordEntry | null {
  void recordsKey;
  return null;
}

export function submitRecord(recordsKey: string, entry: Omit<RecordEntry, 'date'>): { rank: number | null } {
  void recordsKey;
  void entry;
  return { rank: null };
}

export function addXp(amount: number): { levelUp: boolean; level: number } {
  void amount;
  return { levelUp: false, level: 1 };
}
