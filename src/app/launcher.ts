import type Phaser from 'phaser';
import { SCENES } from '../game/config/GameConstants';
import { DifficultyLevel } from '../game/types/game.types';
import type { BotRank, ChampionshipFormat, MatchConfig, MatchGameType } from '../game/types/game.types';
import { getMode, MODES } from '../modes/registry';
import type { ModeId, SetupValues } from '../modes/types';
import { getProfileSummary, setLastPlayed } from '../core/profile';
import { hideAll, navigate } from './router';

// Launcher contract. Owner: "app-shell" agent implements. Screens call ONLY these functions to start/leave modes.

const DIFFICULTY_ORDER = [
  DifficultyLevel.VERY_EASY,
  DifficultyLevel.EASY,
  DifficultyLevel.NORMAL,
  DifficultyLevel.HARD,
  DifficultyLevel.HARDCORE,
  DifficultyLevel.EXTREME,
] as const;

const RANK_BY_LEVEL: Record<number, BotRank> = {
  1: 'NOOBS',
  2: 'FIGHTERS',
  3: 'PROS',
  4: 'CHAMPIONS',
  5: 'LEGENDS',
};

function uiRoot(): HTMLElement | null {
  return document.getElementById('ui-root');
}

function setHubVisible(visible: boolean): void {
  const root = uiRoot();
  if (root) root.hidden = !visible;
}

/** Setup values arrive from the Setup screen; accept enum strings, any-case strings, or 0..5 indexes. */
function parseDifficulty(setup: SetupValues): DifficultyLevel {
  const raw = setup.difficulty;
  if (typeof raw === 'number') {
    return DIFFICULTY_ORDER[Math.min(Math.max(Math.round(raw), 0), DIFFICULTY_ORDER.length - 1)];
  }
  if (typeof raw === 'string') {
    const byName = DIFFICULTY_ORDER.find((d) => d === raw.trim().toUpperCase());
    if (byName) return byName;
    const asIndex = Number.parseInt(raw, 10);
    if (!Number.isNaN(asIndex)) {
      return DIFFICULTY_ORDER[Math.min(Math.max(asIndex, 0), DIFFICULTY_ORDER.length - 1)];
    }
  }
  return DifficultyLevel.NORMAL;
}

function parseCount(setup: SetupValues, key: string, fallback = 1): number {
  const raw = setup[key];
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  if (Number.isNaN(value)) return fallback;
  return Math.min(Math.max(Math.round(value), 1), 4);
}

function parseAiLevel(setup: SetupValues): 1 | 2 | 3 | 4 | 5 {
  const raw = setup.aiLevel;
  const value = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number.parseInt(raw, 10) : NaN;
  if (Number.isNaN(value)) return 2;
  return Math.min(Math.max(Math.round(value), 1), 5) as 1 | 2 | 3 | 4 | 5;
}

function parseMatchGameType(setup: SetupValues): MatchGameType {
  return String(setup.matchType ?? '').toLowerCase() === 'race' ? 'RACE' : 'ARENA';
}

function phaserGame(): Phaser.Game | null {
  const holder = window as unknown as { game?: Phaser.Game };
  return holder.game ?? null;
}

/** Start a Phaser scene through the MenuScene's ScenePlugin (the hub's host scene). */
function startScene(key: string, data: Record<string, unknown>): boolean {
  const game = phaserGame();
  if (!game) return false;
  const menu = game.scene.getScene(SCENES.MENU);
  if (menu) {
    menu.scene.start(key, data);
  } else {
    game.scene.start(key, data);
  }
  return true;
}

function buildMatchConfig(
  modeId: ModeId,
  setup: SetupValues,
): { preset: 'SERVER' | 'CHAMPIONSHIP'; matchConfig: MatchConfig } {
  const aiLevel = parseAiLevel(setup);
  const preset = modeId === 'championship' ? 'CHAMPIONSHIP' : 'SERVER';
  const format: ChampionshipFormat =
    String(setup.format ?? '').toLowerCase() === 'custom' ? 'CUSTOM' : 'CUP';
  const matchConfig: MatchConfig = {
    matchKind: preset,
    gameType: parseMatchGameType(setup),
    allyCount: parseCount(setup, 'allies'),
    enemyCount: parseCount(setup, 'enemies'),
    opponentRank: RANK_BY_LEVEL[aiLevel],
    aiLevel,
    round: 1,
    totalRounds: preset === 'CHAMPIONSHIP' && format === 'CUP' ? 3 : 1,
    ...(preset === 'CHAMPIONSHIP' ? { championshipFormat: format } : {}),
  };
  return { preset, matchConfig };
}

async function launchThree(modeId: ModeId): Promise<void> {
  // Lazy: keeps Three.js out of the hub's initial bundle (see ARCHITECTURE_4.0).
  try {
    const runner = await import('../runner25d');
    hideAll();
    setHubVisible(false);
    runner.openSubwayRunner25D(modeId === 'race25d' ? 'race' : 'endless', () =>
      returnToHub('home'),
    );
  } catch {
    returnToHub('home');
  }
}

/** Start a mode with Setup screen values. Hides the hub, records last played, starts the right engine. */
export function launchMode(modeId: ModeId, setup: SetupValues = {}): void {
  let engine: string;
  try {
    engine = getMode(modeId).engine;
  } catch {
    return;
  }

  try {
    setLastPlayed(modeId, setup);
  } catch {
    // Profile storage unavailable (e.g. private mode) — launching must still work.
  }

  if (engine === 'three') {
    void launchThree(modeId);
    return;
  }

  hideAll();
  setHubVisible(false);

  const difficulty = parseDifficulty(setup);
  switch (modeId) {
    case 'tower':
      startScene(SCENES.GAME, { difficulty, mode: 'CLASSIC' });
      break;
    case 'daily':
      startScene(SCENES.GAME, { difficulty: DifficultyLevel.NORMAL, mode: 'DAILY' });
      break;
    case 'endless-tower':
      startScene(SCENES.GAME, { difficulty, mode: 'ENDLESS' });
      break;
    case 'slope':
      startScene(SCENES.SLOPE, { difficulty, mode: 'SLOPE' });
      break;
    case 'workshop':
      startScene(SCENES.EDITOR, {});
      break;
    case 'quick-match':
    case 'championship': {
      const { preset, matchConfig } = buildMatchConfig(modeId, setup);
      // LobbyScene.init accepts a full matchConfig and applies it directly.
      startScene(SCENES.LOBBY, { preset, difficulty, isTwoPlayer: false, matchConfig });
      break;
    }
    case 'local-versus':
      // No ally/enemy setup in the registry — LobbyScene is the adjusting step.
      startScene(SCENES.LOBBY, {
        preset: 'SERVER',
        matchType: parseMatchGameType(setup),
        difficulty,
        isTwoPlayer: true,
      });
      break;
    default:
      // three-engine modes handled above; unreachable for registry modes.
      returnToHub('home');
      break;
  }
}

/** Return from any mode to the hub (Home, or a given screen). Called by Phaser scenes / 2.5D overlay. */
export function returnToHub(screen: 'home' | 'play' | 'records' | 'arsenal' = 'home'): void {
  // Stop the 2.5D runner if it is up. DOM check first so the Three.js chunk
  // only loads when the overlay actually exists (no static import here).
  if (document.getElementById('subway-25d-root')) {
    void import('../runner25d')
      .then((runner) => runner.closeSubwayRunner25D())
      .catch(() => document.getElementById('subway-25d-root')?.remove());
  }
  const container = document.getElementById('game-container');
  if (container) container.style.visibility = 'visible';
  setHubVisible(true);
  // Screens are registered by initHub() in main.ts before Phaser boots;
  // navigate() is a safe no-op if the target screen has not landed yet.
  navigate(screen);
}

/** Re-run the last played mode with the same setup ("Continue" on Home). */
export function continueLast(): boolean {
  try {
    const summary = getProfileSummary();
    if (!summary.lastModeId) return false;
    const modeId = summary.lastModeId as ModeId;
    if (!MODES.some((m) => m.id === modeId)) return false;
    launchMode(modeId, summary.lastSetup ?? {});
    return true;
  } catch {
    // Profile unavailable: report "nothing to continue" instead of breaking Home.
    return false;
  }
}
