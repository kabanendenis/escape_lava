import { getLang, setLang, t } from '../../core/i18n';

// Legacy bridge for Phaser scenes that still call menuText(key, russianFallback).
// All strings now live in src/locales/{ru,en}.ts under `menu.<key>` with full
// RU/EN parity, so switching language can no longer fall back to Russian
// mid-screen. The `russian` argument stays only as a last resort for keys
// that are not in the dictionaries yet.
export const MENU_KEYS = [
  'shop',
  'tower',
  'slope',
  'server',
  'dailyEndless',
  'custom',
  'floors',
  'dailyRun',
  'dailyDescription',
  'endless',
  'bestFloor',
  'slopeTitle',
  'slopeDescription',
  'distance',
  'epic',
  'quick',
  'slopeWarning',
  'race',
  'raceDescription',
  'pvp',
  'pvpDescription',
  'enterLobby',
  'createLevel',
  'importLevel',
  'sharedLevel',
  'by',
  'lava',
  'gearShop',
  'play',
  'controls',
  'top',
  'loading',
  'records',
  'customRecords',
  'modeRecords',
  'localTop',
  'robotArena',
  'robotsRemaining',
  'robotsWon',
  'armorSlots',
  'armorSlotsHelp',
  'plateOn',
  'plateOff',
  'buySlot',
  'notEnoughCoins',
  'arena3d',
  'noScores',
  'serverMatch',
  'championship',
  'championshipCup',
  'championshipCustom',
  'gameTypeArena',
  'gameTypeRace',
  'allyTeam',
  'enemyTeam',
  'opponentRank',
  'rankNoobs',
  'rankFighters',
  'rankPros',
  'rankChampions',
  'rankLegends',
  'aiLevel',
  'aiTipNoobs',
  'aiTipFighters',
  'aiTipPros',
  'aiTipChampions',
  'aiTipLegends',
  'startMatch',
  'nextRound',
  'notEnoughCoinsEarn',
  'shopAxes',
  'trophyAxes',
  'championshipOnly',
  'cannotBuy',
] as const;

export type MenuKey = (typeof MENU_KEYS)[number];

export function getMenuLanguage(): string {
  return getLang();
}

export function cycleMenuLanguage(): void {
  setLang(getLang() === 'ru' ? 'en' : 'ru');
}

export function menuText(key: MenuKey, russian: string): string {
  const dictKey = `menu.${key}`;
  const translated = t(dictKey);
  return translated === dictKey ? russian : translated;
}
