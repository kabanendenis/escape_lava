import {
  AchievementId,
  DifficultyLevel,
  GhostSample,
  HighScoreEntry,
  HighScores,
  SkinId,
} from '../types';

const STORAGE_KEY = 'escape_lava_data';
const CURRENT_VERSION = 3;

function getDefaultData(): HighScores {
  return {
    version: CURRENT_VERSION,
    scores: {},
    endlessBestFloor: 0,
    dailyBestTimes: {},
    coins: 0,
    unlockedSkins: ['cyber'],
    selectedSkin: 'cyber',
    achievements: [],
    soundMuted: false,
    musicMuted: false,
    ghosts: {},
    tutorialShown: false,
    playerName: '',
    unlockedArmors: ['none'],
    selectedArmor: 'none',
    unlockedWeapons: ['none'],
    selectedWeapon: 'none',
    customLevels: [],
  };
}

function normalizeData(data: Partial<HighScores>): HighScores {
  const defaults = getDefaultData();
  return {
    ...defaults,
    ...data,
    version: CURRENT_VERSION,
    scores: data.scores ?? defaults.scores,
    endlessBestFloor: data.endlessBestFloor ?? defaults.endlessBestFloor,
    dailyBestTimes: data.dailyBestTimes ?? defaults.dailyBestTimes,
    coins: data.coins ?? defaults.coins,
    unlockedSkins:
      data.unlockedSkins && data.unlockedSkins.length > 0
        ? data.unlockedSkins
        : defaults.unlockedSkins,
    selectedSkin: data.selectedSkin ?? defaults.selectedSkin,
    achievements: data.achievements ?? defaults.achievements,
    soundMuted: data.soundMuted ?? defaults.soundMuted,
    musicMuted: data.musicMuted ?? defaults.musicMuted,
    ghosts: data.ghosts ?? defaults.ghosts,
    tutorialShown: data.tutorialShown ?? defaults.tutorialShown,
    playerName: data.playerName ?? defaults.playerName,
    unlockedArmors: data.unlockedArmors?.length ? data.unlockedArmors : defaults.unlockedArmors,
    selectedArmor: data.selectedArmor ?? defaults.selectedArmor,
    unlockedWeapons: data.unlockedWeapons?.length ? data.unlockedWeapons : defaults.unlockedWeapons,
    selectedWeapon: data.selectedWeapon ?? defaults.selectedWeapon,
    customLevels: data.customLevels ?? defaults.customLevels,
  };
}

export function loadGameData(): HighScores {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) {
      return getDefaultData();
    }

    const parsed = JSON.parse(data) as Partial<HighScores>;
    if (parsed.version === 1 || parsed.version === 2) {
      return normalizeData(parsed);
    }
    if (parsed.version !== CURRENT_VERSION) {
      return getDefaultData();
    }
    return normalizeData(parsed);
  } catch {
    return getDefaultData();
  }
}

export function saveGameData(data: HighScores): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, version: CURRENT_VERSION }));
  } catch {
    console.warn('Failed to save game data to localStorage');
  }
}

export function getHighScore(difficulty: DifficultyLevel): HighScoreEntry | null {
  const data = loadGameData();
  return data.scores[difficulty] || null;
}

export function saveHighScore(difficulty: DifficultyLevel, time: number): boolean {
  const data = loadGameData();
  const existing = data.scores[difficulty];

  if (!existing || time < existing.time) {
    data.scores[difficulty] = {
      time,
      date: new Date().toISOString(),
    };
    saveGameData(data);
    return true;
  }
  return false;
}

export function isTutorialShown(): boolean {
  return loadGameData().tutorialShown;
}

export function markTutorialShown(): void {
  const data = loadGameData();
  data.tutorialShown = true;
  saveGameData(data);
}

export function getPlayerName(): string {
  const data = loadGameData();
  return data.playerName || '';
}

export function setPlayerName(name: string): void {
  const data = loadGameData();
  data.playerName = name;
  saveGameData(data);
}

export function getCoinBank(): number {
  return loadGameData().coins;
}

export function addCoins(amount: number): number {
  const data = loadGameData();
  data.coins = Math.max(0, data.coins + Math.floor(amount));
  saveGameData(data);
  return data.coins;
}

export function spendCoins(amount: number): boolean {
  const data = loadGameData();
  const cost = Math.max(0, Math.floor(amount));
  if (data.coins < cost) {
    return false;
  }
  data.coins -= cost;
  saveGameData(data);
  return true;
}

export function getUnlockedSkins(): SkinId[] {
  return [...loadGameData().unlockedSkins];
}

export function unlockSkin(id: SkinId): boolean {
  const data = loadGameData();
  if (data.unlockedSkins.includes(id)) {
    return false;
  }
  data.unlockedSkins.push(id);
  saveGameData(data);
  return true;
}

export function getSelectedSkin(): SkinId {
  return loadGameData().selectedSkin;
}

export function setSelectedSkin(id: SkinId): void {
  const data = loadGameData();
  data.selectedSkin = id;
  if (!data.unlockedSkins.includes(id)) {
    data.unlockedSkins.push(id);
  }
  saveGameData(data);
}

export function getEndlessBestFloor(): number {
  return loadGameData().endlessBestFloor;
}

export function saveEndlessBestFloor(floor: number): boolean {
  const data = loadGameData();
  if (floor <= data.endlessBestFloor) {
    return false;
  }
  data.endlessBestFloor = Math.floor(floor);
  saveGameData(data);
  return true;
}

export function getDailyBestTime(dateKey: string): number | null {
  return loadGameData().dailyBestTimes[dateKey] ?? null;
}

export function saveDailyBestTime(dateKey: string, time: number): boolean {
  const data = loadGameData();
  const existing = data.dailyBestTimes[dateKey];
  if (existing !== undefined && time >= existing) {
    return false;
  }
  data.dailyBestTimes[dateKey] = time;
  saveGameData(data);
  return true;
}

export function getAchievements(): AchievementId[] {
  return [...loadGameData().achievements];
}

export function unlockAchievement(id: AchievementId): boolean {
  const data = loadGameData();
  if (data.achievements.includes(id)) {
    return false;
  }
  data.achievements.push(id);
  saveGameData(data);
  return true;
}

export function getAudioPrefs(): { soundMuted: boolean; musicMuted: boolean } {
  const data = loadGameData();
  return { soundMuted: data.soundMuted, musicMuted: data.musicMuted };
}

export function setAudioPrefs(soundMuted: boolean, musicMuted: boolean): void {
  const data = loadGameData();
  data.soundMuted = soundMuted;
  data.musicMuted = musicMuted;
  saveGameData(data);
}

export function getGhost(difficulty: DifficultyLevel): GhostSample[] | null {
  return loadGameData().ghosts[difficulty] ?? null;
}

export function saveGhost(difficulty: DifficultyLevel, samples: GhostSample[]): void {
  const data = loadGameData();
  data.ghosts[difficulty] = samples.map((sample) => ({ ...sample }));
  saveGameData(data);
}

export function formatTime(ms: number, includeTenths = false): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const base = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  if (!includeTenths) {
    return base;
  }
  const tenths = Math.floor((ms % 1000) / 100);
  return `${base}.${tenths}`;
}

export function getUnlockedArmors() {
  return loadGameData().unlockedArmors;
}
export function unlockArmor(id: HighScores['selectedArmor']): void {
  const d = loadGameData();
  if (!d.unlockedArmors.includes(id)) d.unlockedArmors.push(id);
  saveGameData(d);
}
export function getSelectedArmor() {
  return loadGameData().selectedArmor;
}
export function setSelectedArmor(id: HighScores['selectedArmor']): void {
  const d = loadGameData();
  d.selectedArmor = id;
  saveGameData(d);
}
export function getUnlockedWeapons() {
  return loadGameData().unlockedWeapons;
}
export function unlockWeapon(id: HighScores['selectedWeapon']): void {
  const d = loadGameData();
  if (!d.unlockedWeapons.includes(id)) d.unlockedWeapons.push(id);
  saveGameData(d);
}
export function getSelectedWeapon() {
  return loadGameData().selectedWeapon;
}
export function setSelectedWeapon(id: HighScores['selectedWeapon']): void {
  const d = loadGameData();
  d.selectedWeapon = id;
  saveGameData(d);
}
export function getCustomLevels() {
  return loadGameData().customLevels;
}
export function saveCustomLevel(level: HighScores['customLevels'][number]): void {
  const d = loadGameData();
  d.customLevels = [...d.customLevels.filter((x) => x.id !== level.id), level];
  saveGameData(d);
}
export function deleteCustomLevel(id: string): void {
  const d = loadGameData();
  d.customLevels = d.customLevels.filter((x) => x.id !== id);
  saveGameData(d);
}
