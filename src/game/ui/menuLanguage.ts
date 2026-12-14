const en = {
  shop: 'Shop',
  tower: 'TOWER',
  slope: 'SLOPE',
  server: 'SERVER',
  dailyEndless: 'DAILY/ENDLESS',
  custom: 'CUSTOM',
  floors: 'floors',
  dailyRun: 'DAILY RUN',
  dailyDescription: 'The same tower for everyone today',
  endless: 'ENDLESS',
  bestFloor: 'Best floor:',
  slopeTitle: '2.5D SLOPE ESCAPE',
  slopeDescription: 'Lava is coming from the left. Run downhill!',
  distance: 'Distance:',
  epic: 'epic',
  quick: 'quick',
  slopeWarning: 'Watch for lava and zombies!',
  race: '\u{1F3C1} RACE',
  raceDescription: 'Bots or 2 players on one PC',
  pvp: '\u2694 PvP MATCH',
  pvpDescription: 'Arena, lava and a champion chest',
  enterLobby: 'ENTER LOBBY',
  createLevel: '+ CREATE LEVEL',
  importLevel: '\u{1F4E5} PASTE CODE / LINK',
  sharedLevel: 'A FRIEND SHARED A LEVEL!',
  by: 'by',
  lava: 'lava',
  gearShop: 'Armor and weapons shop \u2192',
  play: 'PLAY',
  controls: 'A D / Left Right: move | W / Space: jump | F / Shift: attack | P / Esc: pause',
  top: 'TOP 10',
  loading: 'Loading...',
  records: 'RECORDS',
  customRecords: 'Choose a level\nand try your tower!',
  modeRecords: 'See records\non the mode card.',
  localTop: 'TOP 10 - LOCAL',
  robotArena: 'Robot Arena',
  robotsRemaining: 'ROBOTS',
  robotsWon: 'THE ROBOT TEAM WON!',
  armorSlots: 'ARMOR REINFORCEMENT',
  armorSlotsHelp: 'Each plate blocks one more hit while armor is equipped.',
  plateOn: 'PLATE ON',
  plateOff: 'EMPTY',
  buySlot: 'SLOT',
  notEnoughCoins: 'NOT ENOUGH COINS',
  arena3d: '🔥 2.5D SUBWAY',
  noScores: 'No scores yet.\nBe the first to beat the tower!',
  serverMatch: 'SERVER MATCH',
  championship: 'CHAMPIONSHIP',
  championshipCup: 'CUP',
  championshipCustom: 'CUSTOM',
  gameTypeArena: 'ARENA',
  gameTypeRace: 'RACE',
  allyTeam: 'ALLY TEAM',
  enemyTeam: 'ENEMY TEAM',
  opponentRank: 'OPPONENT RANK',
  rankNoobs: 'NOOBS',
  rankFighters: 'FIGHTERS',
  rankPros: 'PROS',
  rankChampions: 'CHAMPIONS',
  rankLegends: 'LEGENDS',
  aiLevel: 'AI LEVEL',
  aiTipNoobs: 'Slow reaction, missed swings — beatable!',
  aiTipFighters: 'Solid pursuit, basic ladders & lava awareness',
  aiTipPros: 'Waits out i-frames, hunts shields/heals, stomps from above',
  aiTipChampions: 'Kites cooldowns, edge-guards into lava, dodge-leaps behind you',
  aiTipLegends: 'Focus fire, stomp combos & personality-driven tactics',
  startMatch: 'START MATCH',
  nextRound: 'NEXT ROUND',
  notEnoughCoinsEarn: 'Not enough coins — earn them in Race or Championship!',
  shopAxes: 'REGULAR AXES (4)',
  trophyAxes: '🏆 CHAMPIONSHIP TROPHIES (3)',
  championshipOnly: '🏆 CHAMPIONSHIP ONLY • CANNOT BUY',
  cannotBuy: 'CANNOT BUY',
};

type MenuKey = keyof typeof en;

const languages: ReadonlyArray<{ code: string; messages: Partial<Record<MenuKey, string>> }> = [
  { code: 'ru', messages: {} },
  { code: 'en', messages: en },
];

const storageKey = 'escape_lava_language';
let current = 0;
try {
  const saved = localStorage.getItem(storageKey);
  current = Math.max(0, languages.findIndex(({ code }) => code === saved));
} catch {
  /* Storage can be blocked. */
}

export function getMenuLanguage(): string {
  return languages[current].code;
}

export function cycleMenuLanguage(): void {
  current = (current + 1) % languages.length;
  try {
    localStorage.setItem(storageKey, getMenuLanguage());
  } catch {
    /* Keep the in-memory choice. */
  }
}

export function menuText(key: MenuKey, russian: string): string {
  return languages[current].messages[key] ?? russian;
}
