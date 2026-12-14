import Phaser from 'phaser';
import {
  ACHIEVEMENTS,
  DIFFICULTIES,
  GAME_HEIGHT,
  GAME_WIDTH,
  POWERUP,
  SCENES,
  rollVictoryAxeDrop,
  rollChampionshipTrophyDrop,
  getWeaponById,
} from '../config';
import { BOT_RANK_LEVEL, BOT_RANK_META, SLOPE_RANK_PROFILES } from '../ai';
import { soundEngine } from '../managers';
import { EffectsManager } from '../systems/EffectsManager';
import { Player } from '../entities/Player';
import { Zombie } from '../entities/Zombie';
import {
  AchievementId,
  ArmorTier,
  BotRank,
  DifficultyLevel,
  GameData,
  LootReward,
  MatchConfig,
  PowerUpKind,
  SeriesStanding,
  SkinId,
  WeaponTier,
} from '../types';
import { createCrispText } from '../ui';
import {
  addCoins,
  getSelectedArmor,
  getSelectedSkin,
  getSelectedWeapon,
  getArmorPlateBonus,
  getUnlockedArmors,
  getUnlockedWeapons,
  getPlayerName,
  unlockAchievement,
  unlockArmor,
  unlockWeapon,
} from '../utils';

export interface SlopeSceneData {
  difficulty?: DifficultyLevel;
  mode?: 'SLOPE' | 'RACE';
  isTwoPlayer?: boolean;
  botCount?: number;
  matchConfig?: MatchConfig;
  seriesStandings?: SeriesStanding[];
}

type InputState = {
  left: boolean;
  right: boolean;
  jump: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
};

type Ledge = {
  x: number;
  x2: number;
  y: number;
  tiles: number;
  kind: 'normal' | 'crumble' | 'bouncy';
};

type BotRunner = {
  name: string;
  sprite: Phaser.GameObjects.Sprite;
  tag: Phaser.GameObjects.Text;
  x: number;
  y: number;
  speed: number;
  finished: boolean;
  color: number;
  team: 'ALLY' | 'ENEMY';
  rank: BotRank;
  finishTimeMs?: number;
  /** Sprint-surge window (race-clock ms): straightaway burst or crisp-landing kick. */
  burstUntilMs: number;
  /** Race-clock ms at which this bot next rolls for a straightaway burst. */
  nextBurstCheckMs: number;
  /** Clumsy-landing slowdown window (race-clock ms) after a gap, low ranks only. */
  stumbleUntilMs: number;
  /** True while the last probe was over a gap between ledges (landing edge-detection). */
  wasOverGap: boolean;
  /** Subtle floating icon (⚡ burst / 💫 stumble) shown above the bot. */
  calloutText?: Phaser.GameObjects.Text;
};

type RaceFinishReason = 'player1' | 'player2' | 'bot' | 'lava' | 'zombie';

type RaceStandingEntry = {
  name: string;
  team: 'ALLY' | 'ENEMY';
  isPlayer?: boolean;
  x: number;
  finishTimeMs?: number;
};

const COURSE_LENGTH: Record<DifficultyLevel, number> = {
  [DifficultyLevel.VERY_EASY]: 1900,
  [DifficultyLevel.EASY]: 2800,
  [DifficultyLevel.NORMAL]: 3900,
  [DifficultyLevel.HARD]: 5100,
  [DifficultyLevel.HARDCORE]: 6400,
  [DifficultyLevel.EXTREME]: 7800,
};

const LAVA_SPEED: Record<DifficultyLevel, number> = {
  [DifficultyLevel.VERY_EASY]: 115,
  [DifficultyLevel.EASY]: 130,
  [DifficultyLevel.NORMAL]: 148,
  [DifficultyLevel.HARD]: 168,
  [DifficultyLevel.HARDCORE]: 188,
  [DifficultyLevel.EXTREME]: 205,
};

const DIFFICULTY_INDEX: Record<DifficultyLevel, number> = {
  [DifficultyLevel.VERY_EASY]: 0,
  [DifficultyLevel.EASY]: 1,
  [DifficultyLevel.NORMAL]: 2,
  [DifficultyLevel.HARD]: 3,
  [DifficultyLevel.HARDCORE]: 4,
  [DifficultyLevel.EXTREME]: 5,
};

const PLACEMENT_POINTS = [10, 7, 5, 4, 3, 2, 1, 1] as const;

// Bot rank tuning (speed / jump precision / burst / draft / rubber-band) lives
// in SLOPE_RANK_PROFILES + BOT_RANK_LEVEL/BOT_RANK_META from ../ai (5 ranks).
const ALLY_SPEED_MULTIPLIER = 0.97;

const ALLY_BOT_NAMES = ['Союзник_1', 'Бро_Лава', 'СкайРаннер'];
const ALLY_BOT_SKINS: SkinId[] = ['cyber', 'ninja', 'astro_cat'];
const ALLY_BOT_COLORS = [0x4ade80, 0x22d3ee, 0x34d399];

const ENEMY_BOT_NAMES = ['Steve_99', 'LavaKing', 'CreeperPro', 'ObsidianX'];
const ENEMY_BOT_SKINS: SkinId[] = ['magma', 'ninja', 'phoenix', 'skeleton'];
const ENEMY_BOT_COLORS = [0xfb923c, 0xf87171, 0xa855f7, 0xef4444];

export class SlopeScene extends Phaser.Scene {
  private difficulty = DifficultyLevel.EASY;
  private mode: 'SLOPE' | 'RACE' = 'SLOPE';
  private isTwoPlayer = false;
  private botCount = 0;
  private matchConfig?: MatchConfig;
  private initialSeriesStandings: SeriesStanding[] = [];
  private p1FinishTimeMs?: number;
  private p2FinishTimeMs?: number;
  private finishX = 2800;
  private worldHeight = 1750;
  private effects!: EffectsManager;
  private player1!: Player;
  private player2?: Player;
  private player1Tag!: Phaser.GameObjects.Text;
  private player2Tag?: Phaser.GameObjects.Text;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private walls!: Phaser.Physics.Arcade.StaticGroup;
  private ladders!: Phaser.Physics.Arcade.StaticGroup;
  private coins!: Phaser.Physics.Arcade.Group;
  private hearts!: Phaser.Physics.Arcade.Group;
  private powerups!: Phaser.Physics.Arcade.Group;
  private zombies!: Phaser.Physics.Arcade.Group;
  private ledges: Ledge[] = [];
  private bots: BotRunner[] = [];
  private lavaContainer!: Phaser.GameObjects.Container;
  private lavaX = -150;
  private lavaFreezeMs = 0;
  private lavaSparks?: Phaser.GameObjects.Particles.ParticleEmitter;
  private lavaEdge!: Phaser.GameObjects.TileSprite;
  private pressedCodes = new Set<string>();
  private attackWasPressed: Record<'p1' | 'p2', boolean> = { p1: false, p2: false };
  private countdownMs = 3000;
  private started = false;
  private finished = false;
  private elapsedMs = 0;
  private coinCount = 0;
  private zombiesDefeated = 0;
  private hudGraphics!: Phaser.GameObjects.Graphics;
  private heartsText!: Phaser.GameObjects.Text;
  private gearText!: Phaser.GameObjects.Text;
  private p2HeartsText?: Phaser.GameObjects.Text;
  private championshipText?: Phaser.GameObjects.Text;
  private botRankText?: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private placeText!: Phaser.GameObjects.Text;
  private countdownText!: Phaser.GameObjects.Text;
  private pauseText!: Phaser.GameObjects.Text;
  private paused = false;
  private farMountains!: Phaser.GameObjects.Graphics;
  private nearMountains!: Phaser.GameObjects.Graphics;
  private keydownHandler?: (event: KeyboardEvent) => void;
  private keyupHandler?: (event: KeyboardEvent) => void;

  constructor() {
    super({ key: SCENES.SLOPE });
  }

  init(data: SlopeSceneData): void {
    this.difficulty = data.difficulty ?? DifficultyLevel.EASY;
    this.mode = data.mode ?? 'SLOPE';
    this.isTwoPlayer = !!data.isTwoPlayer;
    this.matchConfig = data.matchConfig ? { ...data.matchConfig } : undefined;
    this.initialSeriesStandings = data.seriesStandings
      ? data.seriesStandings.map((standing) => ({ ...standing }))
      : [];
    this.p1FinishTimeMs = undefined;
    this.p2FinishTimeMs = undefined;
    if (this.matchConfig) {
      const allyBots = Phaser.Math.Clamp(
        this.matchConfig.allyCount - (this.isTwoPlayer ? 2 : 1),
        0,
        3
      );
      const enemyBots = Phaser.Math.Clamp(this.matchConfig.enemyCount, 0, 4);
      this.botCount = allyBots + enemyBots;
    } else {
      this.botCount = data.botCount ?? (this.mode === 'RACE' && !this.isTwoPlayer ? 3 : 0);
    }
    this.finishX = COURSE_LENGTH[this.difficulty];
    this.finished = false;
    this.started = false;
    this.countdownMs = 3000;
    this.elapsedMs = 0;
    this.coinCount = 0;
    this.zombiesDefeated = 0;
    this.lavaX = -150;
    this.lavaFreezeMs = 0;
    this.bots = [];
    this.ledges = [];
    this.pressedCodes.clear();
    this.attackWasPressed = { p1: false, p2: false };
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x100613);
    this.physics.world.setBounds(0, 0, this.finishX + 620, this.worldHeight);
    this.cameras.main.setBounds(0, 0, this.finishX + 620, this.worldHeight);
    this.cameras.main.scrollX = 0;
    this.cameras.main.scrollY = 0;
    this.effects = new EffectsManager(this);
    this.createBackground();
    this.createGroups();
    this.generateCourse();
    this.createPlayers();
    this.createBots();
    this.createLavaWall();
    this.createFinishGate();
    this.createHud();
    this.setupCollisions();
    this.setupInput();
    soundEngine.startMusic();
  }

  update(time: number, delta: number): void {
    if (this.paused) return;
    if (!this.started) {
      this.countdownMs -= delta;
      const count = Math.ceil(this.countdownMs / 1000);
      this.countdownText.setText(count > 0 ? String(count) : 'ВПЕРЁД!');
      if (this.countdownMs <= -450) this.countdownText.setVisible(false);
      if (this.countdownMs <= 0) {
        this.started = true;
        this.player1.setControlsEnabled(true);
        (this.player1.body as Phaser.Physics.Arcade.Body).setAllowGravity(true);
        this.player2?.setControlsEnabled(true);
        if (this.player2) (this.player2.body as Phaser.Physics.Arcade.Body).setAllowGravity(true);
        this.time.delayedCall(520, () => this.countdownText.setVisible(false));
      }
    } else if (!this.finished) {
      this.elapsedMs += delta;
      this.updatePlayerInput('p1', this.player1, delta);
      if (this.player2) this.updatePlayerInput('p2', this.player2, delta);
    }

    this.player1.update(delta);
    this.player2?.update(delta);
    this.player1.clearNearLadder();
    this.player2?.clearNearLadder();
    this.zombies.getChildren().forEach((child) => (child as Zombie).update(delta));
    this.updateCamera(delta);
    this.updateNameTags();
    this.drawParallax();
    if (this.started && !this.finished) {
      this.updateLava(delta);
      this.updateBots(delta);
      this.checkFinishers();
      this.checkPitFalls();
      this.keepPlayersTogether();
    }
    this.updateHud();
  }

  private createGroups(): void {
    this.platforms = this.physics.add.staticGroup();
    this.walls = this.physics.add.staticGroup();
    this.ladders = this.physics.add.staticGroup();
    this.coins = this.physics.add.group({ allowGravity: false, immovable: true });
    this.hearts = this.physics.add.group({ allowGravity: false, immovable: true });
    this.powerups = this.physics.add.group({ allowGravity: false, immovable: true });
    this.zombies = this.physics.add.group();
  }

  private generateCourse(): void {
    // Continuous 384px starting runway: two adjacent 6-tile platforms with zero gap.
    [
      [24, 120],
      [216, 312],
    ].forEach(([ledgeX, centerX]) => {
      const platform = this.platforms.create(
        centerX,
        304,
        'plat_magma_w6'
      ) as Phaser.Physics.Arcade.Sprite;
      platform.setData('kind', 'normal');
      platform.setData('widthPx', 192);
      platform.refreshBody();
      this.ledges.push({ x: ledgeX, x2: ledgeX + 192, y: 304, tiles: 6, kind: 'normal' });
    });

    let x = 428;
    let y = 322;
    let index = 1;
    while (x < this.finishX + 30) {
      let tiles = index <= 2 ? Phaser.Math.Between(4, 6) : Phaser.Math.Between(3, 6);
      let kind: Ledge['kind'] = 'normal';
      if (index >= 3 && index % 6 === 3) {
        kind = 'crumble';
        tiles = 3;
      }
      if (index >= 3 && index % 7 === 5) {
        kind = 'bouncy';
        tiles = 2;
      }
      const texture =
        kind === 'crumble'
          ? 'plat_crumble_w3'
          : kind === 'bouncy'
            ? 'plat_bouncy_w2'
            : `plat_${index % 3 === 1 ? 'fortress' : index % 3 === 2 ? 'crystal' : 'magma'}_w${tiles}`;
      const centerX = x + tiles * 16;
      const platform = this.platforms.create(centerX, y, texture) as Phaser.Physics.Arcade.Sprite;
      platform.setData('kind', kind);
      platform.setData('widthPx', tiles * 32);
      platform.refreshBody();
      const ledge = { x, x2: x + tiles * 32, y, tiles, kind };
      this.ledges.push(ledge);
      this.decorateLedge(ledge, index);
      if (index >= 4 && index % 5 === 2 && ledge.kind === 'normal' && ledge.tiles >= 4)
        this.createCliffWithLadder(ledge);
      const gap = index <= 2 ? Phaser.Math.Between(14, 28) : Phaser.Math.Between(20, 50);
      const drop = index <= 2 ? Phaser.Math.Between(16, 26) : Phaser.Math.Between(18, 32);
      x += tiles * 32 + gap;
      y += drop;
      if (index >= 3 && index % 6 === 4) y -= Phaser.Math.Between(8, 18);
      y = Phaser.Math.Clamp(y, 300, this.worldHeight - 300);
      index += 1;
    }

    // Guaranteed wide solid landing zone around and beyond the finish gate.
    const finishY = this.getGroundY(this.finishX);
    [
      [this.finishX - 80, this.finishX + 16],
      [this.finishX + 112, this.finishX + 208],
    ].forEach(([ledgeX, centerX]) => {
      const platform = this.platforms.create(
        centerX,
        finishY,
        'plat_magma_w6'
      ) as Phaser.Physics.Arcade.Sprite;
      platform.setData('kind', 'normal');
      platform.setData('widthPx', 192);
      platform.refreshBody();
      this.ledges.push({ x: ledgeX, x2: ledgeX + 192, y: finishY, tiles: 6, kind: 'normal' });
    });
  }

  private decorateLedge(ledge: Ledge, index: number): void {
    if (index % 2 === 0) {
      const coin = this.coins.create(
        ledge.x + 36 + (index % 3) * 22,
        ledge.y - 38,
        'coin_0'
      ) as Phaser.Physics.Arcade.Sprite;
      coin.play('coin_spin');
      coin.setData('value', 1);
    }
    if (index % 7 === 4) {
      this.hearts.create(ledge.x + ledge.tiles * 16, ledge.y - 38, 'heart_pickup');
    }
    if (index % 8 === 5) {
      const kinds = ['powerup_shield', 'powerup_magnet', 'powerup_freeze'];
      const powerup = this.powerups.create(
        ledge.x + ledge.tiles * 16,
        ledge.y - 42,
        kinds[index % 3]
      ) as Phaser.Physics.Arcade.Sprite;
      powerup.setData('kind', kinds[index % 3].replace('powerup_', ''));
    }
    const zombieSettings = DIFFICULTIES[this.difficulty].zombie;
    if (
      index > 1 &&
      ledge.tiles >= 4 &&
      ledge.kind === 'normal' &&
      Math.random() < zombieSettings.spawnChance * 1.7
    ) {
      const armored = Math.random() < zombieSettings.armorChance;
      const armed = Math.random() < zombieSettings.weaponChance;
      const armor = armored
        ? (zombieSettings.allowedArmors[
            Math.floor(Math.random() * zombieSettings.allowedArmors.length)
          ] ?? 'none')
        : 'none';
      const weapon = armed
        ? (zombieSettings.allowedWeapons[
            Math.floor(Math.random() * zombieSettings.allowedWeapons.length)
          ] ?? 'none')
        : 'none';
      const zombie = new Zombie(this, ledge.x + ledge.tiles * 16, ledge.y - 24, {
        patrolMinX: ledge.x + 14,
        patrolMaxX: ledge.x2 - 14,
        speed: zombieSettings.speed,
        armorTier: armor as ArmorTier,
        weaponTier: weapon as WeaponTier,
      });
      this.zombies.add(zombie);
    }
  }

  private createCliffWithLadder(ledge: Ledge): void {
    const wallX = ledge.x2 - 10;
    const wallHeight = 82;
    const wall = this.walls.create(
      wallX,
      ledge.y - wallHeight / 2 - 8,
      'plat_fortress_w1'
    ) as Phaser.Physics.Arcade.Sprite;
    wall.setDisplaySize(28, wallHeight);
    wall.refreshBody();
    for (let step = 0; step < 3; step++) {
      const ladder = this.ladders.create(
        wallX - 17,
        ledge.y - 16 - step * 30,
        'ladder'
      ) as Phaser.Physics.Arcade.Sprite;
      ladder.setAlpha(0.95);
      ladder.refreshBody();
    }
  }

  private createPlayers(): void {
    const hearts = DIFFICULTIES[this.difficulty].hearts;
    this.player1 = new Player(
      this,
      180,
      260,
      hearts,
      getSelectedSkin(),
      this.effects,
      getSelectedArmor(),
      getSelectedWeapon(),
      getArmorPlateBonus()
    );
    this.player1.setHorizontalBounds(28, this.finishX + 420);
    (this.player1.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
    this.player1.setControlsEnabled(false);
    this.player1Tag = createCrispText(this, 180, 212, 'ИГРОК 1', {
      fontSize: '11px',
      color: '#7dd3fc',
    })
      .setOrigin(0.5)
      .setDepth(150);
    if (this.isTwoPlayer) {
      const skin = getSelectedSkin() === 'magma' ? 'ninja' : 'magma';
      this.player2 = new Player(
        this,
        126,
        260,
        hearts,
        skin,
        this.effects,
        getSelectedArmor(),
        getSelectedWeapon(),
        getArmorPlateBonus()
      );
      this.player2.setHorizontalBounds(28, this.finishX + 420);
      (this.player2.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
      this.player2.setControlsEnabled(false);
      this.player2Tag = createCrispText(this, 126, 212, 'ИГРОК 2', {
        fontSize: '11px',
        color: '#fb923c',
      })
        .setOrigin(0.5)
        .setDepth(150);
    }
  }

  private isChampionshipCup(): boolean {
    return (
      this.matchConfig?.matchKind === 'CHAMPIONSHIP' &&
      this.matchConfig.championshipFormat === 'CUP'
    );
  }

  private getEffectiveOpponentRank(): BotRank {
    const matchConfig = this.matchConfig;
    if (!matchConfig) return 'PROS';
    if (this.isChampionshipCup()) {
      const round = matchConfig.round ?? 1;
      if (round <= 1) return 'NOOBS';
      if (round === 2) return 'PROS';
      return 'CHAMPIONS';
    }
    return matchConfig.opponentRank ?? 'PROS';
  }

  private getPlayerRacerName(): string {
    return getPlayerName().trim() || 'ИГРОК 1';
  }

  private compareFinishOrder(
    a: { x: number; finishTimeMs?: number },
    b: { x: number; finishTimeMs?: number }
  ): number {
    const aTime = a.finishTimeMs;
    const bTime = b.finishTimeMs;
    if (aTime !== undefined && bTime !== undefined) return aTime - bTime || b.x - a.x;
    if (aTime !== undefined) return -1;
    if (bTime !== undefined) return 1;
    return b.x - a.x;
  }

  private createBots(): void {
    if (this.mode !== 'RACE' || (!this.matchConfig && this.isTwoPlayer) || this.botCount <= 0)
      return;
    const allyBotCount = this.matchConfig
      ? Phaser.Math.Clamp(
          this.matchConfig.allyCount - (this.isTwoPlayer ? 2 : 1),
          0,
          3
        )
      : 0;
    const enemyBotCount = this.matchConfig
      ? Phaser.Math.Clamp(this.matchConfig.enemyCount, 0, 4)
      : Math.max(0, this.botCount);
    const totalBots = allyBotCount + enemyBotCount;
    if (totalBots <= 0) return;
    const effectiveRank = this.getEffectiveOpponentRank();
    const base = 178 + DIFFICULTY_INDEX[this.difficulty] * 7;
    const spacing = totalBots > 4 ? 20 : 32;

    // Allies race with the PROS profile, stepping up to CHAMPIONS when the
    // enemy field is LEGENDS so a top-tier lobby stays competitive.
    const allyRank: BotRank = effectiveRank === 'LEGENDS' ? 'CHAMPIONS' : 'PROS';
    type BotSpec = { team: 'ALLY' | 'ENEMY'; rank: BotRank; teamIndex: number };
    const specs: BotSpec[] = [];
    for (let index = 0; index < allyBotCount; index++)
      specs.push({ team: 'ALLY', rank: allyRank, teamIndex: index });
    for (let index = 0; index < enemyBotCount; index++)
      specs.push({ team: 'ENEMY', rank: effectiveRank, teamIndex: index });

    specs.forEach((spec, spawnIndex) => {
      const isAlly = spec.team === 'ALLY';
      const names = isAlly ? ALLY_BOT_NAMES : ENEMY_BOT_NAMES;
      const skins = isAlly ? ALLY_BOT_SKINS : ENEMY_BOT_SKINS;
      const colors = isAlly ? ALLY_BOT_COLORS : ENEMY_BOT_COLORS;
      // Safe modulo indexing: counts above the pool size reuse entries instead of
      // producing undefined names/skins/colors (the old 4+ bot crash).
      const name = names[spec.teamIndex % names.length];
      const skin = skins[spec.teamIndex % skins.length];
      const color = colors[spec.teamIndex % colors.length];
      const x = 152 - spawnIndex * spacing;
      const y = 260;
      const sprite = this.add
        .sprite(x, y, `skin_${skin}_idle_0`)
        .setDepth(96)
        .play(`skin_${skin}_run`);
      const tag = createCrispText(this, x, y - 48, name, {
        fontSize: '10px',
        color: isAlly ? '#bbf7d0' : '#e0f2fe',
      })
        .setOrigin(0.5)
        .setDepth(150);
      // Subtle tactical callout (⚡ burst surge / 💫 clumsy landing), hidden
      // until updateBots drives it — kept just above the name tag.
      const calloutText = createCrispText(this, x, y - 72, '⚡', {
        fontSize: '13px',
        color: '#ffd166',
      })
        .setOrigin(0.5)
        .setDepth(151)
        .setVisible(false);
      const speedMultiplier =
        SLOPE_RANK_PROFILES[spec.rank].speedMult * (isAlly ? ALLY_SPEED_MULTIPLIER : 1);
      this.bots.push({
        name,
        sprite,
        tag,
        x,
        y,
        speed: (base + spec.teamIndex * 5 + Phaser.Math.Between(-7, 8)) * speedMultiplier,
        finished: false,
        color,
        team: spec.team,
        rank: spec.rank,
        finishTimeMs: undefined,
        burstUntilMs: 0,
        nextBurstCheckMs: Phaser.Math.Between(1800, 2800),
        stumbleUntilMs: 0,
        wasOverGap: false,
        calloutText,
      });
    });
  }

  private createLavaWall(): void {
    const color = DIFFICULTIES[this.difficulty].lavaColor;
    this.lavaContainer = this.add.container(this.lavaX, 0).setDepth(92);
    const body = this.add.rectangle(-5100, 900, 5100, 2100, color, 0.95).setOrigin(0, 0.5);
    this.lavaEdge = this.add.tileSprite(-32, 900, 64, 1900, 'lava_wall_edge').setAlpha(0.98);
    const edge = this.lavaEdge;
    const glow = this.add
      .tileSprite(-4, 900, 64, 1900, 'lava_wall_edge')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.42);
    const haze = this.add
      .image(72, 900, 'lava_haze_normal')
      .setDisplaySize(150, 1900)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.48);
    this.lavaContainer.add([body, edge, glow, haze]);
    this.lavaSparks = this.add.particles(0, 0, 'particle_glow', {
      x: { min: -12, max: 14 },
      y: { min: 120, max: this.worldHeight },
      speedX: { min: 30, max: 120 },
      speedY: { min: -90, max: -25 },
      scale: { start: 0.18, end: 0 },
      alpha: { start: 0.75, end: 0 },
      lifespan: { min: 500, max: 1100 },
      frequency: 70,
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
    });
    this.lavaSparks.setDepth(94);
  }

  private createFinishGate(): void {
    const groundY = this.getGroundY(this.finishX) - 22;
    this.add
      .image(this.finishX, groundY - 54, 'finish_gate')
      .setDepth(80)
      .setScale(1.25);
    createCrispText(this, this.finishX, groundY - 122, 'ФИНИШ', {
      fontSize: '17px',
      color: '#ffd166',
    })
      .setOrigin(0.5)
      .setDepth(120);
  }

  private setupCollisions(): void {
    this.platforms.getChildren().forEach((platform) => {
      const body = (platform as Phaser.Physics.Arcade.Sprite)
        .body as Phaser.Physics.Arcade.StaticBody;
      body.checkCollision.left = false;
      body.checkCollision.right = false;
      body.checkCollision.down = false;
    });
    const players = [this.player1, ...(this.player2 ? [this.player2] : [])];
    players.forEach((player) => {
      this.physics.add.collider(
        player,
        this.platforms,
        (_a, b) => this.handlePlatformTouch(player, b as Phaser.Physics.Arcade.Sprite),
        (playerObj, platObj) => {
          const p = playerObj as Player;
          const pb = p.body as Phaser.Physics.Arcade.Body;
          const sb = (platObj as Phaser.Physics.Arcade.Sprite)
            .body as Phaser.Physics.Arcade.StaticBody;
          if (!pb.allowGravity || pb.velocity.y < 0) return false;
          const previousBottom = pb.prev.y + pb.height;
          return previousBottom <= sb.top + 18 || pb.top < sb.top;
        }
      );
      this.physics.add.collider(player, this.walls);
      this.physics.add.overlap(player, this.ladders, (_a, ladder) => {
        player.setNearLadder(ladder as Phaser.Physics.Arcade.Sprite);
      });
      this.physics.add.overlap(player, this.coins, (_a, coin) => {
        coin.destroy();
        this.coinCount += 1;
        this.effects.spawnPickupBurst(player.x, player.y - 12, 0xffd166, 7);
        soundEngine.playCoin();
      });
      this.physics.add.overlap(player, this.hearts, (_a, heart) => {
        heart.destroy();
        player.heal(1);
        this.effects.spawnPickupBurst(player.x, player.y - 12, 0xfb7185, 8);
        soundEngine.playHeart();
      });
      this.physics.add.overlap(player, this.powerups, (_a, item) => {
        const kind = (item as Phaser.Physics.Arcade.Sprite).getData('kind') as string;
        item.destroy();
        if (kind === 'shield') player.grantShield();
        else if (kind === 'magnet') player.grantMagnet(POWERUP.MAGNET_DURATION_MS);
        else this.lavaFreezeMs = POWERUP.FREEZE_DURATION_MS;
        this.effects.spawnPickupBurst(player.x, player.y - 12, 0x67e8f9, 10);
        soundEngine.playPowerUp(kind as PowerUpKind);
      });
      this.physics.add.overlap(player, this.zombies, (_a, zombie) =>
        this.handleZombieTouch(player, zombie as Zombie)
      );
    });
  }

  private setupInput(): void {
    this.keydownHandler = (event: KeyboardEvent) => {
      const active = document.activeElement?.tagName;
      if (active === 'INPUT' || active === 'TEXTAREA') return;
      this.pressedCodes.add(event.code);
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code))
        event.preventDefault();
      if (event.code === 'KeyR') this.scene.restart(this.getRestartData());
      if (event.code === 'KeyP' || event.code === 'Escape') this.togglePause();
    };
    this.keyupHandler = (event: KeyboardEvent) => this.pressedCodes.delete(event.code);
    window.addEventListener('keydown', this.keydownHandler);
    window.addEventListener('keyup', this.keyupHandler);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.keydownHandler) window.removeEventListener('keydown', this.keydownHandler);
      if (this.keyupHandler) window.removeEventListener('keyup', this.keyupHandler);
    });
  }

  private updatePlayerInput(which: 'p1' | 'p2', player: Player, _delta: number): void {
    const codes = this.pressedCodes;
    const input: InputState =
      which === 'p1'
        ? {
            left: codes.has('KeyA') || (!this.isTwoPlayer && codes.has('ArrowLeft')),
            right: codes.has('KeyD') || (!this.isTwoPlayer && codes.has('ArrowRight')),
            jump:
              codes.has('KeyW') ||
              (!this.isTwoPlayer && (codes.has('ArrowUp') || codes.has('Space'))),
            up: codes.has('KeyW') || (!this.isTwoPlayer && codes.has('ArrowUp')),
            down: codes.has('KeyS') || (!this.isTwoPlayer && codes.has('ArrowDown')),
            attack:
              codes.has('KeyF') ||
              codes.has('KeyE') ||
              codes.has('KeyX') ||
              (!this.isTwoPlayer && (codes.has('ShiftLeft') || codes.has('ShiftRight'))),
          }
        : {
            left: codes.has('ArrowLeft'),
            right: codes.has('ArrowRight'),
            jump: codes.has('ArrowUp'),
            up: codes.has('ArrowUp'),
            down: codes.has('ArrowDown'),
            attack: codes.has('Enter') || codes.has('ShiftRight') || codes.has('Slash'),
          };
    player.handleInput(input);
    if (input.attack && !this.attackWasPressed[which]) this.tryAttack(player);
    this.attackWasPressed[which] = input.attack;
  }

  private tryAttack(player: Player): void {
    const slash = player.tryAttack();
    if (!slash) return;
    for (const child of this.zombies.getChildren()) {
      const zombie = child as Zombie;
      if (
        !zombie.active ||
        Math.abs(zombie.x - slash.x) > slash.range * 0.65 ||
        Math.abs(zombie.y - slash.y) > 48
      )
        continue;
      const result = zombie.takeHit(slash.damage, slash.facing * (slash.knockback / 12));
      if (result.killed) this.onZombieKilled(zombie);
      else if (slash.isCrit)
        this.effects.spawnFloatingText(
          zombie.x,
          zombie.y - 24,
          `КРИТ! -${slash.damage}`,
          '#ff6b1a',
          20
        );
      else
        this.effects.spawnFloatingText(zombie.x, zombie.y - 24, `-${slash.damage}`, '#fbbf24', 16);
    }
  }

  private handlePlatformTouch(player: Player, platform: Phaser.Physics.Arcade.Sprite): void {
    const body = player.body as Phaser.Physics.Arcade.Body;
    const platformBody = platform.body as Phaser.Physics.Arcade.StaticBody;
    const fromAbove = body.velocity.y >= 0 && body.bottom <= platformBody.top + 16;
    if (!fromAbove) return;
    const kind = platform.getData('kind') as string;
    if (kind === 'bouncy') player.bounce();
    if (kind === 'crumble' && !platform.getData('breaking')) {
      platform.setData('breaking', true);
      this.tweens.add({
        targets: platform,
        x: platform.x + 2,
        duration: 42,
        yoyo: true,
        repeat: 5,
      });
      this.time.delayedCall(330, () => {
        if (!platform.active) return;
        this.effects.spawnCrumbleDebris(
          platform.x,
          platform.y,
          platform.getData('widthPx') as number
        );
        platform.disableBody(true, true);
      });
    }
  }

  private handleZombieTouch(player: Player, zombie: Zombie): void {
    if (!zombie.active || this.finished) return;
    const playerBody = player.body as Phaser.Physics.Arcade.Body;
    const zombieBody = zombie.body as Phaser.Physics.Arcade.Body;
    if (playerBody.velocity.y > 40 && playerBody.y + playerBody.height <= zombieBody.y + 24) {
      player.stompBounce();
      soundEngine.playZombieStomp();
      const result = zombie.takeHit(1, 0);
      if (result.killed) this.onZombieKilled(zombie);
      return;
    }
    zombie.triggerAttackAnimation(player.x);
    const outcome = player.takeDamage(zombie.getContactDamage());
    if (outcome !== 'ignored') {
      playerBody.setVelocity(player.x < zombie.x ? -230 : 260, -260);
      this.effects.flashDamage();
      soundEngine.playHurt();
    }
    if (player.getHealth() <= 0) this.handlePlayerDefeated(player, 'zombie');
  }

  private onZombieKilled(zombie: Zombie): void {
    this.zombiesDefeated += 1;
    const reward = zombie.getCoinReward();
    this.coinCount += reward;
    this.effects.spawnZombieDefeat(zombie.x, zombie.y, 0x4ade80);
    this.effects.spawnFloatingText(zombie.x, zombie.y - 22, `+${reward} 🪙`, '#4ade80', 17);
    soundEngine.playZombieDefeat();
    zombie.destroy();
  }

  private updateLava(delta: number): void {
    if (this.lavaFreezeMs > 0) this.lavaFreezeMs = Math.max(0, this.lavaFreezeMs - delta);
    else {
      const leaderX = Math.max(
        this.player1.x,
        this.player2?.x ?? 0,
        ...this.bots.map((bot) => bot.x)
      );
      const gap = leaderX - this.lavaX;
      const rubberBand = Phaser.Math.Clamp((gap - 720) / 34, -18, 34);
      this.lavaX += ((LAVA_SPEED[this.difficulty] + rubberBand) * delta) / 1000;
    }
    this.lavaEdge.tilePositionY -= delta * 0.045;
    this.lavaContainer.x = this.lavaX;
    this.lavaContainer.alpha = this.lavaFreezeMs > 0 ? 0.68 : 1;
    this.lavaSparks?.setPosition(this.lavaX, 0);
    [this.player1, ...(this.player2 ? [this.player2] : [])].forEach((player) => {
      player.setLavaProximity(Phaser.Math.Clamp(1 - (player.x - this.lavaX) / 620, 0, 1));
      if (player.x - 12 < this.lavaX && !player.isDead()) {
        const outcome = player.takeDamage(DIFFICULTIES[this.difficulty].damagePerHit);
        if (outcome !== 'ignored') {
          player.ignite(900);
          const body = player.body as Phaser.Physics.Arcade.Body;
          body.setVelocity(430, -390);
          this.effects.flashDamage();
          soundEngine.playHurt();
        }
        if (player.getHealth() <= 0) this.handlePlayerDefeated(player);
      }
    });
  }

  private updateBots(delta: number): void {
    const isChampionship = this.matchConfig?.matchKind === 'CHAMPIONSHIP';
    const nowMs = this.elapsedMs;
    this.bots.forEach((bot, index) => {
      if (bot.finished) {
        bot.calloutText?.setVisible(false);
        return;
      }
      const profile = SLOPE_RANK_PROFILES[bot.rank];
      const level = BOT_RANK_LEVEL[bot.rank];
      const meta = BOT_RANK_META[bot.rank];

      // Fair rubber-banding, scaled by the rank profile (NOOBS stay gentle)
      // and kept low in Championship races so rank and skill shine.
      const championshipFactor = isChampionship ? 0.3 : 1;
      const pressure =
        Phaser.Math.Clamp((this.player1.x - bot.x) / 900, -0.08, 0.12) *
        profile.rubberBandScale *
        championshipFactor;
      let speedFactor = 1 + pressure;

      // Pre-move ledge probe: decides whether a burst roll is allowed this tick.
      const preProbeX = bot.x + 12;
      const preCurrent = this.ledges.find(
        (ledge) => preProbeX >= ledge.x && preProbeX <= ledge.x2
      );

      // Timed straightaway burst: every ~1.8–2.8s a bot on a solid (normal)
      // ledge rolls profile.burstChance for a ~900ms +14% sprint surge.
      if (nowMs >= bot.nextBurstCheckMs) {
        bot.nextBurstCheckMs = nowMs + Phaser.Math.Between(1800, 2800);
        const onSolidLedge = Boolean(preCurrent && preCurrent.kind === 'normal');
        if (
          onSolidLedge &&
          nowMs >= bot.stumbleUntilMs &&
          Math.random() < profile.burstChance
        ) {
          bot.burstUntilMs = nowMs + 900;
        }
      }
      if (nowMs < bot.burstUntilMs && nowMs >= bot.stumbleUntilMs) speedFactor *= 1.14;

      // Slipstream / drafting (PROS+): trailing 40–170px behind any racer
      // ahead earns a draft boost proportional to profile.draftBonus
      // (PROS +4%, CHAMPIONS +7.2%, LEGENDS +10.4%) to catch up and overtake.
      if (level >= 3 && profile.draftBonus > 0) {
        const racerXsAhead = [
          this.player1.x,
          ...(this.player2 ? [this.player2.x] : []),
          ...this.bots.filter((other) => other !== bot && !other.finished).map((other) => other.x),
        ];
        const drafting = racerXsAhead.some((racerX) => {
          const gapAhead = racerX - bot.x;
          return gapAhead >= 40 && gapAhead <= 170;
        });
        if (drafting) speedFactor *= 1 + profile.draftBonus * 0.08;
      }

      // Lava surge reflex (FIGHTERS+): lava closing in behind pushes the bot
      // harder, up to +12% at point-blank range. Caution radius extends the
      // rank's arena lavaCautionPx into slope (horizontal) terms.
      if (level >= 2) {
        const lavaGap = bot.x - this.lavaX;
        const cautionPx = meta.lavaCautionPx + 160;
        if (lavaGap >= 0 && lavaGap < cautionPx) {
          const urgency = 1 - lavaGap / cautionPx;
          speedFactor *= 1 + urgency * 0.12;
        }
      }

      // Clumsy landing slowdown (see gap landing below) cuts speed to 60%.
      if (nowMs < bot.stumbleUntilMs) speedFactor *= 0.6;

      bot.x += bot.speed * speedFactor * (delta / 1000);
      const probeX = bot.x + 12;
      const current = this.ledges.find((ledge) => probeX >= ledge.x && probeX <= ledge.x2);

      // Gap-jump precision: edge-detect the landing (was over a gap, now on a
      // ledge again). Low tiers occasionally land clumsily — a small chance
      // scaled by (1 - jumpPrecision), ~12.6% NOOBS / ~7.3% FIGHTERS — for a
      // ~300ms stumble, while CHAMPIONS/LEGENDS clear gaps crisply (rolled
      // against jumpPrecision) and bank a brief +14% momentum kick.
      if (bot.wasOverGap && current) {
        if (level <= 2 && Math.random() < (1 - profile.jumpPrecision) * 0.28) {
          bot.stumbleUntilMs = nowMs + 300;
        } else if (level >= 4 && Math.random() < profile.jumpPrecision) {
          bot.burstUntilMs = Math.max(bot.burstUntilMs, nowMs + 380);
        }
      }
      bot.wasOverGap = !current;
      let targetY: number;
      if (current) {
        targetY =
          current.y -
          25 -
          Math.max(0, Math.sin(this.time.now / 190 + index)) * (current.kind === 'bouncy' ? 22 : 5);
      } else {
        const nextIndex = this.ledges.findIndex((ledge) => ledge.x > probeX);
        const next = this.ledges[nextIndex];
        const previous = nextIndex > 0 ? this.ledges[nextIndex - 1] : undefined;
        if (next && previous) {
          const gapWidth = Math.max(1, next.x - previous.x2);
          const t = Phaser.Math.Clamp((probeX - previous.x2) / gapWidth, 0, 1);
          const baseY = Phaser.Math.Linear(previous.y, next.y, t);
          targetY = baseY - 25 - Math.sin(t * Math.PI) * 58;
        } else {
          targetY = this.getGroundY(probeX) - 25;
        }
      }
      bot.y += (targetY - bot.y) * Math.min(1, delta / 90);
      bot.sprite.setPosition(bot.x, bot.y);
      bot.tag.setPosition(bot.x, bot.y - 48);
      this.updateBotCallout(bot, nowMs);
      if (bot.x >= this.finishX && bot.finishTimeMs === undefined) {
        // Record the real finish time; do NOT abort the whole race just
        // because one bot crossed the line first.
        bot.finished = true;
        bot.finishTimeMs = this.elapsedMs;
      }
    });
  }

  /** Floating tactical icon: ⚡ while bursting/kicking, 💫 while stumbling. */
  private updateBotCallout(bot: BotRunner, nowMs: number): void {
    const callout = bot.calloutText;
    if (!callout) return;
    const label =
      nowMs < bot.stumbleUntilMs ? '💫' : nowMs < bot.burstUntilMs ? '⚡' : undefined;
    if (!label) {
      callout.setVisible(false);
      return;
    }
    if (callout.text !== label) callout.setText(label);
    callout.setVisible(true).setPosition(bot.x, bot.y - 72).setAlpha(0.95);
  }

  private checkFinishers(): void {
    if (this.mode === 'SLOPE') {
      // Solo slope keeps its original behaviour: first human finisher ends it.
      if (this.p1FinishTimeMs === undefined && this.player1.x >= this.finishX) {
        this.p1FinishTimeMs = this.elapsedMs;
        this.finishRace('player1');
      } else if (
        this.player2 &&
        this.p2FinishTimeMs === undefined &&
        this.player2.x >= this.finishX
      ) {
        this.p2FinishTimeMs = this.elapsedMs;
        this.finishRace('player2');
      }
      return;
    }
    // RACE: record human finish times; the race ends cleanly once P1
    // finishes (P1 death is handled in handlePlayerDefeated). Bots and P2
    // crossing earlier only record their times, they never abort the race.
    if (
      this.player2 &&
      this.p2FinishTimeMs === undefined &&
      this.player2.x >= this.finishX
    ) {
      this.p2FinishTimeMs = this.elapsedMs;
    }
    if (this.p1FinishTimeMs === undefined && this.player1.x >= this.finishX) {
      this.p1FinishTimeMs = this.elapsedMs;
      this.finishRace('player1');
    }
  }

  private checkPitFalls(): void {
    [this.player1, ...(this.player2 ? [this.player2] : [])].forEach((player) => {
      const localGroundY = this.getGroundY(player.x);
      const threshold = Math.min(this.worldHeight - 80, localGroundY + 210);
      if (player.y < threshold || player.isDead()) return;
      this.effects.spawnPickupBurst(player.x, player.y - 10, 0xff6b1a, 14);
      this.effects.flashDamage();
      soundEngine.playHurt();
      player.takeDamage(1);
      player.ignite(750);
      if (player.getHealth() <= 0) {
        this.handlePlayerDefeated(player, 'lava');
      } else {
        const safe = this.findSafeLedgeAhead(Math.max(player.x - 40, this.lavaX + 140));
        player.teleport(safe.x + Math.min(48, (safe.x2 - safe.x) / 2), safe.y - 54);
        (player.body as Phaser.Physics.Arcade.Body).setVelocityY(-220);
      }
    });
  }

  private keepPlayersTogether(): void {
    if (!this.player2 || this.finished) return;
    const leader = this.player1.x >= this.player2.x ? this.player1 : this.player2;
    const trailing = leader === this.player1 ? this.player2 : this.player1;
    if (leader.x - trailing.x > 440) {
      if (trailing.x < this.lavaX + 30) {
        trailing.ignite(900);
        this.handlePlayerDefeated(trailing, 'lava');
      } else {
        const ledge = this.findSafeLedgeAhead(leader.x - 150);
        trailing.teleport(ledge.x + 28, ledge.y - 58);
      }
    }
  }

  private handlePlayerDefeated(player: Player, cause: 'lava' | 'zombie' = 'lava'): void {
    if (!player.isDead()) player.playDeathAnimation(cause);
    if (player === this.player1) {
      // SLOPE keeps its original 2P semantics; in RACE, P1 death ends the
      // race cleanly and final order comes from recorded finish times / x.
      this.finishRace(this.mode === 'SLOPE' && this.player2 ? 'player2' : cause);
    } else if (this.mode === 'SLOPE') {
      this.finishRace('player1');
    }
    // RACE + P2 death: P1 is still racing, so the race continues until
    // P1 finishes or dies; P2 keeps an unfinished estimated placement.
  }

  private togglePause(): void {
    if (this.finished) return;
    this.paused = !this.paused;
    soundEngine.setPaused(this.paused);
    if (this.paused) {
      this.physics.pause();
      this.player1.setControlsEnabled(false);
      this.player2?.setControlsEnabled(false);
      this.pauseText.setVisible(true);
    } else {
      this.physics.resume();
      if (this.started) {
        this.player1.setControlsEnabled(true);
        this.player2?.setControlsEnabled(true);
      }
      this.pauseText.setVisible(false);
    }
  }

  private finishRace(reason: RaceFinishReason, botName?: string): void {
    if (this.finished) return;
    this.finished = true;
    soundEngine.stopMusic();
    this.player1.setControlsEnabled(false);
    this.player2?.setControlsEnabled(false);
    this.time.delayedCall(850, () =>
      this.scene.start(SCENES.RESULT, this.buildResultData(reason, botName))
    );
  }

  private buildResultData(reason: RaceFinishReason, botName?: string): GameData {
    const matchConfig = this.matchConfig;
    const isChampionship = matchConfig?.matchKind === 'CHAMPIONSHIP';
    const isCup = isChampionship && matchConfig?.championshipFormat === 'CUP';
    const round = matchConfig?.round ?? 1;
    const totalRounds = matchConfig?.totalRounds ?? (isCup ? 3 : 1);
    const isCupFinal = isCup && round >= totalRounds;
    const allyCount = matchConfig?.allyCount ?? 1;
    const enemyCount =
      matchConfig?.enemyCount ?? this.bots.filter((bot) => bot.team === 'ENEMY').length;
    const isTeamRace = !!matchConfig && (allyCount > 1 || enemyCount > 1);
    const effectiveRank = this.getEffectiveOpponentRank();
    const rankLevel = BOT_RANK_LEVEL[effectiveRank];

    // Final order: finished racers first by ascending finish time, then
    // unfinished racers by descending x (estimated from distance remaining).
    const racers: RaceStandingEntry[] = [
      {
        name: this.getPlayerRacerName(),
        team: 'ALLY' as const,
        isPlayer: true,
        x: this.player1.x,
        finishTimeMs: this.p1FinishTimeMs,
      },
      ...(this.player2
        ? [
            {
              name: 'ИГРОК 2',
              team: 'ALLY' as const,
              x: this.player2.x,
              finishTimeMs: this.p2FinishTimeMs,
            },
          ]
        : []),
      ...this.bots.map((bot) => ({
        name: bot.name,
        team: bot.team,
        x: bot.x,
        finishTimeMs: bot.finishTimeMs,
      })),
    ].sort((a, b) => this.compareFinishOrder(a, b));

    const placement = Math.max(1, racers.findIndex((racer) => racer.isPlayer) + 1);
    const topRacer = racers[0];
    const allyWonRace = topRacer?.team === 'ALLY';
    const allyRacePoints = racers.reduce(
      (sum, racer, index) => sum + (racer.team === 'ALLY' ? (PLACEMENT_POINTS[index] ?? 1) : 0),
      0
    );
    const enemyRacePoints = racers.reduce(
      (sum, racer, index) => sum + (racer.team === 'ENEMY' ? (PLACEMENT_POINTS[index] ?? 1) : 0),
      0
    );

    // Series standings: CUP carries points across rounds (matched by
    // name + team); single-race team matches build standings from this race.
    let seriesStandings: SeriesStanding[] | undefined;
    if (this.mode === 'RACE' && matchConfig) {
      if (isCup) {
        const merged: SeriesStanding[] = this.initialSeriesStandings.map((standing) => ({
          ...standing,
        }));
        racers.forEach((racer, index) => {
          const points = PLACEMENT_POINTS[index] ?? 1;
          const existing =
            merged.find((standing) => standing.name === racer.name && standing.team === racer.team) ??
            (racer.isPlayer
              ? merged.find((standing) => standing.team === racer.team && standing.isPlayer)
              : undefined);
          if (existing) {
            existing.points += points;
            if (racer.isPlayer) existing.isPlayer = true;
          } else {
            merged.push({
              name: racer.name,
              team: racer.team,
              points,
              ...(racer.isPlayer ? { isPlayer: true } : {}),
            });
          }
        });
        merged.sort((a, b) => b.points - a.points);
        seriesStandings = merged;
      } else {
        seriesStandings = racers
          .map((racer, index) => ({
            name: racer.name,
            team: racer.team,
            points: PLACEMENT_POINTS[index] ?? 1,
            ...(racer.isPlayer ? { isPlayer: true } : {}),
          }))
          .sort((a, b) => b.points - a.points);
      }
    }
    const allyTotalPoints = seriesStandings
      ? seriesStandings
          .filter((standing) => standing.team === 'ALLY')
          .reduce((sum, standing) => sum + standing.points, 0)
      : allyRacePoints;
    const enemyTotalPoints = seriesStandings
      ? seriesStandings
          .filter((standing) => standing.team === 'ENEMY')
          .reduce((sum, standing) => sum + standing.points, 0)
      : enemyRacePoints;
    // Cup winner: highest total team points in team races; in a solo-player
    // race against the field, the player must top the individual standings.
    let cupAllyWon = false;
    if (isCupFinal) {
      cupAllyWon =
        allyCount > 1
          ? allyTotalPoints > enemyTotalPoints
          : seriesStandings?.[0]?.isPlayer === true;
    }
    const isCupFinalWin = isCupFinal && cupAllyWon;
    const canAdvanceRound = isCup ? !isCupFinal : undefined;

    const p1DeadBeforeFinish = this.p1FinishTimeMs === undefined && this.player1.isDead();
    let won: boolean;
    if (this.mode === 'SLOPE') won = reason === 'player1';
    else if (isCupFinal) won = cupAllyWon;
    else if (matchConfig)
      won = allyWonRace && !(p1DeadBeforeFinish && topRacer?.isPlayer === true);
    else won = placement === 1 && this.p1FinishTimeMs !== undefined;

    let winnerLabel: string;
    if (this.mode === 'SLOPE' && reason === 'zombie') winnerLabel = 'ЗОМБИ';
    else if (this.mode === 'SLOPE' && reason === 'lava') winnerLabel = 'ЛАВА';
    else if (this.mode === 'SLOPE' && reason === 'player2') winnerLabel = 'ИГРОК 2';
    else if (this.mode === 'SLOPE' && reason === 'player1') winnerLabel = 'ИГРОК 1';
    else if (!topRacer) winnerLabel = botName ?? '—';
    else if (topRacer.isPlayer) winnerLabel = 'ИГРОК 1';
    else winnerLabel = topRacer.name;

    let teamResultLabel: string | undefined;
    if (matchConfig && isTeamRace && this.mode === 'RACE') {
      if (isCupFinal)
        teamResultLabel = `🏆 Итог кубка • Союзники ${allyTotalPoints} — ${enemyTotalPoints} Враги`;
      else if (isCup)
        teamResultLabel = `🏆 Гонка ${round}/${totalRounds} • Союзники ${allyRacePoints} — ${enemyRacePoints} Враги`;
      else teamResultLabel = `Союзники ${allyRacePoints} — ${enemyRacePoints} Враги`;
    }

    const newlyUnlockedAchievements: AchievementId[] = [];
    if (won && this.mode === 'SLOPE' && unlockAchievement('slope_runner')) {
      const achievement = ACHIEVEMENTS.find((item) => item.id === 'slope_runner');
      if (achievement) addCoins(achievement.rewardCoins);
      newlyUnlockedAchievements.push('slope_runner');
    }
    const celebrateAxeDrop = (): void => {
      if (unlockAchievement('axe_master')) {
        addCoins(30);
        newlyUnlockedAchievements.push('axe_master');
      }
      soundEngine.playLootChest();
    };

    let lootReward: LootReward | undefined;
    let droppedAxe: WeaponTier | undefined;
    let bonusCoins = 0;
    if (this.mode === 'RACE' && !matchConfig) {
      // Legacy RACE without MatchConfig: preserved chest/armor rewards.
      if (won) {
        const axe = rollVictoryAxeDrop(this.difficulty, getUnlockedWeapons(), 1.5);
        if (axe) {
          unlockWeapon(axe.id);
          droppedAxe = axe.id;
          celebrateAxeDrop();
        }
        bonusCoins = Phaser.Math.Between(35, 65);
        const armorOrder: ArmorTier[] = ['paper', 'copper', 'iron'];
        const owned = getUnlockedArmors();
        const nextArmor = armorOrder.find((armor) => !owned.includes(armor));
        if (nextArmor) {
          unlockArmor(nextArmor);
          lootReward = {
            coins: bonusCoins,
            unlockedArmor: nextArmor,
            unlockedWeapon: droppedAxe,
            headlineRu: 'ГОНОЧНЫЙ СУНДУК!',
            rarityRu: droppedAxe ? 'Оружейная редкость' : 'Броневой приз',
          };
        } else {
          bonusCoins += 30;
          lootReward = {
            coins: bonusCoins,
            unlockedWeapon: droppedAxe,
            headlineRu: 'ГОНОЧНЫЙ СУНДУК!',
            rarityRu: 'Монетный джекпот',
          };
        }
        soundEngine.playLootChest();
      }
    } else if (this.mode === 'RACE' && matchConfig?.matchKind === 'SERVER') {
      if (won) {
        // Server win stays strictly within 45–100 coins at every rank.
        bonusCoins = Phaser.Math.Clamp(
          45 +
            (rankLevel - 1) * 15 +
            Math.max(0, enemyCount - 1) * 10 +
            Phaser.Math.Between(0, 10),
          45,
          100
        );
        const axe = rollVictoryAxeDrop(this.difficulty, getUnlockedWeapons(), 1.5);
        if (axe) {
          unlockWeapon(axe.id);
          droppedAxe = axe.id;
          celebrateAxeDrop();
        }
        lootReward = {
          coins: bonusCoins,
          unlockedWeapon: droppedAxe,
          headlineRu: 'ГОНОЧНЫЙ СУНДУК!',
          rarityRu: droppedAxe
            ? (getWeaponById(droppedAxe).rarityRu ?? 'Боевой топор')
            : 'Монетный бонус',
        };
        if (!droppedAxe) soundEngine.playLootChest();
      }
    } else if (this.mode === 'RACE' && matchConfig?.matchKind === 'CHAMPIONSHIP') {
      if (isCup && !isCupFinal) {
        bonusCoins = Phaser.Math.Clamp(
          50 + (PLACEMENT_POINTS[placement - 1] ?? 1) * 12,
          60,
          180
        );
        lootReward = {
          coins: bonusCoins,
          headlineRu: `🏆 ЧЕМПИОНАТ • ГОНКА ${round}/${totalRounds}`,
          rarityRu: 'Гонка чемпионата',
        };
      } else if (won) {
        // Championship (cup final / custom) win stays within 200–1000 coins.
        // LEGENDS (level 5) always lands in the upper end: even with no extra
        // enemies the floor is 200 + 4*120 + placement + final/custom bonus
        // = 740+ coins, before any enemy-count or random top-up (capped 1000).
        bonusCoins = Phaser.Math.Clamp(
          200 +
            (rankLevel - 1) * 120 +
            Math.max(0, enemyCount - 1) * 50 +
            (PLACEMENT_POINTS[placement - 1] ?? 1) * 10 +
            (isCupFinal ? 100 : 50) +
            Phaser.Math.Between(0, 30),
          200,
          1000
        );
        // Mythic trophy roll: guaranteed-path on a cup-final win, and also
        // granted to a LEGENDS-rank championship win (still only drops an
        // unowned trophy axe, per rollChampionshipTrophyDrop).
        const trophy = rollChampionshipTrophyDrop(
          getUnlockedWeapons(),
          isCupFinalWin || effectiveRank === 'LEGENDS'
        );
        if (trophy) {
          unlockWeapon(trophy.id);
          droppedAxe = trophy.id;
          celebrateAxeDrop();
          lootReward = {
            coins: bonusCoins,
            unlockedWeapon: trophy.id,
            headlineRu: 'ТРОФЕЙ ЧЕМПИОНАТА!',
            rarityRu: 'Мифический',
          };
        } else {
          lootReward = {
            coins: bonusCoins,
            headlineRu: isCupFinal ? '🏆 ПОБЕДА В КУБКЕ!' : '🏆 ЧЕМПИОНАТ!',
            rarityRu: 'Чемпионат',
          };
        }
      }
      // Lost championship final / custom race: 0 bonus coins, no trophy.
    } else if (this.mode === 'SLOPE' && won) {
      const axe = rollVictoryAxeDrop(this.difficulty, getUnlockedWeapons(), 1);
      if (axe) {
        unlockWeapon(axe.id);
        droppedAxe = axe.id;
        celebrateAxeDrop();
        lootReward = {
          coins: 0,
          unlockedWeapon: droppedAxe,
          headlineRu: 'РЕДКИЙ ТРОФЕЙ!',
          rarityRu: 'Боевой топор',
        };
      }
    }

    if (won) soundEngine.playWin();
    else soundEngine.playLose();
    addCoins(this.coinCount + bonusCoins);
    return {
      difficulty: this.difficulty,
      mode: this.mode,
      finalTime: this.elapsedMs,
      won,
      coinsCollected: this.coinCount,
      zombiesDefeated: this.zombiesDefeated,
      newlyUnlockedAchievements,
      droppedAxe,
      lootReward,
      matchPlayers: racers.length,
      matchPlacement: placement,
      isTwoPlayer: this.isTwoPlayer,
      winnerLabel,
      matchConfig: matchConfig ? { ...matchConfig } : undefined,
      seriesStandings,
      teamResultLabel,
      canAdvanceRound,
    };
  }

  private findSafeLedgeAhead(x: number): Ledge {
    const ahead = this.ledges.find((ledge) => ledge.kind === 'normal' && ledge.x2 > x);
    if (ahead) return ahead;
    const normalLedges = this.ledges.filter((ledge) => ledge.kind === 'normal');
    return (
      [...normalLedges].reverse().find((ledge) => ledge.x2 <= x + 80) ??
      normalLedges[normalLedges.length - 1] ??
      this.ledges[this.ledges.length - 1]
    );
  }

  private getGroundY(x: number): number {
    const exact = this.ledges.find((ledge) => x >= ledge.x && x <= ledge.x2);
    if (exact) return exact.y;
    const nextIndex = this.ledges.findIndex((ledge) => ledge.x > x);
    if (nextIndex > 0) {
      const next = this.ledges[nextIndex];
      const previous = this.ledges[nextIndex - 1];
      if (previous && next && x > previous.x2) {
        const gapWidth = Math.max(1, next.x - previous.x2);
        const t = Phaser.Math.Clamp((x - previous.x2) / gapWidth, 0, 1);
        return Phaser.Math.Linear(previous.y, next.y, t);
      }
      if (next) return next.y;
    }
    if (nextIndex === 0) return this.ledges[0]?.y ?? 304;
    return this.ledges[this.ledges.length - 1]?.y ?? 320;
  }

  private updateCamera(delta: number): void {
    const xs = [this.player1.x, ...(this.player2 ? [this.player2.x] : [])];
    const leaderX = Math.max(...xs);
    const midX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
    const focusX = leaderX * 0.62 + midX * 0.38;
    const rawFocusY = Math.min(this.player1.y, this.player2?.y ?? this.player1.y) + 80;
    const focusY = Math.min(rawFocusY, this.getGroundY(focusX) + 120);
    const camera = this.cameras.main;
    const targetX = Phaser.Math.Clamp(
      focusX - GAME_WIDTH * 0.38,
      0,
      this.finishX + 620 - GAME_WIDTH
    );
    const targetY = Phaser.Math.Clamp(
      focusY - GAME_HEIGHT * 0.55,
      0,
      this.worldHeight - GAME_HEIGHT
    );
    const lerp = Math.min(1, delta / 110);
    camera.scrollX += (targetX - camera.scrollX) * lerp;
    camera.scrollY += (targetY - camera.scrollY) * lerp;
  }

  private updateNameTags(): void {
    this.player1Tag.setPosition(this.player1.x, this.player1.y - 50);
    if (this.player2 && this.player2Tag)
      this.player2Tag.setPosition(this.player2.x, this.player2.y - 50);
  }

  private createBackground(): void {
    this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x120716)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(-100);
    this.farMountains = this.add.graphics().setScrollFactor(0).setDepth(-90);
    this.nearMountains = this.add.graphics().setScrollFactor(0).setDepth(-80);
    this.add
      .particles(0, 0, 'particle_glow', {
        x: { min: 0, max: GAME_WIDTH },
        y: { min: 40, max: GAME_HEIGHT },
        speedY: { min: -18, max: 18 },
        speedX: { min: -12, max: 12 },
        alpha: { start: 0.2, end: 0 },
        scale: { start: 0.08, end: 0 },
        lifespan: 1800,
        frequency: 160,
        tint: 0xff8a2a,
        blendMode: Phaser.BlendModes.ADD,
      })
      .setScrollFactor(0)
      .setDepth(-70);
  }

  private drawParallax(): void {
    const scrollX = this.cameras.main.scrollX;
    this.farMountains.clear();
    this.farMountains.fillStyle(0x251129, 1);
    for (let index = -1; index < 7; index++) {
      const x = index * 250 - ((scrollX * 0.15) % 250);
      const base = 390 + index * 18;
      this.farMountains.beginPath();
      this.farMountains.moveTo(x - 90, base);
      this.farMountains.lineTo(x + 80, base - 220);
      this.farMountains.lineTo(x + 260, base);
      this.farMountains.closePath();
      this.farMountains.fillPath();
    }
    this.nearMountains.clear();
    this.nearMountains.fillStyle(0x341424, 1);
    for (let index = -1; index < 8; index++) {
      const x = index * 190 - ((scrollX * 0.35) % 190);
      const base = 470 + index * 14;
      this.nearMountains.beginPath();
      this.nearMountains.moveTo(x - 80, base);
      this.nearMountains.lineTo(x + 72, base - 145);
      this.nearMountains.lineTo(x + 230, base);
      this.nearMountains.closePath();
      this.nearMountains.fillPath();
      this.nearMountains.lineStyle(2, 0xff6b1a, 0.18);
      this.nearMountains.lineBetween(x + 70, base - 135, x + 118, base - 30);
    }
    this.nearMountains.fillStyle(0xff5e1a, 0.12).fillRect(0, GAME_HEIGHT - 48, GAME_WIDTH, 48);
    this.nearMountains.fillStyle(0xffc45e, 0.09).fillRect(0, GAME_HEIGHT - 14, GAME_WIDTH, 14);
  }

  private createHudButton(x: number, y: number, label: string, onClick: () => void): void {
    const g = this.add.graphics().setScrollFactor(0).setDepth(500);
    g.fillStyle(0x07111f, 0.78).fillRoundedRect(x - 17, y - 17, 34, 34, 10);
    g.lineStyle(2, 0x38bdf8, 0.28).strokeRoundedRect(x - 17, y - 17, 34, 34, 10);
    createCrispText(this, x, y, label, { fontSize: '15px', color: '#e0f2fe' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(501);
    const zone = this.add
      .zone(x, y, 34, 34)
      .setScrollFactor(0)
      .setDepth(502)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerdown', () => {
      soundEngine.playUiClick();
      onClick();
    });
  }

  private createHud(): void {
    this.hudGraphics = this.add.graphics().setScrollFactor(0).setDepth(500);
    this.heartsText = createCrispText(this, 18, 13, '', { fontSize: '16px', color: '#fb7185' })
      .setScrollFactor(0)
      .setDepth(501);
    this.gearText = createCrispText(this, 18, 40, '', { fontSize: '11px', color: '#ffd166' })
      .setScrollFactor(0)
      .setDepth(501);
    this.timerText = createCrispText(this, 828, 16, '00:00.0', {
      fontSize: '17px',
      color: '#fff7ed',
    })
      .setScrollFactor(0)
      .setDepth(501);
    this.placeText = createCrispText(this, 480, 49, '', { fontSize: '12px', color: '#7dd3fc' })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(501);
    if (this.isChampionshipCup()) {
      const round = this.matchConfig?.round ?? 1;
      const totalRounds = this.matchConfig?.totalRounds ?? 3;
      this.championshipText = createCrispText(
        this,
        GAME_WIDTH / 2,
        68,
        `🏆 ЧЕМПИОНАТ • ГОНКА ${round}/${totalRounds}`,
        { fontSize: '12px', color: '#ffd166' }
      )
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(501);
    }
    if (this.matchConfig && this.mode === 'RACE') {
      const effectiveRank = this.getEffectiveOpponentRank();
      const rankMeta = BOT_RANK_META[effectiveRank];
      const rankProfile = SLOPE_RANK_PROFILES[effectiveRank];
      this.botRankText = createCrispText(
        this,
        GAME_WIDTH / 2,
        this.isChampionshipCup() ? 86 : 68,
        `${rankMeta.badge} ${rankProfile.labelRu}`,
        { fontSize: '12px', color: rankMeta.colorHex }
      )
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(501);
    }
    if (this.isTwoPlayer)
      this.p2HeartsText = createCrispText(this, 706, 43, '', { fontSize: '13px', color: '#fb923c' })
        .setScrollFactor(0)
        .setDepth(501);
    this.pauseText = createCrispText(this, GAME_WIDTH / 2, 245, 'ПАУЗА\nP / Esc — продолжить', {
      fontFamily: 'Russo One, Arial',
      fontSize: '38px',
      color: '#ffd166',
      align: 'center',
    })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(650)
      .setVisible(false);
    this.countdownText = createCrispText(this, GAME_WIDTH / 2, 210, '3', {
      fontFamily: 'Russo One, Arial',
      fontSize: '64px',
      color: '#ffd166',
    })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(600);
  }

  private updateHud(): void {
    this.heartsText.setText(
      `♥ ${this.player1.getHealth()}/${this.player1.getMaxHealth()}  🪙 ${this.coinCount}`
    );
    this.gearText.setText(
      `🛡 ${this.player1.getArmor()}/${this.player1.getMaxArmor()}  ${this.player1.getWeaponTier().startsWith('axe_') ? '🪓' : '⚔'} ${getWeaponById(this.player1.getWeaponTier()).nameRu}`
    );
    this.p2HeartsText?.setText(`P2 ♥ ${this.player2?.getHealth() ?? 0}`);
    const totalSeconds = Math.floor(this.elapsedMs / 1000);
    this.timerText.setText(
      `${Math.floor(totalSeconds / 60)
        .toString()
        .padStart(
          2,
          '0'
        )}:${(totalSeconds % 60).toString().padStart(2, '0')}.${Math.floor((this.elapsedMs % 1000) / 100)}`
    );
    const racers = [
      { id: 'p1', x: this.player1.x, finishTimeMs: this.p1FinishTimeMs },
      ...(this.player2
        ? [{ id: 'p2', x: this.player2.x, finishTimeMs: this.p2FinishTimeMs }]
        : []),
      ...this.bots.map((bot, index) => ({
        id: `bot${index}`,
        x: bot.x,
        finishTimeMs: bot.finishTimeMs,
      })),
    ].sort((a, b) => this.compareFinishOrder(a, b));
    const placement = racers.findIndex((racer) => racer.id === 'p1') + 1;
    this.placeText.setText(
      this.mode === 'RACE'
        ? `${placement}/${racers.length} МЕСТО`
        : DIFFICULTIES[this.difficulty].nameRu
    );
    this.hudGraphics.clear();
    this.hudGraphics.fillStyle(0x07111f, 0.72).fillRoundedRect(300, 12, 360, 34, 14);
    this.hudGraphics.fillStyle(0x1e293b, 1).fillRoundedRect(318, 26, 286, 7, 4);
    const lavaProgress = Phaser.Math.Clamp(this.lavaX / this.finishX, 0, 1);
    const p1Progress = Phaser.Math.Clamp(this.player1.x / this.finishX, 0, 1);
    this.hudGraphics.fillStyle(0xff5e1a, 0.88).fillRoundedRect(318, 26, 286 * lavaProgress, 7, 4);
    const dot = (x: number, color: number) =>
      this.hudGraphics.fillStyle(color, 1).fillCircle(318 + 286 * x, 29.5, 4);
    dot(p1Progress, 0x7dd3fc);
    if (this.player2) dot(Phaser.Math.Clamp(this.player2.x / this.finishX, 0, 1), 0xfb923c);
    this.bots.forEach((bot) => dot(Phaser.Math.Clamp(bot.x / this.finishX, 0, 1), bot.color));
    this.hudGraphics.fillStyle(0xffd166, 1).fillRect(604, 19, 4, 20);
    this.hudGraphics.fillStyle(0x22c55e, 1).fillTriangle(608, 19, 608, 31, 622, 25);
  }

  private getRestartData(): SlopeSceneData {
    return {
      difficulty: this.difficulty,
      mode: this.mode,
      isTwoPlayer: this.isTwoPlayer,
      botCount: this.botCount,
      // Full restart: keep the match setup, reset the series to round 1.
      matchConfig: this.matchConfig ? { ...this.matchConfig, round: 1 } : undefined,
      seriesStandings: undefined,
    };
  }
}
