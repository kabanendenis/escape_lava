// Shared contracts of Escape Lava 3D. Owner: the lead. Everybody codes against this file; nobody else edits it.
import type * as THREE from 'three';
import type { Engine } from './engine';
import type { Physics } from './physics';
import type { Input } from './input';
import type { Assets } from './assets';
import type { AudioBus } from './audio';
import type { Save } from './save';
import type { Ui } from '../ui/ui';
import type { Fx } from '../fx/fx';

export type ModeId = 'hub' | 'tower' | 'slope' | 'arena' | 'flood' | 'dragon' | 'lab';
export type QualityTier = 'low' | 'medium' | 'high' | 'ultra';
export type Lang = 'ru' | 'en';
/** 1 Нубы · 2 Бойцы · 3 Про · 4 Чемпионы · 5 Легенды */
export type SkillLevel = 1 | 2 | 3 | 4 | 5;

/** Everything a mode needs to know to start. Also filled from the URL (?mode=tower&level=3&difficulty=5&players=2&seed=1). */
export interface ModeSetup {
  level?: number;
  difficulty?: SkillLevel;
  players?: 1 | 2;
  seed?: number;
  /** Mode-specific options: variant, allies, enemies, track, cup… */
  [key: string]: string | number | boolean | undefined;
}

/** Tuning that follows the graphics tier. Read it when building a scene; do not cache across modes. */
export interface QualitySettings {
  tier: QualityTier;
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  msaa: 0 | 2 | 4;
  bloom: boolean;
  /** 0.35..1 multiplier for particle counts. */
  particles: number;
  /** 0.5..1 multiplier for draw distance and scatter density (grass, rocks). */
  detail: number;
}

/** One camera and the part of the screen it draws to. Two of them = split screen. */
export interface View {
  camera: THREE.PerspectiveCamera;
  /** Fractions of the canvas, origin bottom-left. */
  x: number; y: number; w: number; h: number;
}

export interface ModeResult {
  mode: ModeId;
  setup: ModeSetup;
  won: boolean;
  /** Already-translated headline, e.g. «ПОБЕГ УДАЛСЯ!». */
  title: string;
  subtitle?: string;
  /** Coins earned this run. The app adds them to the save; the mode must not. */
  coins: number;
  /** 0..3, shown as crystals; best per mode+level is kept. */
  stars?: number;
  /** Already-translated rows for the result table. */
  rows?: { label: string; value: string }[];
  record?: { board: string; value: number; better: 'low' | 'high'; format: 'time' | 'meters' | 'number' };
  /** What the big “next” button starts. Omit to offer only “again” and “island”. */
  next?: { label: string; mode: ModeId; setup: ModeSetup };
}

export interface GameMode {
  readonly id: ModeId;
  /** Build everything into ctx.scene / ctx.physics. Call progress(0..1) while loading. */
  init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void>;
  /** The loading screen is gone and the player can see the game. Start the countdown here. */
  start(): void;
  /** Game rules. Runs at exactly 60 Hz, before the physics step. dt is always 1/60. */
  fixedUpdate(dt: number): void;
  /** Visuals. Runs once per drawn frame. alpha is 0..1 between the last two fixed steps. */
  update(dt: number, alpha: number): void;
  /** A nudge from the app, e.g. 'play' when the title screen is closed. */
  signal?(name: string): void;
  /** Coins picked up in a round that is still going. The app pays them when the player leaves halfway. */
  earned?(): number;
  /** Small JSON for automated checks: positions, score, phase. Exposed as window.__game.state(). */
  debugState?(): Record<string, unknown>;
  /** Remove listeners, timers, DOM and GPU objects the scene traversal cannot reach. */
  dispose(): void;
}

export type MenuKind = 'setup' | 'shop' | 'records' | 'gift' | 'help';

/** Handed to a mode by the app. scene, physics and fx are fresh for every mode and are destroyed after dispose(). */
export interface Ctx {
  engine: Engine;
  scene: THREE.Scene;
  physics: Physics;
  fx: Fx;
  input: Input;
  assets: Assets;
  audio: AudioBus;
  save: Save;
  ui: Ui;
  quality: QualitySettings;
  /** The same mode and level were on the screen just before: a retry. Fly-overs and speeches are cut to a glance. */
  again: boolean;
  /** Open an app screen over the running world (the island uses it); resolves when it is closed. Controls are off meanwhile. */
  menu(kind: MenuKind, mode?: ModeId): Promise<void>;
  /** Leave this mode and start another one (fades through the loading screen). */
  goTo(mode: ModeId, setup?: ModeSetup): void;
  /** The round is over: pays coins, stores records and shows the result screen. Call once. */
  finish(result: ModeResult): void;
}

/** What a player or a bot wants to do this fixed step. CharacterMotor and the board read this and nothing else. */
export interface MoveIntent {
  /** World-space direction on the ground plane, length 0..1. */
  x: number; z: number;
  jump: boolean;      // pressed this step
  jumpHeld: boolean;
  dash: boolean;      // pressed this step
  attack: boolean;    // pressed this step
  attackHeld: boolean;
  block: boolean;     // held
  use: boolean;       // pressed this step: item, interact
}
export const emptyIntent = (): MoveIntent => ({
  x: 0, z: 0, jump: false, jumpHeld: false, dash: false, attack: false, attackHeld: false, block: false, use: false,
});
