export enum DifficultyLevel {
  VERY_EASY = 'VERY_EASY',
  EASY = 'EASY',
  NORMAL = 'NORMAL',
  HARD = 'HARD',
  HARDCORE = 'HARDCORE',
}

export type GameMode = 'CLASSIC' | 'ENDLESS' | 'DAILY';
export type PlatformKind = 'normal' | 'crumbling' | 'moving' | 'bouncy';
export type PowerUpKind = 'shield' | 'magnet' | 'freeze';
export type SkinId = 'cyber' | 'magma' | 'ninja' | 'astro_cat' | 'skeleton' | 'phoenix';
export type BiomeId = 'magma' | 'fortress' | 'crystal' | 'sky';
export type AchievementId =
  | 'first_win'
  | 'untouchable'
  | 'coin_collector'
  | 'combo_master'
  | 'sky_climber'
  | 'hardcore_win'
  | 'skin_buyer';

export interface SkinDefinition {
  id: SkinId;
  nameRu: string;
  descriptionRu: string;
  price: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  trailColor: number;
  glowColor: number;
}

export interface BiomeDefinition {
  id: BiomeId;
  nameRu: string;
  startFloor: number;
  skyTop: string;
  skyBottom: string;
  farColor: number;
  midColor: number;
  accentColor: number;
  platformTopColor: string;
  platformBodyColor: string;
  platformEdgeColor: string;
  particleColor: number;
}

export interface AchievementDefinition {
  id: AchievementId;
  nameRu: string;
  descriptionRu: string;
  rewardCoins: number;
  icon: string;
}

export interface GhostSample {
  t: number;
  x: number;
  y: number;
}

export interface DifficultySettings {
  name: string;
  nameRu: string;
  hearts: number;
  damagePerHit: number;
  lavaSpeed: number;
  lavaColor: number;
  targetFloors: number;
  heartSpawnChance: number;
  patternWeights: PatternWeights;
}

export interface PatternWeights {
  easy: number;
  medium: number;
  hard: number;
  special: number;
}

export interface PatternElement {
  type: 'platform' | 'ladder' | 'portal_in' | 'portal_out' | 'heart' | 'coin';
  x: number;
  y: number;
  width?: number;
  height?: number;
  portalId?: string;
}

export interface LevelPattern {
  id: string;
  difficulty: 'easy' | 'medium' | 'hard' | 'special';
  heightInFloors: number;
  minEntryX: number;
  maxEntryX: number;
  minExitX: number;
  maxExitX: number;
  elements: PatternElement[];
}

export interface HighScoreEntry {
  time: number;
  date: string;
}

export interface HighScores {
  version: number;
  scores: Partial<Record<DifficultyLevel, HighScoreEntry>>;
  endlessBestFloor: number;
  dailyBestTimes: Record<string, number>;
  coins: number;
  unlockedSkins: SkinId[];
  selectedSkin: SkinId;
  achievements: AchievementId[];
  soundMuted: boolean;
  musicMuted: boolean;
  ghosts: Partial<Record<DifficultyLevel, GhostSample[]>>;
  tutorialShown: boolean;
  playerName?: string;
}

export enum GameState {
  LOADING = 'LOADING',
  MENU = 'MENU',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  WIN = 'WIN',
  LOSE = 'LOSE',
}

export interface GameData {
  difficulty: DifficultyLevel;
  mode?: GameMode;
  finalTime?: number;
  won?: boolean;
  coinsCollected?: number;
  comboBonusCoins?: number;
  maxCombo?: number;
  maxFloor?: number;
  tookDamage?: boolean;
  isNewRecord?: boolean;
  newlyUnlockedAchievements?: AchievementId[];
}
