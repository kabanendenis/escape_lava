import { getPlayerName, setPlayerName } from '../game/utils';
import { RunnerLeaderboardEntry, RunnerMode } from './types';

const LEADERBOARD_KEY = 'escape_lava_runner25d_leaderboard_v1';
const MAX_ENTRIES_PER_MODE = 10;

interface StoredLeaderboard {
  endless: RunnerLeaderboardEntry[];
  race: RunnerLeaderboardEntry[];
}

function loadStore(): StoredLeaderboard {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) return { endless: [], race: [] };
    const parsed = JSON.parse(raw) as Partial<StoredLeaderboard>;
    return {
      endless: Array.isArray(parsed.endless) ? parsed.endless : [],
      race: Array.isArray(parsed.race) ? parsed.race : [],
    };
  } catch {
    return { endless: [], race: [] };
  }
}

function saveStore(store: StoredLeaderboard): void {
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(store));
  } catch {
    /* ignore storage errors */
  }
}

export function getRunnerPlayerName(): string {
  const saved = getPlayerName().trim();
  return saved || 'Эрик';
}

export function saveRunnerPlayerName(name: string): string {
  const cleaned = name.trim().slice(0, 14) || 'Эрик';
  setPlayerName(cleaned);
  return cleaned;
}

export function getRunnerLeaderboard(mode: RunnerMode): RunnerLeaderboardEntry[] {
  const store = loadStore();
  return store[mode];
}

export function recordRunnerScore(params: {
  mode: RunnerMode;
  distance: number;
  timeMs: number;
  coins: number;
  dragons: number;
  placement?: number;
  name?: string;
}): { entries: RunnerLeaderboardEntry[]; rank: number | null } {
  const store = loadStore();
  const entry: RunnerLeaderboardEntry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: (params.name ?? getRunnerPlayerName()).trim().slice(0, 14) || 'Эрик',
    mode: params.mode,
    distance: Math.floor(params.distance),
    timeMs: Math.max(0, Math.round(params.timeMs)),
    coins: Math.floor(params.coins),
    dragons: Math.floor(params.dragons),
    placement: params.placement,
    date: new Date().toISOString().slice(0, 10),
  };

  if (params.mode === 'endless') {
    if (entry.distance < 10) return { entries: store.endless, rank: null };
    const next = [...store.endless, entry]
      .sort((a, b) => b.distance - a.distance || b.dragons - a.dragons || b.coins - a.coins)
      .slice(0, MAX_ENTRIES_PER_MODE);
    store.endless = next;
    saveStore(store);
    const idx = next.findIndex((item) => item.id === entry.id);
    return { entries: next, rank: idx >= 0 ? idx + 1 : null };
  }

  // Race mode: only winning/finished runs ranked by placement then fastest time
  const next = [...store.race, entry]
    .sort((a, b) => {
      const pa = a.placement ?? 9;
      const pb = b.placement ?? 9;
      if (pa !== pb) return pa - pb;
      if (a.distance !== b.distance) return b.distance - a.distance;
      return a.timeMs - b.timeMs;
    })
    .slice(0, MAX_ENTRIES_PER_MODE);
  store.race = next;
  saveStore(store);
  const idx = next.findIndex((item) => item.id === entry.id);
  return { entries: next, rank: idx >= 0 ? idx + 1 : null };
}

export function formatRunnerTime(ms: number): string {
  const totalTenths = Math.floor(ms / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}
