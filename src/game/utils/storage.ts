import {
  AchievementId,
  ArmorTier,
  WeaponTier,
  DecorationId,
  DifficultyLevel,
  GhostSample,
  HighScoreEntry,
  HighScores,
  SkinId,
} from '../types';
import { getWeaponById } from '../config/GearConfig';
import { getDecorationById } from '../config/DecorationsConfig';

const STORAGE_KEY = 'escape_lava_data';
const CURRENT_VERSION = 3;
/** @deprecated Legacy first-3 plate prices; use {@link getArmorSlotPrice} for infinite scaling. */
export const ARMOR_SLOT_PRICES = [100, 200, 400] as const;

/** Price of the next armor plate given how many plates already exist (100, 200, 400, 600, 800, ...). */
export function getArmorSlotPrice(plateCount: number): number {
  const i = Math.max(0, plateCount - 1);
  return i < 3 ? [100, 200, 400][i] : 400 + (i - 2) * 200;
}

function getDefaultData(): HighScores {
  return {
    version: CURRENT_VERSION,
    scores: {},
    endlessBestFloor: 0,
    dailyBestTimes: {},
    coins: 0,
    unlockedSkins: ['cyber'],
    selectedSkin: 'cyber',
    unlockedDecorations: [],
    equippedDecorations: [],
    achievements: [],
    soundMuted: false,
    musicMuted: false,
    ghosts: {},
    tutorialShown: false,
    playerName: '',
    unlockedArmors: ['none'],
    selectedArmor: 'none',
    armorPlates: [false],
    unlockedWeapons: ['none'],
    selectedWeapon: 'none',
    customLevels: [],
  };
}

function normalizeData(data: Partial<HighScores>): HighScores {
  const defaults = getDefaultData();
  const unique = <T>(value: unknown, fallback: T[]): T[] =>
    Array.from(new Set(Array.isArray(value) ? (value as T[]) : fallback));
  const unlockedSkins = unique<SkinId>(data.unlockedSkins, defaults.unlockedSkins);
  const unlockedDecorations = unique<DecorationId>(
    data.unlockedDecorations,
    defaults.unlockedDecorations
  );
  const equippedDecorations = unique<DecorationId>(
    data.equippedDecorations,
    defaults.equippedDecorations
  ).filter((id) => unlockedDecorations.includes(id));
  const unlockedArmors = unique<ArmorTier>(data.unlockedArmors, defaults.unlockedArmors);
  const unlockedWeapons = unique<WeaponTier>(data.unlockedWeapons, defaults.unlockedWeapons);
  const achievements = unique<AchievementId>(data.achievements, defaults.achievements);
  if (!unlockedSkins.includes('cyber')) unlockedSkins.push('cyber');
  if (!unlockedArmors.includes('none')) unlockedArmors.push('none');
  if (!unlockedWeapons.includes('none')) unlockedWeapons.push('none');
  return {
    ...defaults,
    ...data,
    version: CURRENT_VERSION,
    scores: data.scores ?? defaults.scores,
    endlessBestFloor: data.endlessBestFloor ?? defaults.endlessBestFloor,
    dailyBestTimes: data.dailyBestTimes ?? defaults.dailyBestTimes,
    coins: data.coins ?? defaults.coins,
    unlockedSkins,
    selectedSkin: data.selectedSkin ?? defaults.selectedSkin,
    unlockedDecorations,
    equippedDecorations,
    achievements,
    soundMuted: data.soundMuted ?? defaults.soundMuted,
    musicMuted: data.musicMuted ?? defaults.musicMuted,
    ghosts: data.ghosts ?? defaults.ghosts,
    tutorialShown: data.tutorialShown ?? defaults.tutorialShown,
    playerName: data.playerName ?? defaults.playerName,
    unlockedArmors,
    selectedArmor: data.selectedArmor ?? defaults.selectedArmor,
    armorPlates: Array.isArray(data.armorPlates) && data.armorPlates.length
      ? data.armorPlates.slice(0, 999).map((installed) => installed === true)
      : defaults.armorPlates,
    unlockedWeapons,
    selectedWeapon: data.selectedWeapon ?? defaults.selectedWeapon,
    customLevels: Array.isArray(data.customLevels) ? data.customLevels : defaults.customLevels,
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

export function saveGameData(data: HighScores): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...data, version: CURRENT_VERSION }));
    return true;
  } catch {
    console.warn('Failed to save game data to localStorage');
    return false;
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
  syncAudioPrefsToProfile(soundMuted, musicMuted);
}

/**
 * Mirror legacy mute flags into the 4.0 profile settings volumes so the hub
 * settings screen and old scenes agree. Key/schema owned by `src/core/profile`.
 */
function syncAudioPrefsToProfile(soundMuted: boolean, musicMuted: boolean): void {
  try {
    const raw = localStorage.getItem('escape_lava_profile_v1');
    if (!raw) return;
    const store = JSON.parse(raw) as { settings?: Record<string, unknown> };
    if (!store.settings) return;
    const unmute = (current: unknown, fallback: number): number =>
      typeof current === 'number' && current > 0 ? current : fallback;
    store.settings.sfxVolume = soundMuted ? 0 : unmute(store.settings.sfxVolume, 0.8);
    store.settings.musicVolume = musicMuted ? 0 : unmute(store.settings.musicVolume, 0.6);
    localStorage.setItem('escape_lava_profile_v1', JSON.stringify(store));
  } catch {
    /* Profile store is optional; legacy flags above remain authoritative for old scenes. */
  }
}

export function getUnlockedDecorations(): DecorationId[] {
  return [...loadGameData().unlockedDecorations];
}

export function getEquippedDecorations(): DecorationId[] {
  return [...loadGameData().equippedDecorations];
}

export function unlockDecoration(id: DecorationId): boolean {
  const data = loadGameData();
  if (data.unlockedDecorations.includes(id)) {
    return false;
  }
  data.unlockedDecorations.push(id);
  saveGameData(data);
  return true;
}

/** Equip a decoration; at most one per kind (hat/trail/garland/aura) stays equipped. */
export function equipDecoration(id: DecorationId): boolean {
  const data = loadGameData();
  if (!data.unlockedDecorations.includes(id)) {
    return false;
  }
  const kind = getDecorationById(id).kind;
  data.equippedDecorations = [
    ...data.equippedDecorations.filter((equipped) => getDecorationById(equipped).kind !== kind),
    id,
  ];
  saveGameData(data);
  return true;
}

export function unequipDecoration(id: DecorationId): void {
  const data = loadGameData();
  data.equippedDecorations = data.equippedDecorations.filter((equipped) => equipped !== id);
  saveGameData(data);
}

export function purchaseDecoration(
  id: DecorationId,
  price: number
): { ok: boolean; alreadyOwned?: boolean } {
  const data = loadGameData();
  if (data.unlockedDecorations.includes(id)) {
    return { ok: true, alreadyOwned: true };
  }
  if (data.coins < price) return { ok: false };
  data.coins -= price;
  data.unlockedDecorations.push(id);
  saveGameData(data);
  return { ok: true };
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
  if (!d.unlockedArmors.includes(id)) d.unlockedArmors.push(id);
  d.selectedArmor = id;
  saveGameData(d);
}
export function getArmorPlates(): boolean[] {
  return loadGameData().armorPlates;
}
export function getArmorPlateBonus(): number {
  return getArmorPlates().filter(Boolean).length;
}
export function toggleArmorPlate(index: number): void {
  const data = loadGameData();
  if (!Number.isInteger(index) || index < 0 || index >= data.armorPlates.length) return;
  data.armorPlates[index] = !data.armorPlates[index];
  saveGameData(data);
}
export function buyArmorSlot(): { ok: boolean; price: number; missingCoins: number } {
  const data = loadGameData();
  const price = getArmorSlotPrice(data.armorPlates.length);
  if (data.coins < price) {
    return { ok: false, price, missingCoins: price - data.coins };
  }
  data.coins -= price;
  data.armorPlates.push(true);
  saveGameData(data);
  return { ok: true, price, missingCoins: 0 };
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
  if (getWeaponById(id).trophyOnly && !d.unlockedWeapons.includes(id)) return;
  if (!d.unlockedWeapons.includes(id)) d.unlockedWeapons.push(id);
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

export function purchaseSkin(
  id: SkinId,
  price: number
): { ok: boolean; alreadyOwned?: boolean; achievementUnlocked?: boolean } {
  const data = loadGameData();
  if (data.unlockedSkins.includes(id)) {
    data.selectedSkin = id;
    saveGameData(data);
    return { ok: true, alreadyOwned: true };
  }
  if (data.coins < price) return { ok: false };
  data.coins -= price;
  data.unlockedSkins.push(id);
  data.selectedSkin = id;
  let achievementUnlocked = false;
  if (!data.achievements.includes('skin_buyer')) {
    data.achievements.push('skin_buyer');
    data.coins += 15;
    achievementUnlocked = true;
  }
  saveGameData(data);
  return { ok: true, achievementUnlocked };
}

export function purchaseArmor(
  id: ArmorTier,
  price: number
): { ok: boolean; alreadyOwned?: boolean } {
  const data = loadGameData();
  if (data.unlockedArmors.includes(id)) {
    data.selectedArmor = id;
    saveGameData(data);
    return { ok: true, alreadyOwned: true };
  }
  if (data.coins < price) return { ok: false };
  data.coins -= price;
  data.unlockedArmors.push(id);
  data.selectedArmor = id;
  saveGameData(data);
  return { ok: true };
}

export function purchaseWeapon(
  id: WeaponTier,
  price: number
): { ok: boolean; alreadyOwned?: boolean; achievementUnlocked?: boolean } {
  const data = loadGameData();
  if (getWeaponById(id).trophyOnly) {
    if (data.unlockedWeapons.includes(id)) {
      data.selectedWeapon = id;
      saveGameData(data);
      return { ok: true, alreadyOwned: true };
    }
    return { ok: false, alreadyOwned: false };
  }
  if (data.unlockedWeapons.includes(id)) {
    data.selectedWeapon = id;
    saveGameData(data);
    return { ok: true, alreadyOwned: true };
  }
  if (data.coins < price) return { ok: false };
  data.coins -= price;
  data.unlockedWeapons.push(id);
  data.selectedWeapon = id;
  let achievementUnlocked = false;
  if (id.startsWith('axe_') && !data.achievements.includes('axe_master')) {
    data.achievements.push('axe_master');
    data.coins += 30;
    achievementUnlocked = true;
  }
  saveGameData(data);
  return { ok: true, achievementUnlocked };
}
