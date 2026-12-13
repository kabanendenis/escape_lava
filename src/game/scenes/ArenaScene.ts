import Phaser from 'phaser';
import {
  ACHIEVEMENTS,
  DIFFICULTIES,
  GAME_HEIGHT,
  GAME_WIDTH,
  POWERUP,
  SCENES,
  rollChampionshipTrophyDrop,
  rollVictoryAxeDrop,
  getWeaponById,
} from '../config';
import { Player } from '../entities/Player';
import { Lava } from '../entities/Lava';
import { soundEngine } from '../managers';
import { EffectsManager } from '../systems/EffectsManager';
import {
  AchievementId,
  ArenaRobotCount,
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
import { menuText as t } from '../ui/menuLanguage';
import {
  addCoins,
  getSelectedArmor,
  getSelectedSkin,
  getSelectedWeapon,
  getArmorPlateBonus,
  getUnlockedArmors,
  getUnlockedWeapons,
  unlockAchievement,
  unlockArmor,
  unlockWeapon,
} from '../utils';

/** Milliseconds of match time before the lava sudden-death phase starts. */
const SUDDEN_DEATH_DELAY_MS = 35000;

interface ArenaSceneData {
  difficulty?: DifficultyLevel;
  isTwoPlayer?: boolean;
  arenaRobots?: ArenaRobotCount;
  matchConfig?: MatchConfig;
  seriesStandings?: SeriesStanding[];
}

type Team = 'ALLY' | 'ENEMY';

interface Fighter {
  player: Player;
  team: Team;
  isHuman: boolean;
  name: string;
  badge: Phaser.GameObjects.Text;
  rank?: BotRank;
}

type InputState = {
  left: boolean;
  right: boolean;
  jump: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
};

const RANK_LABEL_RU: Record<BotRank, string> = {
  NOOBS: 'НУБЫ',
  PROS: 'ПРО',
  CHAMPIONS: 'ЧЕМПИОНЫ',
};

const ALLY_BOT_NAMES = ['АСТРА', 'ВЕГА', 'БОР', 'ИРИС'];
const ENEMY_NAMES: Record<BotRank, string[]> = {
  NOOBS: ['НУБИК', 'БОРЯ', 'КЕКС', 'ПУПС'],
  PROS: ['ГРОМ', 'ТИТАН', 'СНЕЙК', 'ФРОСТ'],
  CHAMPIONS: ['КОРОЛЬ', 'ТИАМАТ', 'ЛЕГЕНДА', 'БОГ ВОЙНЫ'],
};

export class ArenaScene extends Phaser.Scene {
  private difficulty = DifficultyLevel.NORMAL;
  private isTwoPlayer = false;
  private arenaRobots?: ArenaRobotCount;
  private matchConfig: MatchConfig = {
    matchKind: 'SERVER',
    gameType: 'ARENA',
    allyCount: 1,
    enemyCount: 1,
    opponentRank: 'NOOBS',
    round: 1,
    totalRounds: 1,
  };
  private seriesStandings: SeriesStanding[] = [];
  private effectiveRank: BotRank = 'NOOBS';
  private effects!: EffectsManager;
  private p1!: Player;
  private p2: Player | null = null;
  private teamFighters: Fighter[] = [];
  private botState = new Map<
    Player,
    { wanderX: number; wanderTimer: number; attackHeld: boolean }
  >();
  private lava!: Lava;
  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private ladders!: Phaser.Physics.Arcade.StaticGroup;
  private pickups!: Phaser.Physics.Arcade.Group;
  private pressed = new Set<string>();
  private attackHeld: Record<'p1' | 'p2', boolean> = { p1: false, p2: false };
  private finished = false;
  private paused = false;
  private pauseText?: Phaser.GameObjects.Text;
  private elapsed = 0;
  private pickupTimer = 9000;
  private hud!: Phaser.GameObjects.Graphics;
  private hudText!: Phaser.GameObjects.Text;
  private leftHudText!: Phaser.GameObjects.Text;
  private rightHudText!: Phaser.GameObjects.Text;
  private keydown?: (event: KeyboardEvent) => void;
  private keyup?: (event: KeyboardEvent) => void;
  private arenaPlats: Array<{
    sprite: Phaser.Physics.Arcade.Sprite;
    tier: number;
    widthPx: number;
    crumbled: boolean;
  }> = [];
  private suddenDeathMs: number | null = null;
  private p1DeathBannerShown = false;

  constructor() {
    super({ key: SCENES.ARENA });
  }

  private static clampCount(value: number | undefined, fallback: number): number {
    const n = value === undefined ? fallback : Math.floor(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(4, Math.max(1, n));
  }

  /** Backwards-compatible opponent rank derived from the legacy difficulty. */
  private deriveLegacyRank(): BotRank {
    if (this.arenaRobots) return 'PROS';
    if (
      this.difficulty === DifficultyLevel.HARDCORE ||
      this.difficulty === DifficultyLevel.EXTREME
    )
      return 'CHAMPIONS';
    if (this.difficulty === DifficultyLevel.HARD) return 'PROS';
    return 'NOOBS';
  }

  private computeEffectiveRank(config: MatchConfig): BotRank {
    if (config.matchKind === 'CHAMPIONSHIP' && config.championshipFormat === 'CUP') {
      const round = Math.min(
        config.totalRounds ?? 3,
        Math.max(1, config.round ?? 1)
      );
      if (round <= 1) return 'NOOBS';
      if (round === 2) return 'PROS';
      return 'CHAMPIONS';
    }
    return config.opponentRank;
  }

  init(data: ArenaSceneData) {
    this.difficulty = data.difficulty ?? DifficultyLevel.NORMAL;
    this.isTwoPlayer = !!data.isTwoPlayer;
    this.arenaRobots = data.isTwoPlayer ? undefined : data.arenaRobots;
    this.seriesStandings = data.seriesStandings ? [...data.seriesStandings] : [];

    if (data.matchConfig) {
      const mc = data.matchConfig;
      const totalRounds = Math.max(
        1,
        Math.floor(
          mc.totalRounds ?? (mc.championshipFormat === 'CUP' ? 3 : 1)
        ) || 1
      );
      this.matchConfig = {
        matchKind: mc.matchKind ?? 'SERVER',
        gameType: mc.gameType ?? 'ARENA',
        allyCount: ArenaScene.clampCount(mc.allyCount, 1),
        enemyCount: ArenaScene.clampCount(mc.enemyCount, 1),
        opponentRank: mc.opponentRank ?? 'PROS',
        championshipFormat: mc.championshipFormat,
        round: Math.min(totalRounds, Math.max(1, Math.floor(mc.round ?? 1) || 1)),
        totalRounds,
      };
    } else {
      // Legacy launches (menu 1v1 / 2P / robot arena) get a compatible
      // SERVER match config derived from the old init fields.
      this.matchConfig = {
        matchKind: 'SERVER',
        gameType: 'ARENA',
        allyCount: 1,
        enemyCount: this.isTwoPlayer ? 1 : (data.arenaRobots ?? 1),
        opponentRank: this.deriveLegacyRank(),
        round: 1,
        totalRounds: 1,
      };
    }
    this.effectiveRank = this.computeEffectiveRank(this.matchConfig);

    this.finished = false;
    this.paused = false;
    this.p2 = null;
    this.teamFighters = [];
    this.p1DeathBannerShown = false;
    soundEngine.setPaused(false);
    this.elapsed = 0;
    this.pickupTimer = 9000;
    this.pressed.clear();
    this.attackHeld = { p1: false, p2: false };
    this.botState.clear();
    this.arenaPlats = [];
    this.suddenDeathMs = null;
  }

  private get fighters(): Player[] {
    return this.teamFighters.map((fighter) => fighter.player);
  }

  private fighterOf(player: Player): Fighter | undefined {
    return this.teamFighters.find((fighter) => fighter.player === player);
  }

  private livingFighters(team: Team): Fighter[] {
    return this.teamFighters.filter(
      (fighter) => fighter.team === team && !fighter.player.isDead()
    );
  }

  private static otherTeam(team: Team): Team {
    return team === 'ALLY' ? 'ENEMY' : 'ALLY';
  }

  private currentRound(): number {
    return Math.min(
      this.matchConfig.totalRounds ?? 1,
      Math.max(1, this.matchConfig.round ?? 1)
    );
  }

  private totalRounds(): number {
    return Math.max(1, this.matchConfig.totalRounds ?? 1);
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x120714);
    this.physics.world.setBounds(0, 0, GAME_WIDTH, GAME_HEIGHT + 100);
    this.effects = new EffectsManager(this);
    this.createBackground();
    this.platforms = this.physics.add.staticGroup();
    this.ladders = this.physics.add.staticGroup();
    this.pickups = this.physics.add.group({ allowGravity: false, immovable: true });
    this.buildArena();

    const { allyCount, enemyCount } = this.matchConfig;
    const armor = getSelectedArmor();
    let weapon = getSelectedWeapon();
    if (weapon === 'none') weapon = 'copper';
    const skin = getSelectedSkin();
    const plateBonus = getArmorPlateBonus();
    const p1Hearts =
      enemyCount > 1 ? 5 : DIFFICULTIES[this.difficulty].hearts;

    // Classic 2P stays a 1v1 duel; any other 2P launch is co-op on ALLY.
    const classicTwoPlayer = this.isTwoPlayer && allyCount === 1 && enemyCount === 1;
    const p2Team: Team | null = this.isTwoPlayer
      ? classicTwoPlayer
        ? 'ENEMY'
        : 'ALLY'
      : null;

    const allyPositions: Array<[number, number]> = [
      [200, 360],
      [110, 395],
      [230, 235],
      [430, 140],
    ];
    const enemyPositions: Array<[number, number]> = [
      [790, 360],
      [850, 395],
      [730, 235],
      [530, 140],
    ];
    let allySpawnIndex = 0;
    let enemySpawnIndex = 0;
    const nextAllyPosition = (): [number, number] =>
      allyPositions[Math.min(allySpawnIndex++, allyPositions.length - 1)];
    const nextEnemyPosition = (): [number, number] =>
      enemyPositions[Math.min(enemySpawnIndex++, enemyPositions.length - 1)];

    const registerFighter = (
      player: Player,
      team: Team,
      isHuman: boolean,
      name: string,
      badgeLabel: string,
      badgeColor: string,
      rank?: BotRank
    ): Fighter => {
      const badge = createCrispText(this, player.x, player.y - 40, badgeLabel, {
        fontFamily: 'Russo One, Arial',
        fontSize: '11px',
        color: badgeColor,
      })
        .setOrigin(0.5)
        .setDepth(500);
      const fighter: Fighter = { player, team, isHuman, name, badge, rank };
      this.teamFighters.push(fighter);
      return fighter;
    };

    const pickSkin = (cycle: SkinId[], index: number): SkinId => {
      let candidate = cycle[index % cycle.length];
      if (candidate === skin) candidate = cycle[(index + 1) % cycle.length];
      return candidate;
    };

    // --- P1 (human, ALLY) ---
    const [p1x, p1y] = nextAllyPosition();
    this.p1 = new Player(
      this,
      p1x,
      p1y,
      p1Hearts,
      skin,
      this.effects,
      armor,
      weapon,
      plateBonus
    );
    registerFighter(this.p1, 'ALLY', true, 'ВЫ', '★ ВЫ', '#4ade80');

    // --- P2 (human, ALLY co-op or ENEMY in classic 1v1) ---
    if (this.isTwoPlayer && p2Team) {
      const [p2x, p2y] =
        p2Team === 'ALLY' ? nextAllyPosition() : nextEnemyPosition();
      const p2skin: SkinId = skin === 'magma' ? 'ninja' : 'magma';
      this.p2 = new Player(
        this,
        p2x,
        p2y,
        p1Hearts,
        p2skin,
        this.effects,
        armor,
        weapon,
        plateBonus
      );
      registerFighter(
        this.p2,
        p2Team,
        true,
        'ИГРОК 2',
        p2Team === 'ALLY' ? '★ ИГРОК 2' : 'ИГРОК 2',
        p2Team === 'ALLY' ? '#22d3ee' : '#fb923c'
      );
    }

    // --- Ally bots (balanced PROS gear) ---
    const humansOnAlly = 1 + (p2Team === 'ALLY' ? 1 : 0);
    const allyBotCount = Math.max(0, allyCount - humansOnAlly);
    const allySkinCycle: SkinId[] = ['ninja', 'astro_cat', 'phoenix', 'skeleton'];
    for (let i = 0; i < allyBotCount; i++) {
      const [bx, by] = nextAllyPosition();
      const bot = new Player(
        this,
        bx,
        by,
        4,
        pickSkin(allySkinCycle, i),
        this.effects,
        i % 2 === 0 ? 'iron' : 'mithril',
        i % 2 === 0 ? 'mithril' : 'iron',
        0
      );
      const name = ALLY_BOT_NAMES[i % ALLY_BOT_NAMES.length];
      registerFighter(
        bot,
        'ALLY',
        false,
        name,
        `★ ${name}`,
        i % 2 === 0 ? '#4ade80' : '#22d3ee',
        'PROS'
      );
      this.botState.set(bot, { wanderX: 0, wanderTimer: 0, attackHeld: false });
    }

    // --- Enemy bots (gear by effective rank) ---
    const enemyBotCount = p2Team === 'ENEMY' ? 0 : enemyCount;
    const enemySkinCycle: SkinId[] = ['skeleton', 'magma', 'ninja', 'phoenix'];
    for (let i = 0; i < enemyBotCount; i++) {
      const [ex, ey] = nextEnemyPosition();
      const gear = this.enemyGear(i);
      const bot = new Player(
        this,
        ex,
        ey,
        gear.hearts,
        pickSkin(enemySkinCycle, i),
        this.effects,
        gear.armor,
        gear.weapon,
        gear.plates
      );
      const name = ENEMY_NAMES[this.effectiveRank][i % 4];
      const badgeLabel =
        this.effectiveRank === 'CHAMPIONS' ? `👑 ${name}` : name;
      const badgeColor =
        this.effectiveRank === 'CHAMPIONS'
          ? '#facc15'
          : this.effectiveRank === 'PROS'
            ? '#f87171'
            : '#fdba74';
      registerFighter(bot, 'ENEMY', false, name, badgeLabel, badgeColor, this.effectiveRank);
      this.botState.set(bot, { wanderX: 0, wanderTimer: 0, attackHeld: false });
    }

    this.lava = new Lava(
      this,
      555,
      10,
      DIFFICULTIES[this.difficulty].lavaColor,
      SUDDEN_DEATH_DELAY_MS
    );
    this.setupCollisions();
    this.setupInput();
    this.createHud();
    soundEngine.startMusic();
  }

  /** Gear table for enemy bots by effective rank. */
  private enemyGear(index: number): {
    armor: ArmorTier;
    weapon: WeaponTier;
    plates: number;
    hearts: number;
  } {
    switch (this.effectiveRank) {
      case 'NOOBS':
        return {
          armor: index % 2 === 0 ? 'paper' : 'copper',
          weapon: 'copper',
          plates: 0,
          hearts: 2 + (index % 2),
        };
      case 'CHAMPIONS':
        return {
          armor: 'obsidian',
          weapon: index % 2 === 0 ? 'axe_mithril' : 'axe_obsidian',
          plates: 2,
          hearts: 5,
        };
      case 'PROS':
      default:
        return {
          armor: index % 2 === 0 ? 'iron' : 'mithril',
          weapon: index % 2 === 0 ? 'mithril' : 'iron',
          plates: 1,
          hearts: 4,
        };
    }
  }

  update(_time: number, delta: number): void {
    if (this.finished || this.paused) return;
    this.elapsed += delta;
    this.pickupTimer -= delta;
    if (this.pickupTimer <= 0) {
      this.spawnArenaPickup();
      this.pickupTimer = 9000;
    }
    for (const fighter of this.teamFighters) {
      if (fighter.player.isDead()) continue;
      if (fighter.isHuman) {
        this.controlHuman(fighter.player === this.p1 ? 'p1' : 'p2', fighter.player);
      } else {
        this.controlBot(fighter.player, delta);
      }
    }
    this.fighters.forEach((player) => {
      player.update(delta);
      player.clearNearLadder();
    });
    this.lava.update(delta);
    this.updateSuddenDeath(delta);
    this.checkCombat();
    this.checkLavaHits();
    this.updateBadges();
    this.updateHud();
  }

  /** Keep floating team/rank badges glued above every living fighter. */
  private updateBadges(): void {
    for (const fighter of this.teamFighters) {
      if (fighter.player.isDead()) {
        fighter.badge.setVisible(false);
      } else {
        fighter.badge.setVisible(true).setPosition(fighter.player.x, fighter.player.y - 40);
      }
    }
  }

  private updateSuddenDeath(delta: number): void {
    if (!this.lava.isStarted()) return;
    if (this.suddenDeathMs === null) {
      this.suddenDeathMs = 0;
      soundEngine.playBurn();
      const banner = createCrispText(this, 480, 150, 'ВНЕЗАПНАЯ СМЕРТЬ!\nПлатформы рушатся!', {
        fontFamily: 'Russo One, Arial',
        fontSize: '28px',
        color: '#ff6b1a',
        align: 'center',
      })
        .setOrigin(0.5)
        .setDepth(800)
        .setScrollFactor(0);
      this.tweens.add({
        targets: banner,
        alpha: 0,
        duration: 400,
        delay: 2100,
        onComplete: () => banner.destroy(),
      });
    }
    this.suddenDeathMs += delta;
    const seconds = this.suddenDeathMs / 1000;
    this.lava.setSpeed(12 + seconds * 1.7);
    const schedule: Array<[number, number]> = [
      [2, 3],
      [7, 2],
      [12, 1],
    ];
    for (const [atSecond, tier] of schedule) {
      if (seconds < atSecond) continue;
      for (const plat of this.arenaPlats) {
        if (plat.tier !== tier || plat.crumbled) continue;
        plat.crumbled = true;
        this.effects.spawnCrumbleDebris(plat.sprite.x, plat.sprite.y, plat.widthPx);
        soundEngine.playCrumble();
        plat.sprite.disableBody(true, true);
      }
    }
  }

  private buildArena(): void {
    const add = (x: number, y: number, key: string, tier = -1) => {
      const p = this.platforms.create(x, y, key) as Phaser.Physics.Arcade.Sprite;
      p.refreshBody();
      if (tier >= 0) {
        const widthMatch = key.match(/_w(\d)$/);
        this.arenaPlats.push({
          sprite: p,
          tier,
          widthPx: (widthMatch ? parseInt(widthMatch[1], 10) : 4) * 32,
          crumbled: false,
        });
      }
      return p;
    };
    add(160, 470, 'plat_magma_w4', 0);
    add(800, 470, 'plat_magma_w4', 0);
    add(480, 420, 'plat_fortress_w5', 1);
    add(230, 310, 'plat_crystal_w3', 2);
    add(730, 310, 'plat_crystal_w3', 2);
    add(480, 215, 'plat_magma_w4', 3);
    const b1 = add(55, 430, 'plat_bouncy_w2') as Phaser.Physics.Arcade.Sprite;
    b1.setData('kind', 'bouncy');
    const b2 = add(905, 430, 'plat_bouncy_w2') as Phaser.Physics.Arcade.Sprite;
    b2.setData('kind', 'bouncy');
    [320, 640].forEach((x) => {
      for (let i = 0; i < 5; i++) {
        const l = this.ladders.create(x, 400 - i * 30, 'ladder') as Phaser.Physics.Arcade.Sprite;
        l.refreshBody();
      }
    });
  }

  private setupCollisions(): void {
    this.fighters.forEach((player) => {
      this.physics.add.collider(
        player,
        this.platforms,
        (_a, b) => {
          const body = player.body as Phaser.Physics.Arcade.Body;
          if (
            (b as Phaser.Physics.Arcade.Sprite).getData('kind') === 'bouncy' &&
            body.velocity.y >= 0
          )
            player.bounce();
        },
        (playerObj, platObj) => {
          const pb = (playerObj as Player).body as Phaser.Physics.Arcade.Body;
          const sb = (platObj as Phaser.Physics.Arcade.Sprite)
            .body as Phaser.Physics.Arcade.StaticBody;
          return pb.velocity.y >= 0 && pb.bottom <= sb.top + 18;
        }
      );
      this.physics.add.overlap(player, this.ladders, (_a, l) =>
        player.setNearLadder(l as Phaser.Physics.Arcade.Sprite)
      );
      this.physics.add.overlap(player, this.pickups, (_a, item) => {
        const kind = (item as Phaser.Physics.Arcade.Sprite).getData('kind') as string;
        item.destroy();
        if (kind === 'heart') player.heal(1);
        else if (kind === 'shield') player.grantShield();
        else player.grantMagnet(POWERUP.MAGNET_DURATION_MS);
        soundEngine.playPowerUp((kind === 'heart' ? 'shield' : kind) as PowerUpKind);
        this.effects.spawnPickupBurst(player.x, player.y, 0xffd166, 9);
      });
    });
  }

  private setupInput(): void {
    this.keydown = (event: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      this.pressed.add(event.code);
      if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
      if (event.code === 'KeyP' || event.code === 'Escape') this.togglePause();
      if (event.code === 'KeyR')
        this.scene.restart({
          difficulty: this.difficulty,
          isTwoPlayer: this.isTwoPlayer,
          arenaRobots: this.arenaRobots,
          // Restart the current match cleanly, preserving its round.
          matchConfig: { ...this.matchConfig },
          seriesStandings: [...this.seriesStandings],
        });
    };
    this.keyup = (event: KeyboardEvent) => this.pressed.delete(event.code);
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      soundEngine.setPaused(false);
      if (this.keydown) window.removeEventListener('keydown', this.keydown);
      if (this.keyup) window.removeEventListener('keyup', this.keyup);
    });
  }

  private togglePause(): void {
    if (this.finished) return;
    this.paused = !this.paused;
    soundEngine.setPaused(this.paused);
    if (this.paused) {
      this.physics.pause();
      this.pauseText?.setVisible(true);
      this.fighters.forEach((player) => player.setControlsEnabled(false));
    } else {
      this.physics.resume();
      this.pauseText?.setVisible(false);
      this.fighters.forEach((player) => player.setControlsEnabled(true));
    }
  }

  private controlHuman(which: 'p1' | 'p2', player: Player): void {
    if (player.isDead() || this.finished) return;
    const c = this.pressed;
    const solo = !this.isTwoPlayer;
    const input: InputState =
      which === 'p1'
        ? {
            left: c.has('KeyA') || (solo && c.has('ArrowLeft')),
            right: c.has('KeyD') || (solo && c.has('ArrowRight')),
            jump: c.has('KeyW') || (solo && (c.has('ArrowUp') || c.has('Space'))),
            up: c.has('KeyW') || (solo && c.has('ArrowUp')),
            down: c.has('KeyS') || (solo && c.has('ArrowDown')),
            attack:
              c.has('KeyF') ||
              c.has('KeyE') ||
              c.has('KeyX') ||
              (solo && (c.has('ShiftLeft') || c.has('ShiftRight'))),
          }
        : {
            left: c.has('ArrowLeft'),
            right: c.has('ArrowRight'),
            jump: c.has('ArrowUp'),
            up: c.has('ArrowUp'),
            down: c.has('ArrowDown'),
            attack: c.has('Enter') || c.has('ShiftRight') || c.has('Slash'),
          };
    player.handleInput(input);
    if (input.attack && !this.attackHeld[which]) {
      const self = this.fighterOf(player);
      const targets = self
        ? this.livingFighters(ArenaScene.otherTeam(self.team)).map((f) => f.player)
        : [];
      this.swing(player, targets);
    }
    this.attackHeld[which] = input.attack;
  }

  private platformUnder(player: Player): Phaser.Physics.Arcade.Sprite | null {
    const body = player.body as Phaser.Physics.Arcade.Body;
    if (!(body.blocked.down || body.touching.down)) return null;
    for (const child of this.platforms.getChildren()) {
      const plat = child as Phaser.Physics.Arcade.Sprite;
      const pb = plat.body as Phaser.Physics.Arcade.StaticBody;
      if (!pb.enable) continue;
      if (Math.abs(body.bottom - pb.top) < 10 && body.x + body.width / 2 > pb.left - 4 && body.x + body.width / 2 < pb.right + 4)
        return plat;
    }
    return null;
  }

  /** Nearest ladder sprite close enough for the bot to grab and descend. */
  private ladderNear(player: Player): Phaser.Physics.Arcade.Sprite | null {
    for (const child of this.ladders.getChildren()) {
      const ladder = child as Phaser.Physics.Arcade.Sprite;
      if (Math.abs(player.x - ladder.x) < 26 && Math.abs(player.y - ladder.y) < 44)
        return ladder;
    }
    return null;
  }

  private controlBot(player: Player, delta: number): void {
    if (player.isDead() || this.finished) return;
    const self = this.fighterOf(player);
    if (!self) return;
    // Target the nearest living fighter on the opposite team — bots keep
    // fighting each other even after P1 is eliminated.
    const foes = this.livingFighters(ArenaScene.otherTeam(self.team));
    if (!foes.length) return;
    let target = foes[0];
    let bestDist = Number.POSITIVE_INFINITY;
    for (const foe of foes) {
      const dx = foe.player.x - player.x;
      const dy = foe.player.y - player.y;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) {
        bestDist = dist;
        target = foe;
      }
    }
    const rank: BotRank = self.rank ?? 'PROS';

    let state = this.botState.get(player);
    if (!state) {
      state = { wanderX: 0, wanderTimer: 0, attackHeld: false };
      this.botState.set(player, state);
    }
    const dy = target.player.y - player.y;
    state.wanderTimer -= delta;
    if (state.wanderTimer <= 0) {
      // NOOBS react slowly, CHAMPIONS stay glued to their target.
      state.wanderTimer =
        rank === 'NOOBS'
          ? Phaser.Math.Between(650, 1200)
          : rank === 'CHAMPIONS'
            ? Phaser.Math.Between(250, 600)
            : Phaser.Math.Between(380, 850);
      const spread = rank === 'NOOBS' ? 44 : rank === 'CHAMPIONS' ? 20 : 32;
      // When the target is below, wander much wider so the bot walks off
      // ledges and drops down instead of camping on the top platform.
      state.wanderX = Phaser.Math.Between(-spread, spread) * (dy > 30 ? 3 : 1);
    }
    const dx = target.player.x + state.wanderX - player.x;
    const realDx = target.player.x - player.x;
    const jumpDy = rank === 'CHAMPIONS' ? -24 : rank === 'NOOBS' ? -52 : -38;
    const input: InputState = {
      left: dx < -8,
      right: dx > 8,
      jump: dy < jumpDy || (Math.abs(realDx) < 42 && dy < -10),
      up: dy < -20,
      down: false,
      attack:
        Math.abs(realDx) < (rank === 'CHAMPIONS' ? 92 : 82) && Math.abs(dy) < 56,
    };
    if (dy > 30) {
      const ladder = this.ladderNear(player);
      if (ladder) {
        // Target below and a ladder is at hand: steer onto it and descend.
        input.down = true;
        input.jump = false;
        input.up = false;
        input.left = player.x > ladder.x + 6;
        input.right = player.x < ladder.x - 6;
      } else {
        // Walk off the nearest edge of the platform underfoot so the bot
        // drops down to fight instead of camping.
        const under = this.platformUnder(player);
        if (under) {
          const ub = under.body as Phaser.Physics.Arcade.StaticBody;
          const distLeft = player.x - ub.left;
          const distRight = ub.right - player.x;
          input.left = distLeft <= distRight;
          input.right = distRight < distLeft;
          input.jump = false;
          input.up = false;
        }
      }
    }
    player.handleInput(input);
    if (input.attack) {
      // NOOBS only swing on the rising edge; the others may hold attacks
      // (weapon cooldowns still gate the actual swings in tryAttack).
      const edgeTriggered = rank === 'NOOBS';
      if (!edgeTriggered || !state.attackHeld)
        this.swing(player, foes.map((foe) => foe.player));
    }
    state.attackHeld = input.attack;
  }

  private floorBlocksAttack(attacker: Player, target: Player): boolean {
    const topY = Math.min(attacker.y, target.y);
    const bottomY = Math.max(attacker.y, target.y);
    if (bottomY - topY < 30) return false;
    const xMin = Math.min(attacker.x, target.x) - 8;
    const xMax = Math.max(attacker.x, target.x) + 8;
    for (const child of this.platforms.getChildren()) {
      const body = (child as Phaser.Physics.Arcade.Sprite)
        .body as Phaser.Physics.Arcade.StaticBody;
      if (!body.enable) continue;
      if (body.top > topY + 18 && body.top < bottomY - 4 && body.right > xMin && body.left < xMax)
        return true;
    }
    return false;
  }

  private swing(attacker: Player, targets: Player[]): void {
    const self = this.fighterOf(attacker);
    if (!self) return;
    const slash = attacker.tryAttack();
    if (!slash) return;
    for (const target of targets) {
      if (this.finished) break;
      if (target.isDead()) continue;
      // No friendly fire: a swing may only ever hurt the opposite team.
      const targetFighter = this.fighterOf(target);
      if (!targetFighter || targetFighter.team === self.team) continue;
      if (Math.abs(target.x - slash.x) > slash.range * 0.68 || Math.abs(target.y - slash.y) >= 54)
        continue;
      if (this.floorBlocksAttack(attacker, target)) continue;
      const result = target.takeDamage(slash.damage);
      // i-frames: a whiffed hit applies no knockback, text or shake at all.
      if (result === 'ignored') continue;
      const body = target.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(slash.facing * (170 + slash.knockback * 5), -230);
      this.effects.spawnFloatingText(
        target.x,
        target.y - 35,
        slash.isCrit ? `КРИТ! -${slash.damage}` : `-${slash.damage}`,
        slash.isCrit ? '#ff6b1a' : slash.isAxe ? '#c084fc' : '#ffd166',
        slash.isCrit ? 21 : 17
      );
      this.effects.flashDamage();
      soundEngine.playZombieStomp();
      if (target.getHealth() <= 0) this.eliminate(target, 'pvp');
    }
  }

  private checkCombat(): void {
    // Stomps only ever connect across teams — never stomp a teammate.
    const alive = this.teamFighters.filter((fighter) => !fighter.player.isDead());
    for (const attackerFighter of alive) {
      if (this.finished) break;
      for (const victimFighter of alive) {
        if (this.finished) break;
        if (attackerFighter.team === victimFighter.team) continue;
        const attacker = attackerFighter.player;
        const victim = victimFighter.player;
        if (attacker.isDead() || victim.isDead()) continue;
        const ab = attacker.body as Phaser.Physics.Arcade.Body,
          vb = victim.body as Phaser.Physics.Arcade.Body;
        if (ab.velocity.y > 80 && ab.bottom <= vb.top + 18 && Math.abs(attacker.x - victim.x) < 28) {
          if (!victim.canTakeDamage()) continue;
          const result = victim.takeDamage(1);
          if (result === 'ignored') continue;
          attacker.stompBounce();
          soundEngine.playZombieStomp();
          this.effects.spawnFloatingText(victim.x, victim.y - 34, 'БОНК! -1', '#86efac', 15);
          if (victim.getHealth() <= 0) this.eliminate(victim, 'pvp');
        }
      }
    }
  }

  private checkLavaHits(): void {
    this.fighters.forEach((player) => {
      if (this.finished || player.isDead()) return;
      if (player.y + 18 > this.lava.getY()) {
        const result = player.takeDamage(1);
        // i-frames: no burn, knockback or elimination off an ignored hit.
        if (result === 'ignored') return;
        player.ignite(900);
        const body = player.body as Phaser.Physics.Arcade.Body;
        body.setVelocityY(-520);
        body.setVelocityX(player.x < GAME_WIDTH / 2 ? 180 : -180);
        if (player.getHealth() <= 0) this.eliminate(player, 'lava');
      }
    });
  }

  private spawnArenaPickup(): void {
    const keys = ['heart_pickup', 'powerup_shield', 'powerup_magnet'];
    const key = keys[Phaser.Math.Between(0, 2)];
    const item = this.pickups.create(
      480 + Phaser.Math.Between(-60, 60),
      175,
      key
    ) as Phaser.Physics.Arcade.Sprite;
    item.setData('kind', key === 'heart_pickup' ? 'heart' : key.replace('powerup_', ''));
    this.effects.spawnPickupBurst(480, 175, 0xffd166, 12);
  }

  private eliminate(loser: Player, cause: 'lava' | 'pvp'): void {
    if (this.finished) return;
    const fighter = this.fighterOf(loser);
    if (!fighter || loser.isDead()) return;
    loser.playDeathAnimation(cause);
    fighter.badge.setVisible(false);

    const alliesAlive = this.livingFighters('ALLY').length;
    const enemiesAlive = this.livingFighters('ENEMY').length;

    if (loser === this.p1 && alliesAlive > 0 && !this.p1DeathBannerShown) {
      // P1 is down but the team fight goes on — let the bots finish it.
      this.p1DeathBannerShown = true;
      const banner = createCrispText(
        this,
        480,
        120,
        'ВЫ ПОГИБЛИ — СОЮЗНИКИ СРАЖАЮТСЯ!',
        {
          fontFamily: 'Russo One, Arial',
          fontSize: '22px',
          color: '#7dd3fc',
          align: 'center',
        }
      )
        .setOrigin(0.5)
        .setDepth(800)
        .setScrollFactor(0);
      this.tweens.add({
        targets: banner,
        alpha: 0,
        duration: 500,
        delay: 2600,
        onComplete: () => banner.destroy(),
      });
    }

    if (enemiesAlive === 0 && alliesAlive > 0) this.endMatch(true);
    else if (alliesAlive === 0) this.endMatch(false);
  }

  private endMatch(allyTeamWon: boolean): void {
    if (this.finished) return;
    this.finished = true;
    this.fighters.forEach((player) => player.setControlsEnabled(false));
    soundEngine.stopMusic();
    if (allyTeamWon) soundEngine.playWin();
    else soundEngine.playLose();
    const banner = createCrispText(this, 480, 250, allyTeamWon ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ!', {
      fontFamily: 'Russo One, Arial',
      fontSize: '48px',
      color: allyTeamWon ? '#4ade80' : '#fb7185',
    })
      .setOrigin(0.5)
      .setDepth(800);
    this.tweens.add({ targets: banner, scale: 1.08, duration: 220, yoyo: true, repeat: 2 });
    this.time.delayedCall(950, () => this.scene.start(SCENES.RESULT, this.buildResult(allyTeamWon)));
  }

  private buildResult(allyTeamWon: boolean): GameData {
    const achievements: AchievementId[] = [];
    let lootReward: LootReward | undefined;
    let droppedAxe: WeaponTier | undefined;
    let coins = 0;
    let canAdvanceRound = false;

    const { allyCount, enemyCount } = this.matchConfig;
    const teamResultLabel = allyTeamWon
      ? `ПОБЕДА КОМАНДЫ (${allyCount} vs ${enemyCount})!`
      : `ПОРАЖЕНИЕ КОМАНДЫ (${allyCount} vs ${enemyCount})!`;

    if (allyTeamWon) {
      if (unlockAchievement('pvp_champion')) {
        const a = ACHIEVEMENTS.find((x) => x.id === 'pvp_champion');
        if (a) addCoins(a.rewardCoins);
        achievements.push('pvp_champion');
      }
      // Legacy armor progression: keep unlocking the next armor tier found.
      const nextArmor = (['iron', 'mithril', 'obsidian'] as ArmorTier[]).find(
        (a) => !getUnlockedArmors().includes(a)
      );
      if (nextArmor) unlockArmor(nextArmor);

      let headlineRu = 'СУНДУК ЧЕМПИОНА PVP!';
      let rarityRu: string | undefined = 'Чемпионская добыча';

      if (this.matchConfig.matchKind === 'CHAMPIONSHIP') {
        const round = this.currentRound();
        const total = this.totalRounds();
        const isCup = this.matchConfig.championshipFormat === 'CUP';
        const isCupFinal = isCup && round >= total;
        if (isCup && round < total) {
          coins = Phaser.Math.Between(100, 350);
          canAdvanceRound = true;
          headlineRu = `🏆 РАУНД ${round}/${total} ПРОЙДЕН!`;
        } else {
          // Championship chest: modest for soft matchups, huge for strong
          // ones (Champions / outnumbered allies / Cup Final), capped 3000.
          const strongMatchup =
            isCupFinal ||
            this.effectiveRank === 'CHAMPIONS' ||
            (allyCount === 1 && enemyCount >= 2) ||
            enemyCount > allyCount;
          coins = strongMatchup
            ? Phaser.Math.Between(800, 3000)
            : Phaser.Math.Between(100, 600);
          coins = Math.min(3000, coins);
          headlineRu = isCupFinal ? '🏆 ЧЕМПИОН ЧЕМПИОНАТА!' : '🏆 СУНДУК ЧЕМПИОНАТА!';
          const trophy = rollChampionshipTrophyDrop(getUnlockedWeapons(), isCupFinal);
          if (trophy) {
            unlockWeapon(trophy.id);
            droppedAxe = trophy.id;
            rarityRu = 'Мифический';
            if (unlockAchievement('axe_master')) {
              addCoins(30);
              achievements.push('axe_master');
            }
          }
        }
      } else {
        // SERVER arena: 75–150 base scaled by enemy count and enemy rank.
        const rankMult =
          this.effectiveRank === 'CHAMPIONS'
            ? 1.3
            : this.effectiveRank === 'PROS'
              ? 1.1
              : 0.9;
        const countMult = 1 + (enemyCount - 1) * 0.15;
        const allyFactor =
          allyCount === 1 ? 1.15 : allyCount === 2 ? 1 : allyCount === 3 ? 0.95 : 0.9;
        coins = Phaser.Math.Clamp(
          Math.round(Phaser.Math.Between(75, 150) * rankMult * countMult * allyFactor),
          75,
          150
        );

        const jackpot = allyCount === 1 && enemyCount === 4 && Math.random() < 0.35;
        if (jackpot) {
          coins = Phaser.Math.Between(450, 900);
          headlineRu = '🔥 ДЖЕКПОТ 1 vs 4!';
          rarityRu = 'Легендарный';
        }

        const axe = rollVictoryAxeDrop(this.difficulty, getUnlockedWeapons(), 2.5);
        if (axe) {
          unlockWeapon(axe.id);
          droppedAxe = axe.id;
          if (!jackpot) rarityRu = 'Легендарная добыча';
          if (unlockAchievement('axe_master')) {
            addCoins(30);
            achievements.push('axe_master');
          }
        }
      }

      lootReward = {
        coins,
        unlockedArmor: nextArmor,
        unlockedWeapon: droppedAxe,
        headlineRu,
        rarityRu,
      };
      addCoins(coins);
      soundEngine.playLootChest();
    }

    return {
      difficulty: this.difficulty,
      mode: 'PVP',
      finalTime: this.elapsed,
      won: allyTeamWon,
      coinsCollected: allyTeamWon ? coins : 0,
      newlyUnlockedAchievements: achievements,
      lootReward,
      droppedAxe,
      matchPlayers: this.teamFighters.length,
      matchPlacement: allyTeamWon ? 1 : 2,
      isTwoPlayer: this.isTwoPlayer,
      arenaRobots: this.arenaRobots,
      matchConfig: { ...this.matchConfig },
      seriesStandings: this.seriesStandings.length ? [...this.seriesStandings] : undefined,
      teamResultLabel,
      canAdvanceRound,
      winnerLabel: allyTeamWon
        ? 'ПОБЕДИЛ ИГРОК 1!'
        : this.isTwoPlayer && allyCount === 1 && enemyCount === 1
          ? 'ПОБЕДИЛ ИГРОК 2!'
          : this.arenaRobots
            ? t('robotsWon', 'ПОБЕДИЛА КОМАНДА РОБОТОВ!')
            : enemyCount > 1
              ? 'ПОБЕДИЛА КОМАНДА СОПЕРНИКОВ!'
              : 'ПОБЕДИЛ СОПЕРНИК!',
    };
  }

  private createBackground(): void {
    const g = this.add.graphics();
    g.fillGradientStyle(0x210c24, 0x150817, 0x070510, 0x070510, 1).fillRect(
      0,
      0,
      GAME_WIDTH,
      GAME_HEIGHT
    );
    // Neo-volcanic cavern pillars and arches.
    g.fillStyle(0x160917, 0.95);
    [58, 262, 698, 902].forEach((x, index) => {
      const width = index % 2 === 0 ? 58 : 42;
      g.fillRoundedRect(x - width / 2, 126, width, 430, 18);
      g.fillStyle(0x241022, 0.9);
      g.fillRoundedRect(x - width / 2 - 12, 116, width + 24, 34, 15);
      g.fillStyle(0x160917, 0.95);
    });
    g.lineStyle(16, 0x211024, 0.88);
    g.beginPath();
    g.arc(480, 325, 355, Math.PI * 1.08, Math.PI * 1.92);
    g.strokePath();
    g.lineStyle(5, 0xff6b1a, 0.18);
    g.beginPath();
    g.arc(480, 332, 330, Math.PI * 1.1, Math.PI * 1.9);
    g.strokePath();
    // Warm magma glow pooled along the cavern floor.
    const floorGlow = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    floorGlow.fillStyle(0xff5e1a, 0.16).fillEllipse(480, 585, 920, 88);
    floorGlow.fillStyle(0xffc45e, 0.12).fillEllipse(480, 575, 690, 42);
    this.add.particles(480, 600, 'particle_glow', {
      x: { min: -480, max: 480 },
      speedY: { min: -70, max: -20 },
      scale: { start: 0.12, end: 0 },
      alpha: { start: 0.55, end: 0 },
      lifespan: 1800,
      frequency: 100,
      tint: 0xff8a2a,
      blendMode: Phaser.BlendModes.ADD,
    });
  }

  private createHud(): void {
    this.hud = this.add.graphics().setDepth(600);
    this.leftHudText = createCrispText(this, 20, 12, '', {
      fontSize: '10px',
      color: '#bae6fd',
    }).setDepth(601);
    this.rightHudText = createCrispText(this, 940, 12, '', { fontSize: '10px', color: '#fed7aa' })
      .setOrigin(1, 0)
      .setDepth(601);
    this.hudText = createCrispText(this, 480, 13, '', { fontSize: '13px', color: '#ffd166' })
      .setOrigin(0.5, 0)
      .setDepth(601);
    this.createHudIcon(438, 38, '⏸', () => this.togglePause());
    this.createHudIcon(522, 38, '←', () => {
      soundEngine.stopMusic();
      this.scene.start(SCENES.MENU);
    });
    this.pauseText = createCrispText(this, 480, 290, 'ПАУЗА\nP / Esc — продолжить', {
      fontFamily: 'Russo One, Arial',
      fontSize: '34px',
      color: '#ffd166',
      align: 'center',
    })
      .setOrigin(0.5)
      .setDepth(820)
      .setVisible(false);
  }

  private createHudIcon(x: number, y: number, label: string, onClick: () => void): void {
    const g = this.add.graphics().setDepth(600);
    g.fillStyle(0x101a2c, 0.9).fillRoundedRect(x - 14, y - 11, 28, 22, 7);
    g.lineStyle(1, 0x38bdf8, 0.35).strokeRoundedRect(x - 14, y - 11, 28, 22, 7);
    createCrispText(this, x, y - 1, label, { fontSize: '12px', color: '#e0f2fe' })
      .setOrigin(0.5)
      .setDepth(601);
    this.add
      .zone(x, y, 28, 22)
      .setInteractive({ useHandCursor: true })
      .setDepth(602)
      .on('pointerdown', onClick);
  }

  private modeBadgeText(): string {
    if (this.matchConfig.matchKind === 'CHAMPIONSHIP') {
      return this.matchConfig.championshipFormat === 'CUP'
        ? `🏆 ЧЕМПИОНАТ • РАУНД ${this.currentRound()}/${this.totalRounds()}`
        : '🏆 ЧЕМПИОНАТ';
    }
    return `🌐 СЕРВЕР • ${this.matchConfig.allyCount} vs ${this.matchConfig.enemyCount}`;
  }

  private updateHud(): void {
    this.hud.clear();
    this.hud.fillStyle(0x07111f, 0.82).fillRoundedRect(8, 8, 944, 56, 14);
    this.hud.lineStyle(2, 0x38bdf8, 0.2).strokeRoundedRect(8, 8, 944, 56, 14);
    const timer = Math.floor(this.elapsed / 1000);
    const sudden = this.elapsed >= SUDDEN_DEATH_DELAY_MS ? ' • ВНЕЗАПНАЯ СМЕРТЬ!' : '';
    this.hudText.setText(
      `${this.modeBadgeText()}  ${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}${sudden}`
    );
    const drawHealth = (x: number, health: number, maxHealth: number, alignRight = false) => {
      const ratio = maxHealth > 0 ? Math.max(0, health) / maxHealth : 0;
      this.hud.fillStyle(0x17243a, 1).fillRoundedRect(x, 27, 236, 13, 7);
      this.hud
        .fillStyle(0xef4444, 1)
        .fillRoundedRect(alignRight ? x + 236 * (1 - ratio) : x, 27, 236 * ratio, 13, 7);
    };

    const allies = this.teamFighters.filter((fighter) => fighter.team === 'ALLY');
    const enemies = this.teamFighters.filter((fighter) => fighter.team === 'ENEMY');
    const alliesAlive = allies.filter((fighter) => !fighter.player.isDead()).length;
    const enemiesAlive = enemies.filter((fighter) => !fighter.player.isDead()).length;

    drawHealth(
      20,
      allies.reduce((sum, fighter) => sum + Math.max(0, fighter.player.getHealth()), 0),
      allies.reduce((sum, fighter) => sum + fighter.player.getMaxHealth(), 0)
    );
    const p1Weapon = getWeaponById(this.p1.getWeaponTier());
    this.leftHudText.setText(
      `СОЮЗНИКИ ${alliesAlive}/${allies.length}   🛡 ${this.p1.getArmor()}/${this.p1.getMaxArmor()}   ${p1Weapon.kind === 'axe' ? '🪓' : '⚔'} ${p1Weapon.nameRu}`
    );

    drawHealth(
      704,
      enemies.reduce((sum, fighter) => sum + Math.max(0, fighter.player.getHealth()), 0),
      enemies.reduce((sum, fighter) => sum + fighter.player.getMaxHealth(), 0),
      true
    );
    this.rightHudText.setText(
      `СОПЕРНИКИ ${enemiesAlive}/${enemies.length} • ${RANK_LABEL_RU[this.effectiveRank]}`
    );
  }
}
