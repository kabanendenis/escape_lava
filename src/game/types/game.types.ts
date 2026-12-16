export enum DifficultyLevel {
  VERY_EASY = 'VERY_EASY',
  EASY = 'EASY',
  NORMAL = 'NORMAL',
  HARD = 'HARD',
  HARDCORE = 'HARDCORE',
  EXTREME = 'EXTREME',
}

export type GameMode = 'CLASSIC' | 'ENDLESS' | 'DAILY' | 'CUSTOM' | 'SLOPE' | 'RACE' | 'PVP';
export type PlatformKind = 'normal' | 'crumbling' | 'moving' | 'bouncy';
export type PowerUpKind = 'shield' | 'magnet' | 'freeze';
export type ArmorTier = 'none' | 'paper' | 'copper' | 'iron' | 'mithril' | 'obsidian';
export type WeaponKind = 'none' | 'sword' | 'axe';
export type WeaponTier =
  | 'none'
  | 'copper'
  | 'iron'
  | 'mithril'
  | 'obsidian'
  | 'axe_copper'
  | 'axe_iron'
  | 'axe_mithril'
  | 'axe_obsidian'
  | 'axe_obsidian_kb1'
  | 'axe_obsidian_kb2'
  | 'axe_obsidian_kb3';
export type SkinId =
  | 'cyber'
  | 'magma'
  | 'ninja'
  | 'astro_cat'
  | 'skeleton'
  | 'phoenix'
  | 'basslava'
  | 'basalt_guardian'
  | 'lava_surfer'
  | 'obsidian_monarch'
  | 'crater_keeper'
  | 'crater_phoenix'
  | 'abyss_champion';
export type BiomeId = 'magma' | 'fortress' | 'crystal' | 'sky';
export type AchievementId =
  | 'first_win'
  | 'untouchable'
  | 'coin_collector'
  | 'combo_master'
  | 'sky_climber'
  | 'hardcore_win'
  | 'skin_buyer'
  | 'zombie_slayer'
  | 'extreme_win'
  | 'level_creator'
  | 'slope_runner'
  | 'pvp_champion'
  | 'axe_master';

export interface SkinDefinition {
  id: SkinId;
  /** i18n keys (`skin.<id>.title|desc`); `nameRu`/`descriptionRu` stay as fallback text. */
  nameKey?: string;
  descriptionKey?: string;
  nameRu: string;
  descriptionRu: string;
  price: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  trailColor: number;
  glowColor: number;
}

export type DecorationSeason = 'evergreen' | 'winter' | 'halloween' | 'summer';
export type DecorationKind = 'hat' | 'trail' | 'garland' | 'aura';
export type DecorationId =
  | 'ember_beanie'
  | 'ember_trail'
  | 'guardian_aura'
  | 'frost_hat'
  | 'new_year_garland'
  | 'snow_trail'
  | 'winter_aura'
  | 'pumpkin_hat'
  | 'witch_garland'
  | 'ghost_trail'
  | 'phantom_aura'
  | 'beach_hat'
  | 'sun_garland'
  | 'solar_trail'
  | 'solar_aura';

export interface DecorationDefinition {
  id: DecorationId;
  season: DecorationSeason;
  kind: DecorationKind;
  /** i18n keys (`decor.<id>.title|desc`); `nameRu`/`descriptionRu` stay as fallback text. */
  nameKey: string;
  descriptionKey: string;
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
  zombie: ZombieSpawnConfig;
}

export interface ZombieSpawnConfig {
  spawnChance: number;
  armorChance: number;
  weaponChance: number;
  allowedArmors: Exclude<ArmorTier, 'none'>[];
  allowedWeapons: Exclude<WeaponTier, 'none'>[];
  speed: number;
}

export interface ArmorDefinition {
  id: ArmorTier;
  nameRu: string;
  descriptionRu: string;
  price: number;
  defense: number;
  colorHex: string;
  colorNum: number;
  trimColor: string;
  damageReduction?: number;
}

export interface WeaponDefinition {
  id: WeaponTier;
  kind: WeaponKind;
  nameRu: string;
  descriptionRu: string;
  price: number;
  damage: number;
  range: number;
  cooldownMs: number;
  colorHex: string;
  colorNum: number;
  canDeflectFireball?: boolean;
  knockback?: number;
  dropChance?: number;
  rarityRu?: string;
  trophyOnly?: boolean;
  knockbackLevel?: 1 | 2 | 3;
}

export interface LootReward {
  coins: number;
  unlockedArmor?: ArmorTier;
  unlockedWeapon?: WeaponTier;
  headlineRu: string;
  rarityRu?: string;
}

export type CustomLevelObjectType =
  | 'platform'
  | 'crumbling'
  | 'moving'
  | 'bouncy'
  | 'ladder'
  | 'portal'
  | 'coin'
  | 'heart'
  | 'powerup'
  | 'zombie'
  | 'zombie_armored'
  | 'zombie_boss';

export interface CustomLevelObject {
  type: CustomLevelObjectType;
  col: number;
  row: number;
  width?: number;
  height?: number;
}
export interface CustomLevelData {
  id: string;
  name: string;
  author: string;
  targetFloors: number;
  biome: BiomeId;
  lavaSpeed: number;
  hearts: number;
  objects: CustomLevelObject[];
  createdAt: string;
  builtin?: boolean;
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
  unlockedDecorations: DecorationId[];
  equippedDecorations: DecorationId[];
  achievements: AchievementId[];
  soundMuted: boolean;
  musicMuted: boolean;
  ghosts: Partial<Record<DifficultyLevel, GhostSample[]>>;
  tutorialShown: boolean;
  playerName?: string;
  unlockedArmors: ArmorTier[];
  selectedArmor: ArmorTier;
  armorPlates: boolean[];
  unlockedWeapons: WeaponTier[];
  selectedWeapon: WeaponTier;
  customLevels: CustomLevelData[];
}

export enum GameState {
  LOADING = 'LOADING',
  MENU = 'MENU',
  PLAYING = 'PLAYING',
  PAUSED = 'PAUSED',
  WIN = 'WIN',
  LOSE = 'LOSE',
}

export type ArenaRobotCount = 2 | 3 | 4;

export type MatchKind = 'SERVER' | 'CHAMPIONSHIP';
export type MatchGameType = 'ARENA' | 'RACE';
export type BotRank = 'NOOBS' | 'FIGHTERS' | 'PROS' | 'CHAMPIONS' | 'LEGENDS';
export type BotPersonality = 'ASSASSIN' | 'BRUISER' | 'TRICKSTER';
export type ChampionshipFormat = 'CUP' | 'CUSTOM';

export interface MatchConfig {
  matchKind: MatchKind;
  gameType: MatchGameType;
  allyCount: number; // 1..4 (includes human P1)
  enemyCount: number; // 1..4
  opponentRank: BotRank;
  /** 1 (NOOBS) .. 5 (LEGENDS); mirrors `opponentRank`, kept for slope/lobby senders. */
  aiLevel?: 1 | 2 | 3 | 4 | 5;
  championshipFormat?: ChampionshipFormat;
  round?: number; // 1-based
  totalRounds?: number;
}

export interface SeriesStanding {
  name: string;
  team: 'ALLY' | 'ENEMY';
  points: number;
  isPlayer?: boolean;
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
  customLevel?: CustomLevelData;
  returnToEditor?: boolean;
  zombiesDefeated?: number;
  lootReward?: LootReward;
  droppedAxe?: WeaponTier;
  matchPlayers?: number;
  matchPlacement?: number;
  isTwoPlayer?: boolean;
  arenaRobots?: ArenaRobotCount;
  winnerLabel?: string;
  matchConfig?: MatchConfig;
  seriesStandings?: SeriesStanding[];
  teamResultLabel?: string;
  canAdvanceRound?: boolean;
}
