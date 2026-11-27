import { DifficultyLevel } from '../game/types';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export type LeaderboardEntry = {
  name: string;
  timeMs: number;
  createdAt?: string;
};

type SupabaseScoreRow = {
  name: string;
  time_ms: number;
  created_at: string;
};

function getRestEndpoint(path: string): string | null {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  return `${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/${path}`;
}

async function supabaseFetch(url: string, options: RequestInit): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set('apikey', SUPABASE_ANON_KEY || '');
  if (SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.startsWith('sb_')) {
    headers.set('Authorization', `Bearer ${SUPABASE_ANON_KEY}`);
  }
  headers.set('Content-Type', 'application/json');
  return fetch(url, { ...options, headers, signal: AbortSignal.timeout(3500) });
}

export type LeaderboardResult = { entries: LeaderboardEntry[]; source: 'remote' | 'local' };
export type SubmitScoreResult = { remoteSaved: boolean; localSaved: boolean };

const LOCAL_KEY = 'escape_lava_local_leaderboard_v1';

function readLocalAll(): Partial<Record<DifficultyLevel, LeaderboardEntry[]>> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}') as Partial<
      Record<DifficultyLevel, LeaderboardEntry[]>
    >;
  } catch {
    return {};
  }
}

function readLocalLeaderboard(difficulty: DifficultyLevel): LeaderboardEntry[] {
  return [...(readLocalAll()[difficulty] ?? [])].sort((a, b) => a.timeMs - b.timeMs).slice(0, 10);
}

function saveLocalScore(name: string, timeMs: number, difficulty: DifficultyLevel): boolean {
  try {
    const all = readLocalAll();
    const entries = [
      ...(all[difficulty] ?? []),
      { name, timeMs: Math.max(1, Math.round(timeMs)), createdAt: new Date().toISOString() },
    ];
    all[difficulty] = entries.sort((a, b) => a.timeMs - b.timeMs).slice(0, 10);
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export async function submitScoreWithSource(
  name: string,
  timeMs: number,
  difficulty: DifficultyLevel
): Promise<SubmitScoreResult> {
  const localSaved = saveLocalScore(name, timeMs, difficulty);
  const endpoint = getRestEndpoint('scores');
  if (!endpoint) return { remoteSaved: false, localSaved };

  try {
    const response = await supabaseFetch(endpoint, {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ name, time_ms: Math.max(1, Math.round(timeMs)), difficulty }),
    });
    return { remoteSaved: response.ok, localSaved };
  } catch {
    return { remoteSaved: false, localSaved };
  }
}

export async function submitScore(
  name: string,
  timeMs: number,
  difficulty: DifficultyLevel
): Promise<boolean> {
  const result = await submitScoreWithSource(name, timeMs, difficulty);
  return result.remoteSaved || result.localSaved;
}

export async function fetchLeaderboardWithSource(
  difficulty: DifficultyLevel,
  limit = 10
): Promise<LeaderboardResult> {
  const endpoint = getRestEndpoint(
    `scores?select=name,time_ms,created_at&difficulty=eq.${encodeURIComponent(
      difficulty
    )}&order=time_ms.asc&limit=${limit}`
  );

  if (endpoint) {
    try {
      const response = await supabaseFetch(endpoint, { method: 'GET' });
      if (response.ok) {
        const rows = (await response.json()) as SupabaseScoreRow[];
        return {
          entries: rows.map((row) => ({
            name: row.name || 'Unknown',
            timeMs: row.time_ms,
            createdAt: row.created_at,
          })),
          source: 'remote',
        };
      }
    } catch {
      // local fallback below
    }
  }
  return { entries: readLocalLeaderboard(difficulty).slice(0, limit), source: 'local' };
}

export async function fetchLeaderboard(
  difficulty: DifficultyLevel,
  limit = 10
): Promise<LeaderboardEntry[]> {
  return (await fetchLeaderboardWithSource(difficulty, limit)).entries;
}
