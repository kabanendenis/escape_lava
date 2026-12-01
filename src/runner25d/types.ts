import { ArmorTier, SkinId, WeaponTier } from '../game/types';

export type LaneIndex = -1 | 0 | 1;

export type RunnerMode = 'endless' | 'race';

export type RunnerState = 'ready' | 'running' | 'paused' | 'gameover';

export type ObstacleKind =
  | 'barrier'
  | 'arch'
  | 'train'
  | 'moving_train'
  | 'ramp'
  | 'zombie'
  | 'crate';

export type RunnerPowerUpKind =
  | 'magnet'
  | 'shield'
  | 'jetpack'
  | 'boots'
  | 'freeze'
  | 'skateboard';

export type RunnerBiomeId = 'magma' | 'fortress' | 'crystal';

export interface RunnerBiomeTheme {
  id: RunnerBiomeId;
  nameRu: string;
  nameEn: string;
  skyTop: number;
  fogColor: number;
  ambientColor: number;
  railGlow: number;
  roadColor: number;
  cliffColor: number;
  lavaColor: number;
  accentColor: number;
}

export interface ObstacleBlueprint {
  lane: LaneIndex;
  zOffset: number;
  kind: ObstacleKind;
  length?: number;
}

export interface CoinBlueprint {
  lane: LaneIndex;
  zOffset: number;
  y: number;
}

export interface PowerUpBlueprint {
  lane: LaneIndex;
  zOffset: number;
  y: number;
  kind: RunnerPowerUpKind;
}

export interface PatternSection {
  name: string;
  length: number;
  minDistance: number;
  obstacles: ObstacleBlueprint[];
  coins: CoinBlueprint[];
  powerUps?: PowerUpBlueprint[];
}

export interface DragonBossHud {
  active: boolean;
  hp: number;
  maxHp: number;
  level: number;
  attackWarningLane: LaneIndex | null;
}

export interface RaceRacerHud {
  name: string;
  progress: number; // 0..1
  isPlayer: boolean;
  color: string;
}

export interface RaceHudState {
  active: boolean;
  placement: number;
  totalRacers: number;
  finishDistance: number;
  elapsedMs: number;
  finished: boolean;
  won: boolean;
  racers: RaceRacerHud[];
}

export interface RunnerLeaderboardEntry {
  id: string;
  name: string;
  mode: RunnerMode;
  distance: number;
  timeMs: number;
  coins: number;
  dragons: number;
  placement?: number;
  date: string;
}

export interface RunnerHudSnapshot {
  mode: RunnerMode;
  state: RunnerState;
  distance: number;
  bestDistance: number;
  coins: number;
  bankCoins: number;
  combo: number;
  zombiesSlashed: number;
  dragonsDefeated: number;
  speedKmh: number;
  armorCharges: number;
  maxArmorCharges: number;
  shieldActive: boolean;
  skateboardsLeft: number;
  skateboardActive: boolean;
  lavaGap: number;
  maxLavaGap: number;
  biome: RunnerBiomeTheme;
  activePowerUps: Array<{
    kind: RunnerPowerUpKind;
    remainingMs: number;
    durationMs: number;
  }>;
  dragon: DragonBossHud;
  race: RaceHudState;
  isNewRecord: boolean;
  skinId: SkinId;
  armorTier: ArmorTier;
  weaponTier: WeaponTier;
  soundMuted: boolean;
  musicMuted: boolean;
}

export const LANE_WIDTH = 3.1;
export const TRAIN_HEIGHT = 2.65;
export const TRAIN_DEFAULT_LENGTH = 14;
export const RAMP_LENGTH = 7.5;
export const PLAYER_Z = 0;
export const RACE_FINISH_DISTANCE = 650;
export const DRAGON_INTERVAL_DISTANCE = 500;

export const RUNNER_BIOMES: RunnerBiomeTheme[] = [
  {
    id: 'magma',
    nameRu: 'ВУЛКАНИЧЕСКИЙ КАНЬОН',
    nameEn: 'VOLCANIC CANYON',
    skyTop: 0x160712,
    fogColor: 0x260b10,
    ambientColor: 0xffa07a,
    railGlow: 0xff7a1a,
    roadColor: 0x1e2436,
    cliffColor: 0x2b161b,
    lavaColor: 0xff5a12,
    accentColor: 0xffb703,
  },
  {
    id: 'fortress',
    nameRu: 'ОБСИДИАНОВАЯ КРЕПОСТЬ',
    nameEn: 'OBSIDIAN FORTRESS',
    skyTop: 0x11061c,
    fogColor: 0x230d26,
    ambientColor: 0xd8b4fe,
    railGlow: 0xf43f5e,
    roadColor: 0x1a162b,
    cliffColor: 0x261533,
    lavaColor: 0xff3d2e,
    accentColor: 0xc084fc,
  },
  {
    id: 'crystal',
    nameRu: 'КРИСТАЛЬНАЯ БЕЗДНА',
    nameEn: 'CRYSTAL ABYSS',
    skyTop: 0x061224,
    fogColor: 0x0b1f38,
    ambientColor: 0x7dd3fc,
    railGlow: 0x38bdf8,
    roadColor: 0x13253a,
    cliffColor: 0x152c48,
    lavaColor: 0xff6b1a,
    accentColor: 0x22d3ee,
  },
];

export function getBiomeForDistance(distance: number): RunnerBiomeTheme {
  const index = Math.floor(distance / 420) % RUNNER_BIOMES.length;
  return RUNNER_BIOMES[index] ?? RUNNER_BIOMES[0];
}
