import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addXp,
  getPersonalBest,
  getProfileSummary,
  getRecords,
  getSettings,
  setLastPlayed,
  setPlayerDisplayName,
  submitRecord,
  updateSettings,
} from './index';
import { setLang } from '../i18n';
import { SKINS, getSkinById } from '../../game/config/SkinsConfig';
import {
  DECORATIONS,
  getActiveSeason,
  getAvailableDecorations,
  getDecorationsBySeason,
  isSeasonActive,
} from '../../game/config/DecorationsConfig';
import {
  addCoins,
  equipDecoration,
  getCoinBank,
  getEquippedDecorations,
  getPlayerName,
  purchaseDecoration,
  setAudioPrefs,
  unlockDecoration,
} from '../../game/utils/storage';

function makeFakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? (map.get(k) as string) : null),
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
  } as Storage;
}

/** Seed every legacy key a pre-4.0 player could have. Coins/skins/trophies must survive. */
function seedLegacy(): void {
  localStorage.setItem(
    'escape_lava_data',
    JSON.stringify({
      version: 3,
      scores: {
        HARD: { time: 45000, date: '2026-12-01T10:00:00.000Z' },
        EASY: { time: 90000, date: '2026-11-20T10:00:00.000Z' },
      },
      endlessBestFloor: 42,
      dailyBestTimes: { '2026-12-15': 60000, '2026-12-16': 55000 },
      coins: 777,
      unlockedSkins: ['cyber', 'phoenix'],
      selectedSkin: 'phoenix',
      achievements: ['first_win', 'skin_buyer'],
      soundMuted: true,
      musicMuted: false,
      ghosts: {},
      tutorialShown: true,
      playerName: 'Скаут',
      unlockedArmors: ['none', 'iron'],
      selectedArmor: 'iron',
      armorPlates: [true],
      unlockedWeapons: ['none', 'axe_copper'],
      selectedWeapon: 'axe_copper',
      customLevels: [],
    })
  );
  localStorage.setItem(
    'escape_lava_runner25d_leaderboard_v1',
    JSON.stringify({
      endless: [
        {
          id: 'r1',
          name: 'Скаут',
          mode: 'endless',
          distance: 1234,
          timeMs: 61000,
          coins: 40,
          dragons: 1,
          date: '2026-12-10',
        },
      ],
      race: [
        {
          id: 'r2',
          name: 'Скаут',
          mode: 'race',
          distance: 650,
          timeMs: 42000,
          coins: 25,
          dragons: 0,
          placement: 2,
          date: '2026-12-09',
        },
      ],
    })
  );
  localStorage.setItem('escape_lava_runner_best', '2000');
  localStorage.setItem(
    'escape_lava_local_leaderboard_v1',
    JSON.stringify({
      HARD: [{ name: 'Гость', timeMs: 47000, createdAt: '2026-12-11T09:00:00.000Z' }],
    })
  );
}

function resetLang(): void {
  try {
    setLang('ru');
  } catch {
    /* node has no document; lang is still set in memory + storage */
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', makeFakeStorage());
  resetLang();
  seedLegacy();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('legacy migration (read)', () => {
  it('keeps coins, name, skins/trophies and achievements from legacy data', () => {
    const summary = getProfileSummary();
    expect(summary.coins).toBe(777);
    expect(summary.name).toBe('Скаут');
    expect(summary.achievementsUnlocked).toBe(2);
    expect(summary.achievementsTotal).toBe(13);
    expect(summary.level).toBe(1);
    expect(summary.xp).toBe(0);
    expect(summary.xpToNext).toBe(100);
  });

  it('derives settings from legacy mute flags before any hub save', () => {
    const settings = getSettings();
    expect(settings.sfxVolume).toBe(0);
    expect(settings.musicVolume).toBe(0.6);
    expect(settings.theme).toBe('obsidian');
    expect(settings.lang).toBe('ru');
  });

  it('merges tower scores + telemetry leaderboard, best time first', () => {
    const best = getPersonalBest('tower');
    expect(best?.value).toBe(45000);
    expect(best?.meta?.difficulty).toBe('HARD');
    const values = getRecords('tower').map((r) => r.value);
    expect(values).toContain(47000);
    expect(values[0]).toBe(45000);
    expect(getPersonalBest('tower:HARD')?.value).toBe(45000);
  });

  it('merges daily times, endless floor, runner leaderboard and runner best', () => {
    expect(getPersonalBest('daily')?.value).toBe(55000);
    expect(getPersonalBest('endless-tower')?.value).toBe(42);
    expect(getPersonalBest('run25d')?.value).toBe(2000);
    expect(getRecords('run25d').map((r) => r.value)).toContain(1234);
    expect(getPersonalBest('race25d')?.value).toBe(2);
    expect(getPersonalBest('race25d')?.meta?.distance).toBe(650);
  });
});

describe('settings', () => {
  it('clamps volumes, applies theme/lang/reduce-motion and persists', () => {
    const next = updateSettings({
      musicVolume: 2,
      sfxVolume: -1,
      theme: 'bright',
      reduceMotion: true,
      lang: 'en',
      showTouchControls: 'on',
    });
    expect(next.musicVolume).toBe(1);
    expect(next.sfxVolume).toBe(0);
    expect(next.theme).toBe('bright');
    expect(next.reduceMotion).toBe(true);
    expect(next.lang).toBe('en');
    expect(getSettings().lang).toBe('en');
    expect(getSettings().showTouchControls).toBe('on');
  });

  it('syncs zero volume back to legacy mute flags', () => {
    updateSettings({ musicVolume: 0, sfxVolume: 0.5 });
    const raw = JSON.parse(localStorage.getItem('escape_lava_data') ?? '{}') as Record<
      string,
      unknown
    >;
    expect(raw.musicMuted).toBe(true);
    expect(raw.soundMuted).toBe(false);
    expect(raw.coins).toBe(777);
  });

  it('legacy setAudioPrefs unmute flows into profile volumes', () => {
    updateSettings({ musicVolume: 0, sfxVolume: 0 });
    setAudioPrefs(false, true);
    expect(getSettings().sfxVolume).toBeGreaterThan(0);
    expect(getSettings().musicVolume).toBe(0);
  });
});

describe('xp and last played', () => {
  it('levels up on the 100*N curve and reports in-level progress', () => {
    expect(addXp(150)).toEqual({ levelUp: true, level: 2 });
    const summary = getProfileSummary();
    expect(summary.level).toBe(2);
    expect(summary.xp).toBe(50);
    expect(summary.xpToNext).toBe(200);
    expect(addXp(0)).toEqual({ levelUp: false, level: 2 });
    expect(addXp(200)).toEqual({ levelUp: true, level: 3 });
  });

  it('round-trips last played setup', () => {
    setLastPlayed('tower', { difficulty: 'HARD' });
    const summary = getProfileSummary();
    expect(summary.lastModeId).toBe('tower');
    expect(summary.lastSetup).toEqual({ difficulty: 'HARD' });
  });

  it('display name writes through to the legacy player name', () => {
    setPlayerDisplayName('  Новый ник  ');
    expect(getPlayerName()).toBe('Новый ник');
    expect(getProfileSummary().name).toBe('Новый ник');
  });
});

describe('submitRecord', () => {
  it('ranks ascending times against migrated legacy bests', () => {
    expect(submitRecord('tower', { name: 'Скаут', value: 3000 }).rank).toBe(1);
    expect(getPersonalBest('tower')?.value).toBe(3000);
    expect(submitRecord('tower', { name: 'Скаут', value: 99000 }).rank).not.toBe(1);
  });

  it('ranks descending distances for run25d', () => {
    expect(submitRecord('run25d', { name: 'Скаут', value: 5000 }).rank).toBe(1);
    expect(getPersonalBest('run25d')?.value).toBe(5000);
  });

  it('rejects non-finite values', () => {
    expect(submitRecord('tower', { name: 'Скаут', value: Number.NaN }).rank).toBeNull();
  });
});

describe('skins and decorations catalog', () => {
  it('keeps the original 6 skins/prices and adds the premium tier', () => {
    expect(SKINS).toHaveLength(13);
    expect(SKINS.slice(0, 6).map((s) => s.price)).toEqual([0, 25, 50, 80, 120, 200]);
    const premium: Record<string, number> = Object.fromEntries(
      SKINS.slice(6).map((s) => [s.id, s.price])
    );
    expect(premium).toEqual({
      basslava: 3000,
      basalt_guardian: 3000,
      lava_surfer: 3500,
      obsidian_monarch: 4000,
      crater_keeper: 4500,
      crater_phoenix: 5000,
      abyss_champion: 5000,
    });
    expect(getSkinById('abyss_champion').nameKey).toBe('skin.abyss_champion.title');
    expect(getSkinById('abyss_champion').descriptionKey).toBe('skin.abyss_champion.desc');
  });

  it('decorations: prices 800..3000, seasonal sets and date windows', () => {
    expect(DECORATIONS.length).toBeGreaterThanOrEqual(12);
    for (const d of DECORATIONS) {
      expect(d.price).toBeGreaterThanOrEqual(800);
      expect(d.price).toBeLessThanOrEqual(3000);
      expect(d.nameKey).toBe(`decor.${d.id}.title`);
    }
    expect(getDecorationsBySeason('winter').map((d) => d.id)).toContain('snow_trail');
    expect(getActiveSeason(new Date(2026, 11, 25))).toBe('winter');
    expect(getActiveSeason(new Date(2026, 0, 10))).toBe('winter');
    expect(isSeasonActive('winter', new Date(2026, 0, 20))).toBe(false);
    expect(getActiveSeason(new Date(2026, 9, 20))).toBe('halloween');
    expect(getActiveSeason(new Date(2026, 6, 4))).toBe('summer');
    expect(getActiveSeason(new Date(2026, 2, 4))).toBe('evergreen');
    const july = getAvailableDecorations(new Date(2026, 6, 4)).map((d) => d.id);
    expect(july).toContain('solar_aura');
    expect(july).not.toContain('snow_trail');
    expect(july).toContain('ember_beanie');
  });

  it('decorations buy/equip goes through the shared coin bank, one per kind', () => {
    expect(purchaseDecoration('snow_trail', 1800).ok).toBe(false);
    expect(getCoinBank()).toBe(777);
    addCoins(2000);
    expect(purchaseDecoration('snow_trail', 1800).ok).toBe(true);
    expect(getCoinBank()).toBe(977);
    expect(purchaseDecoration('snow_trail', 1800).alreadyOwned).toBe(true);
    unlockDecoration('ember_trail');
    expect(equipDecoration('snow_trail')).toBe(true);
    expect(equipDecoration('ember_trail')).toBe(true);
    expect(getEquippedDecorations()).toEqual(['ember_trail']);
    expect(equipDecoration('ghost_trail')).toBe(false);
  });
});
