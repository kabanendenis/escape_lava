import Phaser from 'phaser';
import {
  ACHIEVEMENTS,
  CAMERA,
  DIFFICULTIES,
  FLOOR_HEIGHT,
  GAME_HEIGHT,
  GAME_WIDTH,
  LAVA,
  POWERUP,
  SCENES,
  TILE_SIZE,
  getArmorById,
  getBiomeById,
  getBiomeForFloor,
  getWeaponById,
  isAxeWeapon,
  rollVictoryAxeDrop,
} from '../config';
import {
  AchievementId,
  DifficultyLevel,
  DifficultySettings,
  GameData,
  GameMode,
  GameState,
  GhostSample,
  PowerUpKind,
  CustomLevelData,
} from '../types';
import { ScoreManager, soundEngine } from '../managers';
import { Player } from '../entities/Player';
import { Zombie } from '../entities/Zombie';
import { Lava } from '../entities/Lava';
import { LevelGenerator } from '../systems/LevelGenerator';
import { EffectsManager } from '../systems/EffectsManager';
import { ParallaxBackground } from '../systems/ParallaxBackground';
import { HUD } from '../ui/HUD';
import { TouchControls } from '../ui/TouchControls';
import { createCrispButton } from '../ui/uiHelpers';
import {
  SeededRandom,
  addCoins,
  getDailyBestTime,
  getDailyDateKey,
  getGhost,
  getSelectedSkin,
  hashStringToSeed,
  saveDailyBestTime,
  saveEndlessBestFloor,
  saveGhost,
  unlockAchievement,
  getSelectedArmor,
  getSelectedWeapon,
  getArmorPlateBonus,
  getUnlockedWeapons,
  unlockWeapon,
  gridColToX,
  gridRowToY,
} from '../utils';

type InputState = {
  left: boolean;
  right: boolean;
  jump: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
};

export class GameScene extends Phaser.Scene {
  private player!: Player;
  private lava!: Lava;
  private levelGenerator!: LevelGenerator;
  private hud!: HUD;
  private touchControls!: TouchControls;
  private scoreManager!: ScoreManager;
  private effects!: EffectsManager;
  private parallax!: ParallaxBackground;

  private difficulty!: DifficultyLevel;
  private difficultySettings!: DifficultySettings;
  private mode: GameMode = 'CLASSIC';
  private gameState: GameState = GameState.PLAYING;
  private rng?: SeededRandom;

  private platforms!: Phaser.Physics.Arcade.StaticGroup;
  private movingPlatforms!: Phaser.Physics.Arcade.Group;
  private ladders!: Phaser.Physics.Arcade.StaticGroup;
  private portals!: Phaser.Physics.Arcade.Group;
  private heartPickups!: Phaser.Physics.Arcade.Group;
  private coins!: Phaser.Physics.Arcade.Group;
  private powerUps!: Phaser.Physics.Arcade.Group;
  private fireballs!: Phaser.Physics.Arcade.Group;
  private zombies!: Phaser.Physics.Arcade.Group;
  private zombiesDefeated = 0;
  private customLevel?: CustomLevelData;
  private returnToEditor = false;
  private attackWasPressed = false;
  private physicalKeys = new Set<string>();
  private finishLine?: Phaser.GameObjects.Image;

  private isPaused = false;
  private pauseOverlay!: Phaser.GameObjects.Container;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;

  private coinCount = 0;
  private comboCount = 0;
  private maxCombo = 0;
  private comboBonusCoins = 0;
  private lastCoinTime = -99999;
  private maxFloor = 1;
  private currentBiomeId = '';
  private biomeBanner?: Phaser.GameObjects.Text;
  private countdownText?: Phaser.GameObjects.Text;
  private lastCountdownSecond = -1;
  private countdownGoTimer = 0;
  private standingMovingPlatform?: Phaser.Physics.Arcade.Sprite;
  private fireballTimer = 5200;
  private fireballWarning?: Phaser.GameObjects.Text;
  private ghostSamples: GhostSample[] = [];
  private recordedGhost: GhostSample[] = [];
  private ghostSprite?: Phaser.GameObjects.Sprite;
  private ghostRecordTimer = 0;
  private runFinished = false;
  private deathCause: 'lava' | 'zombie' = 'lava';

  constructor() {
    super({ key: SCENES.GAME });
  }

  init(data: GameData): void {
    this.difficulty = data.difficulty || DifficultyLevel.NORMAL;
    this.mode = data.mode ?? 'CLASSIC';
    const normal = DIFFICULTIES[DifficultyLevel.NORMAL];
    if (this.mode === 'DAILY') {
      this.difficulty = DifficultyLevel.NORMAL;
      this.difficultySettings = { ...normal, targetFloors: 40 };
      this.rng = new SeededRandom(hashStringToSeed(getDailyDateKey()));
    } else if (this.mode === 'ENDLESS') {
      this.difficultySettings = { ...normal, hearts: 5, lavaSpeed: 24, targetFloors: 999999 };
      this.rng = new SeededRandom(Date.now() % 2147483647);
    } else if (this.mode === 'CUSTOM' && data.customLevel) {
      this.difficultySettings = {
        ...normal,
        hearts: data.customLevel.hearts,
        lavaSpeed: data.customLevel.lavaSpeed,
        targetFloors: data.customLevel.targetFloors,
      };
      this.rng = new SeededRandom(hashStringToSeed(data.customLevel.id));
    } else {
      this.difficultySettings = DIFFICULTIES[this.difficulty];
      this.rng = undefined;
    }
    this.gameState = GameState.PLAYING;
    this.isPaused = false;
    this.coinCount = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.comboBonusCoins = 0;
    this.lastCoinTime = -99999;
    this.maxFloor = 1;
    this.currentBiomeId = '';
    this.lastCountdownSecond = -1;
    this.countdownGoTimer = 0;
    this.fireballTimer = 5200;
    this.ghostSamples = [];
    this.recordedGhost = [];
    this.ghostRecordTimer = 0;
    this.runFinished = false;
    this.standingMovingPlatform = undefined;
    this.zombiesDefeated = 0;
    this.customLevel = data.customLevel;
    this.returnToEditor = !!data.returnToEditor;
    this.attackWasPressed = false;
  }

  create(): void {
    this.effects = new EffectsManager(this);
    this.parallax = new ParallaxBackground(this);
    this.createGroups();
    this.createLevelGenerator();
    this.createPlayer();
    this.createLava();
    this.createFinishLine();
    this.setupCamera();
    this.setupCollisions();
    this.createHUD();
    this.createTouchControls();
    this.createPauseOverlay();
    this.setupInput();
    this.createCountdownText();
    this.setupGhost();

    this.scoreManager = new ScoreManager(this.difficulty);
    this.scoreManager.start();
    soundEngine.startMusic();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      soundEngine.stopMusic();
      soundEngine.setPaused(false);
    });
  }

  private createGroups(): void {
    this.platforms = this.physics.add.staticGroup();
    this.movingPlatforms = this.physics.add.group();
    this.ladders = this.physics.add.staticGroup();
    this.portals = this.physics.add.group();
    this.heartPickups = this.physics.add.group();
    this.coins = this.physics.add.group();
    this.powerUps = this.physics.add.group();
    this.fireballs = this.physics.add.group();
    this.zombies = this.physics.add.group();
  }

  private createLevelGenerator(): void {
    this.levelGenerator = new LevelGenerator(
      this,
      this.platforms,
      this.movingPlatforms,
      this.ladders,
      this.portals,
      this.heartPickups,
      this.coins,
      this.powerUps,
      this.zombies,
      this.difficultySettings,
      { mode: this.mode, rng: this.rng }
    );
    if (this.mode === 'CUSTOM' && this.customLevel) this.buildCustomLevel(this.customLevel);
    else this.levelGenerator.generateInitialLevel();
  }

  private createPlayer(): void {
    this.player = new Player(
      this,
      GAME_WIDTH / 2,
      GAME_HEIGHT - TILE_SIZE - 20.94,
      this.difficultySettings.hearts,
      getSelectedSkin(),
      this.effects,
      getSelectedArmor(),
      getSelectedWeapon(),
      getArmorPlateBonus()
    );
  }

  private createLava(): void {
    this.lava = new Lava(
      this,
      GAME_HEIGHT + LAVA.HEIGHT,
      this.difficultySettings.lavaSpeed,
      this.difficultySettings.lavaColor,
      4000
    );
  }

  private getFinishY(): number {
    if (this.mode === 'CUSTOM' && this.customLevel) {
      return gridRowToY(this.customLevel.targetFloors * 4);
    }
    return -(this.difficultySettings.targetFloors * FLOOR_HEIGHT - GAME_HEIGHT / 2);
  }

  private createFinishLine(): void {
    if (this.mode === 'ENDLESS') {
      return;
    }
    const finishY = this.getFinishY();
    this.finishLine = this.add.image(GAME_WIDTH / 2, finishY, 'finish_gate');
    this.finishLine.setOrigin(0.5, 1);
  }

  private setupCamera(): void {
    const topY =
      this.mode === 'ENDLESS'
        ? -600000
        : -(this.difficultySettings.targetFloors * FLOOR_HEIGHT) - 200;
    const height = GAME_HEIGHT - topY;
    this.physics.world.setBounds(0, topY, GAME_WIDTH, height + 200);
    this.cameras.main.setBounds(0, topY, GAME_WIDTH, height);
    this.cameras.main.startFollow(this.player, true, CAMERA.LERP_X, CAMERA.LERP_Y);
    this.cameras.main.setDeadzone(CAMERA.DEADZONE_WIDTH, CAMERA.DEADZONE_HEIGHT);
    this.cameras.main.setFollowOffset(0, CAMERA.LOOK_AHEAD_Y);
  }

  private setupCollisions(): void {
    this.physics.add.collider(
      this.player,
      this.platforms,
      this.handlePlatformCollision.bind(this) as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
    this.physics.add.collider(
      this.player,
      this.movingPlatforms,
      this.handlePlatformCollision.bind(this) as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
    this.physics.add.overlap(this.player, this.ladders, (_player, ladder) => {
      this.player.setNearLadder(ladder as Phaser.Physics.Arcade.Sprite);
    });
    this.physics.add.overlap(
      this.player,
      this.portals,
      this.handlePortalCollision.bind(this) as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
    this.physics.add.overlap(
      this.player,
      this.heartPickups,
      this.handleHeartPickup.bind(this) as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
    this.physics.add.overlap(
      this.player,
      this.coins,
      this.handleCoinPickup.bind(this) as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
    this.physics.add.overlap(
      this.player,
      this.powerUps,
      this.handlePowerUpPickup.bind(this) as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
    this.physics.add.overlap(this.player, this.zombies, (_p, z) =>
      this.handleZombieOverlap(z as Zombie)
    );
    this.physics.add.overlap(
      this.player,
      this.fireballs,
      this.handleFireballHit.bind(this) as Phaser.Types.Physics.Arcade.ArcadePhysicsCallback,
      undefined,
      this
    );
  }

  private handlePlatformCollision(
    _player: Phaser.GameObjects.GameObject,
    platformObject: Phaser.GameObjects.GameObject
  ): void {
    const platform = platformObject as Phaser.Physics.Arcade.Sprite;
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body;
    if (!playerBody.touching.down) {
      return;
    }
    const kind = platform.getData('kind') as string | undefined;
    if (kind === 'moving') {
      this.standingMovingPlatform = platform;
    } else if (kind === 'bouncy') {
      const cooldown = (platform.getData('bounceCooldown') as number | undefined) ?? 0;
      if (this.time.now >= cooldown) {
        platform.setData('bounceCooldown', this.time.now + 450);
        this.player.bounce();
        this.effects.spawnFloatingText(platform.x, platform.y - 38, 'БАТУТ!', '#4ade80', 19);
        this.tweens.add({
          targets: platform,
          scaleY: 0.72,
          duration: 80,
          yoyo: true,
          ease: 'Quad.easeOut',
        });
      }
    } else if (kind === 'crumbling' && !platform.getData('crumbling')) {
      platform.setData('crumbling', true);
      const origX = platform.x;
      soundEngine.playCrumble();
      this.tweens.add({
        targets: platform,
        x: origX + 3,
        duration: 45,
        yoyo: true,
        repeat: 9,
      });
      this.time.delayedCall(550, () => {
        if (!this.scene.isActive() || !platform.active) return;
        this.effects.spawnCrumbleDebris(platform.x, platform.y, platform.displayWidth);
        platform.disableBody(true, true);
        this.time.delayedCall(3200, () => {
          if (!this.scene.isActive() || !platform.scene) return;
          platform.setX(origX);
          platform.enableBody(false, origX, platform.y, true, true);
          platform.refreshBody();
          const body = platform.body as Phaser.Physics.Arcade.StaticBody;
          body.checkCollision.up = true;
          body.checkCollision.down = false;
          body.checkCollision.left = false;
          body.checkCollision.right = false;
          platform.setData('crumbling', false);
          platform.setAlpha(1);
        });
      });
    }
  }

  private handlePortalCollision(
    _player: Phaser.GameObjects.GameObject,
    portalObject: Phaser.GameObjects.GameObject
  ): void {
    const portal = portalObject as Phaser.Physics.Arcade.Sprite;
    const targetY = portal.getData('targetY') as number | undefined;
    const targetX = portal.getData('targetX') as number | undefined;
    if (targetY === undefined || this.player.isInPortalCooldown()) {
      return;
    }
    this.effects.spawnPortalWarp(portal.x, portal.y, 0x38bdf8);
    this.player.teleport(targetX ?? this.player.x, targetY);
    this.effects.spawnPortalWarp(this.player.x, this.player.y, 0xff2a6d);
    soundEngine.playPortal();
  }

  private handleHeartPickup(
    _player: Phaser.GameObjects.GameObject,
    heartObject: Phaser.GameObjects.GameObject
  ): void {
    const heart = heartObject as Phaser.Physics.Arcade.Sprite;
    this.player.heal(1);
    this.effects.spawnPickupBurst(heart.x, heart.y, 0xfb7185, 10);
    this.effects.spawnFloatingText(heart.x, heart.y - 20, '+♥', '#fb7185', 21);
    heart.destroy();
    soundEngine.playHeart();
  }

  private handleCoinPickup(
    _player: Phaser.GameObjects.GameObject,
    coinObject: Phaser.GameObjects.GameObject
  ): void {
    const coin = coinObject as Phaser.Physics.Arcade.Sprite;
    const now = this.time.now;
    this.comboCount = now - this.lastCoinTime <= 2500 ? this.comboCount + 1 : 1;
    this.lastCoinTime = now;
    this.maxCombo = Math.max(this.maxCombo, this.comboCount);
    this.coinCount += 1;
    if (this.comboCount >= 3 && this.comboCount % 3 === 0) {
      this.comboBonusCoins += 1;
      this.effects.spawnFloatingText(
        coin.x,
        coin.y - 25,
        `КОМБО x${this.comboCount}!`,
        '#facc15',
        18
      );
    }
    this.effects.spawnPickupBurst(coin.x, coin.y, 0xffd166, 7);
    coin.destroy();
    this.lava.applySlow(1000);
    soundEngine.playCoin(this.comboCount);
  }

  private handlePowerUpPickup(
    _player: Phaser.GameObjects.GameObject,
    powerObject: Phaser.GameObjects.GameObject
  ): void {
    const powerUp = powerObject as Phaser.Physics.Arcade.Sprite;
    const kind = powerUp.getData('kind') as PowerUpKind;
    if (kind === 'shield') {
      this.player.grantShield();
      this.effects.spawnFloatingText(powerUp.x, powerUp.y - 24, 'ЩИТ!', '#67e8f9');
    } else if (kind === 'magnet') {
      this.player.grantMagnet(POWERUP.MAGNET_DURATION_MS);
      this.effects.spawnFloatingText(powerUp.x, powerUp.y - 24, 'МАГНИТ!', '#f0abfc');
    } else {
      this.lava.applyFreeze(POWERUP.FREEZE_DURATION_MS);
      this.effects.spawnFloatingText(powerUp.x, powerUp.y - 24, 'ЗАМОРОЗКА!', '#a5f3fc');
    }
    this.effects.spawnPickupBurst(
      powerUp.x,
      powerUp.y,
      kind === 'shield' ? 0x67e8f9 : kind === 'magnet' ? 0xf0abfc : 0xa5f3fc,
      12
    );
    soundEngine.playPowerUp(kind);
    powerUp.destroy();
  }

  private handleFireballHit(
    _player: Phaser.GameObjects.GameObject,
    fireballObject: Phaser.GameObjects.GameObject
  ): void {
    const fireball = fireballObject as Phaser.Physics.Arcade.Sprite;
    if (!fireball.active) return;
    fireball.destroy();
    if (!this.player.canTakeDamage()) return;
    const hadShield = this.player.hasActiveShield();
    this.deathCause = 'lava';
    const outcome = this.player.takeDamage(this.difficultySettings.damagePerHit);
    if (outcome !== 'ignored') this.player.ignite(900);
    if (outcome === 'armor') this.player.knockback();
    if (!hadShield && outcome === 'health') {
      this.player.knockback();
      this.effects.flashDamage();
      this.effects.triggerHitStop();
      soundEngine.playHurt();
    }
  }

  private createHUD(): void {
    this.hud = new HUD(this, this.difficultySettings.hearts, {
      onTogglePause: () => this.togglePause(),
      onToggleSound: () => {
        soundEngine.setSoundMuted(!soundEngine.isSoundMuted());
        this.hud.setAudioLabels(soundEngine.isSoundMuted(), soundEngine.isMusicMuted());
      },
      onToggleMusic: () => {
        soundEngine.setMusicMuted(!soundEngine.isMusicMuted());
        if (!soundEngine.isMusicMuted()) soundEngine.startMusic();
        this.hud.setAudioLabels(soundEngine.isSoundMuted(), soundEngine.isMusicMuted());
      },
    });
    this.hud.setAudioLabels(soundEngine.isSoundMuted(), soundEngine.isMusicMuted());
  }

  private createTouchControls(): void {
    this.touchControls = new TouchControls(this, this.player.getWeaponTier() !== 'none');
  }

  private createPauseOverlay(): void {
    this.pauseOverlay = this.add
      .container(GAME_WIDTH / 2, GAME_HEIGHT / 2)
      .setScrollFactor(0)
      .setDepth(1000)
      .setVisible(false);
    const dim = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x030712, 0.72);
    const card = this.add.graphics();
    card.fillStyle(0x0b1220, 0.9).fillRoundedRect(-155, -165, 310, 330, 24);
    card.lineStyle(2, 0x38bdf8, 0.32).strokeRoundedRect(-155, -165, 310, 330, 24);
    card.lineStyle(1, 0xff8a2a, 0.35).strokeRoundedRect(-147, -157, 294, 314, 19);
    const pauseText = this.add
      .text(0, -126, 'ПАУЗА', {
        fontFamily: 'Russo One, Arial Black, Arial',
        resolution: 2,
        fontSize: '39px',
        color: '#fff7ed',
        stroke: '#050814',
        strokeThickness: 5,
      })
      .setOrigin(0.5);
    const resumeBtn = this.createPauseButton(0, -54, 'Продолжить', () => this.togglePause());
    const restartBtn = this.createPauseButton(0, 4, 'Заново', () => this.restartGame());
    const menuBtn = this.createPauseButton(0, 62, this.returnToEditor ? 'В редактор' : 'Меню', () =>
      this.goToMenu()
    );
    const soundBtn = this.createPauseButton(-48, 124, 'Звук', () => {
      soundEngine.setSoundMuted(!soundEngine.isSoundMuted());
      this.hud.setAudioLabels(soundEngine.isSoundMuted(), soundEngine.isMusicMuted());
    });
    soundBtn.setScale(0.72);
    const musicBtn = this.createPauseButton(52, 124, 'Музыка', () => {
      soundEngine.setMusicMuted(!soundEngine.isMusicMuted());
      if (!soundEngine.isMusicMuted()) soundEngine.startMusic();
      this.hud.setAudioLabels(soundEngine.isSoundMuted(), soundEngine.isMusicMuted());
    });
    musicBtn.setScale(0.72);
    this.pauseOverlay.add([
      dim,
      card,
      pauseText,
      resumeBtn,
      restartBtn,
      menuBtn,
      soundBtn,
      musicBtn,
    ]);
  }

  private createPauseButton(
    x: number,
    y: number,
    text: string,
    callback: () => void
  ): Phaser.GameObjects.Container {
    return createCrispButton(this, {
      x,
      y,
      width: 180,
      height: 45,
      label: text,
      fontSize: 18,
      fillColor: 0x17243a,
      hoverFillColor: 0x27486d,
      borderColor: 0x38bdf8,
      radius: 12,
      onClick: callback,
    });
  }

  private setupInput(): void {
    this.cursors = this.input.keyboard?.createCursorKeys();
    const keydown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (
        !editing &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code)
      ) {
        event.preventDefault();
      }
      if (!editing && (event.code === 'KeyP' || event.code === 'Escape')) this.togglePause();
      if (!editing && event.code === 'KeyR' && this.gameState === GameState.PLAYING)
        this.restartGame();
      this.physicalKeys.add(event.code);
    };
    const keyup = (event: KeyboardEvent) => this.physicalKeys.delete(event.code);
    const blur = () => this.physicalKeys.clear();
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', blur);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', blur);
      this.physicalKeys.clear();
    });
    this.input.keyboard?.on('keydown-ESC', () => this.togglePause());
    this.input.keyboard?.on('keydown-P', () => this.togglePause());
    this.input.keyboard?.on('keydown-R', () => {
      if (this.gameState === GameState.PLAYING) this.restartGame();
    });
    const unlock = () => {
      soundEngine.unlock();
      soundEngine.startMusic();
    };
    this.input.once('pointerdown', unlock);
    this.input.keyboard?.once('keydown', unlock);
  }

  private createCountdownText(): void {
    this.countdownText = this.add
      .text(GAME_WIDTH / 2, GAME_HEIGHT * 0.34, '', {
        fontFamily: 'Arial Black, Arial',
        resolution: 2,
        fontSize: '56px',
        color: '#fff7ed',
        stroke: '#7c2d12',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(920);
  }

  private setupGhost(): void {
    if (this.mode !== 'CLASSIC') {
      return;
    }
    this.ghostSamples = getGhost(this.difficulty) ?? [];
    if (this.ghostSamples.length > 1) {
      this.ghostSprite = this.add.sprite(
        this.player.x,
        this.player.y,
        `skin_${this.player.getSkinId()}_idle_0`
      );
      this.ghostSprite.setTint(0x93c5fd).setAlpha(0.32).setDepth(90);
    }
  }

  private togglePause(): void {
    if (this.gameState !== GameState.PLAYING) return;
    this.isPaused = !this.isPaused;
    this.pauseOverlay.setVisible(this.isPaused);
    soundEngine.setPaused(this.isPaused);
    if (this.isPaused) {
      this.physics.pause();
      this.scoreManager.stop();
    } else {
      this.physics.resume();
      this.scoreManager.resume();
    }
  }

  private restartGame(): void {
    soundEngine.playUiClick();
    this.scene.restart({
      difficulty: this.difficulty,
      mode: this.mode,
      customLevel: this.customLevel,
      returnToEditor: this.returnToEditor,
    } as GameData);
  }

  private goToMenu(): void {
    if (this.returnToEditor && this.customLevel) {
      this.scene.start(SCENES.EDITOR, { level: this.customLevel });
      return;
    }
    this.scene.start(SCENES.MENU);
  }

  update(time: number, delta: number): void {
    if (this.isPaused || this.gameState !== GameState.PLAYING) {
      return;
    }

    this.scoreManager.update(delta);
    const input = this.getInput();
    this.player.handleInput(input);
    this.player.update(delta);
    this.resolvePlatformLandings();
    this.lava.update(delta);
    this.updateMovingPlatforms(delta);
    for (const child of this.zombies.getChildren()) (child as Zombie).update(delta);
    this.handleAttackInput(input);
    this.updateCountdown();
    this.updateComboTimeout();
    this.updateMagnet();
    this.updateFireballs(delta);
    this.updateGhost(delta);
    this.recordGhost(delta);

    if (this.mode !== 'CUSTOM') this.levelGenerator.update(this.cameras.main.scrollY);
    this.checkLavaCollision();
    this.checkWinCondition();
    this.checkLoseCondition();

    const floor = this.getCurrentFloor();
    this.maxFloor = Math.max(this.maxFloor, floor);
    this.updateEndlessSpeed();
    this.updateBiomeBanner(floor);

    const lavaDistance = Math.max(0, this.lava.getY() - this.player.y);
    const danger = Phaser.Math.Clamp(1 - lavaDistance / GAME_HEIGHT, 0, 1);
    this.effects.updateDangerVignette(danger, time);
    soundEngine.setDangerLevel(danger);
    this.player.setLavaProximity(danger);
    this.parallax.update(this.cameras.main.scrollY, floor, delta, this.customLevel?.biome);

    const finishY = this.getFinishY();
    this.hud.update({
      health: this.player.getHealth(),
      maxHealth: this.player.getMaxHealth(),
      timeText: this.scoreManager.getFormattedTime(true),
      floor,
      targetFloors: this.difficultySettings.targetFloors,
      isEndless: this.mode === 'ENDLESS',
      biomeName: this.customLevel
        ? getBiomeById(this.customLevel.biome).nameRu
        : getBiomeForFloor(floor).nameRu,
      coins: this.coinCount,
      combo: this.comboCount,
      hasShield: this.player.hasActiveShield(),
      magnetMs: this.player.getMagnetRemaining(),
      freezeMs: this.lava.getFreezeRemaining(),
      playerY: this.player.y,
      lavaY: this.lava.getY(),
      finishY:
        this.mode === 'ENDLESS' ? GAME_HEIGHT - 100 - (this.maxFloor + 20) * FLOOR_HEIGHT : finishY,
      startY: GAME_HEIGHT - 100,
      lavaFrozen: this.lava.isFrozen(),
      armor: this.player.getArmor(),
      maxArmor: this.player.getMaxArmor(),
      armorColor: getArmorById(this.player.getArmorTier()).colorHex,
      weaponName:
        this.player.getWeaponTier() === 'none'
          ? ''
          : `${isAxeWeapon(this.player.getWeaponTier()) ? '🪓 ' : ''}${getWeaponById(this.player.getWeaponTier()).nameRu.replace(' меч', '').replace(' топор', '')}`,
      weaponColor: getWeaponById(this.player.getWeaponTier()).colorHex,
    });
    this.player.clearNearLadder();
  }

  private getInput(): InputState {
    const touchInput = this.touchControls.getInput();
    const pad = this.input.gamepad?.getPad(0);
    const down = (code: string) => this.physicalKeys.has(code);
    return {
      left:
        down('ArrowLeft') ||
        down('KeyA') ||
        !!this.cursors?.left.isDown ||
        !!pad?.left ||
        touchInput.left,
      right:
        down('ArrowRight') ||
        down('KeyD') ||
        !!this.cursors?.right.isDown ||
        !!pad?.right ||
        touchInput.right,
      jump:
        down('Space') ||
        down('ArrowUp') ||
        down('KeyW') ||
        !!this.cursors?.space?.isDown ||
        !!this.cursors?.up.isDown ||
        !!pad?.A ||
        touchInput.jump,
      up:
        down('ArrowUp') || down('KeyW') || !!this.cursors?.up.isDown || !!pad?.up || touchInput.up,
      down:
        down('ArrowDown') ||
        down('KeyS') ||
        !!this.cursors?.down.isDown ||
        !!pad?.down ||
        touchInput.down,
      attack:
        down('KeyF') ||
        down('KeyE') ||
        down('KeyX') ||
        down('ShiftLeft') ||
        down('ShiftRight') ||
        !!pad?.X ||
        touchInput.attack,
    };
  }

  private resolvePlatformLandings(): void {
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    if (!body.allowGravity || body.velocity.y < 0) {
      this.player.updatePreviousBottom();
      return;
    }
    const previousBottom = this.player.getPreviousBottom();
    const resolveGroup = (
      group: Phaser.Physics.Arcade.Group | Phaser.Physics.Arcade.StaticGroup
    ) => {
      for (const child of group.getChildren()) {
        const platform = child as Phaser.Physics.Arcade.Sprite;
        if (!platform.active || Math.abs(platform.y - this.player.y) > 96) continue;
        const platformBody = platform.body as
          | Phaser.Physics.Arcade.Body
          | Phaser.Physics.Arcade.StaticBody;
        const top = platformBody.y;
        const horizontalOverlap =
          body.x + body.width > platformBody.x && body.x < platformBody.x + platformBody.width;
        if (!horizontalOverlap || previousBottom > top + 4 || body.y + body.height < top) continue;
        const overlap = body.y + body.height - top;
        if (overlap < 0) continue;
        this.player.y -= overlap;
        body.y -= overlap;
        body.setVelocityY(0);
        body.blocked.down = true;
        body.touching.down = true;
        this.handlePlatformCollision(this.player, platform);
        this.player.updatePreviousBottom();
        return;
      }
    };
    resolveGroup(this.platforms);
    resolveGroup(this.movingPlatforms);
    this.player.updatePreviousBottom();
  }

  private handleZombieOverlap(zombie: Zombie): void {
    if (!zombie.active) return;
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body,
      zombieBody = zombie.body as Phaser.Physics.Arcade.Body;
    if (playerBody.velocity.y > -20 && playerBody.y + playerBody.height <= zombieBody.y + 24) {
      this.player.stompBounce();
      soundEngine.playZombieStomp();
      const result = zombie.takeHit(this.player.getArmorTier() === 'obsidian' ? 2 : 1, 0);
      if (result.killed) this.onZombieKilled(zombie);
      else this.effects.spawnFloatingText(zombie.x, zombie.y - 24, 'БОНК!', '#86efac', 16);
      return;
    }
    if (!this.player.canTakeDamage()) return;
    zombie.triggerAttackAnimation(this.player.x);
    this.deathCause = 'zombie';
    const outcome = this.player.takeDamage(zombie.getContactDamage());
    if (outcome === 'health') {
      this.player.knockback();
      const body = this.player.body as Phaser.Physics.Arcade.Body;
      body.setVelocityX((this.player.x < zombie.x ? -1 : 1) * 230);
      this.effects.flashDamage();
      this.effects.triggerHitStop();
      soundEngine.playHurt();
    }
  }
  private handleAttackInput(input: InputState): void {
    if (!input.attack || this.attackWasPressed) {
      this.attackWasPressed = input.attack;
      return;
    }
    this.attackWasPressed = true;
    const slash = this.player.tryAttack();
    if (!slash) return;
    for (const child of this.zombies.getChildren()) {
      const z = child as Zombie;
      if (!z.active || Math.abs(z.x - slash.x) > slash.range * 0.65 || Math.abs(z.y - slash.y) > 46)
        continue;
      const r = z.takeHit(slash.damage, slash.facing * (slash.knockback / 12));
      if (r.killed) this.onZombieKilled(z);
      else if (slash.isCrit)
        this.effects.spawnFloatingText(z.x, z.y - 24, `КРИТ! -${slash.damage}`, '#ff6b1a', 20);
      else this.effects.spawnFloatingText(z.x, z.y - 24, `-${slash.damage}`, '#fbbf24', 16);
    }
    if (slash.canDeflectFireball) {
      for (const child of this.fireballs.getChildren()) {
        const fireball = child as Phaser.Physics.Arcade.Sprite;
        if (
          !fireball.active ||
          Math.abs(fireball.x - slash.x) > slash.range * 0.65 ||
          Math.abs(fireball.y - slash.y) > 46
        )
          continue;
        const fx = fireball.x;
        const fy = fireball.y;
        fireball.destroy();
        this.coinCount += 2;
        this.effects.spawnPickupBurst(fx, fy, 0xffb703, 8);
        this.effects.spawnFloatingText(fx, fy, 'ОТБИТО! +2🪙', '#ffd166', 16);
        soundEngine.playZombieStomp();
      }
    }
  }
  private onZombieKilled(zombie: Zombie): void {
    const reward = zombie.getCoinReward();
    this.coinCount += reward;
    this.zombiesDefeated += 1;
    this.effects.spawnZombiePoof(zombie.x, zombie.y, 0x4ade80);
    this.effects.spawnZombieDefeat(zombie.x, zombie.y, 0x4ade80);
    this.effects.spawnFloatingText(zombie.x, zombie.y - 22, `+${reward} 🪙`, '#4ade80', 18);
    soundEngine.playZombieDefeat();
    zombie.destroy();
  }
  private buildCustomLevel(level: CustomLevelData): void {
    const createStaticPlatform = (
      x: number,
      y: number,
      width: number,
      type: 'platform' | 'crumbling' | 'bouncy'
    ) => {
      const clampedWidth = Math.max(1, Math.min(6, Math.round(width)));
      const key =
        type === 'platform'
          ? `plat_${level.biome}_w${clampedWidth}`
          : `plat_${type === 'crumbling' ? 'crumble' : 'bouncy'}_w${Math.max(2, Math.min(4, clampedWidth))}`;
      const platform = this.platforms.create(x, y, key) as Phaser.Physics.Arcade.Sprite;
      platform.setData('kind', type === 'platform' ? 'normal' : type);
      platform.refreshBody();
      const body = platform.body as Phaser.Physics.Arcade.StaticBody;
      body.checkCollision.up = true;
      body.checkCollision.down = false;
      body.checkCollision.left = false;
      body.checkCollision.right = false;
      return platform;
    };
    const ground = this.platforms.create(
      GAME_WIDTH / 2,
      GAME_HEIGHT - TILE_SIZE / 2,
      'plat_ground'
    ) as Phaser.Physics.Arcade.Sprite;
    ground.setDisplaySize(GAME_WIDTH, TILE_SIZE);
    ground.refreshBody();
    ground.setData('kind', 'ground');
    const groundBody = ground.body as Phaser.Physics.Arcade.StaticBody;
    groundBody.checkCollision.up = true;
    groundBody.checkCollision.down = false;
    groundBody.checkCollision.left = false;
    groundBody.checkCollision.right = false;

    for (const object of level.objects) {
      const x = gridColToX(object.col);
      const y = gridRowToY(object.row);
      if (object.type === 'platform' || object.type === 'crumbling' || object.type === 'bouncy') {
        createStaticPlatform(x, y, object.width ?? 3, object.type);
      } else if (object.type === 'moving') {
        const width = Math.max(2, Math.min(4, object.width ?? 3));
        const platform = this.movingPlatforms.create(
          x,
          y,
          `plat_moving_w${width}`
        ) as Phaser.Physics.Arcade.Sprite;
        platform.setData('kind', 'moving');
        platform.setData('minX', Math.max(48, x - TILE_SIZE * 3));
        platform.setData('maxX', Math.min(GAME_WIDTH - 48, x + TILE_SIZE * 3));
        platform.setData('moveSpeed', 82);
        platform.setData('direction', 1);
        platform.setData('prevX', x);
        const body = platform.body as Phaser.Physics.Arcade.Body;
        body.setAllowGravity(false);
        body.setImmovable(true);
        body.checkCollision.up = true;
        body.checkCollision.down = false;
        body.checkCollision.left = false;
        body.checkCollision.right = false;
      } else if (object.type === 'portal') {
        const targetY = gridRowToY(object.row + 12);
        const targetX = Phaser.Math.Clamp(x, 96, GAME_WIDTH - 96);
        createStaticPlatform(targetX, targetY, 3, 'platform');
        const portal = this.portals.create(x, y, 'portal_in') as Phaser.Physics.Arcade.Sprite;
        portal.setData('targetX', targetX);
        portal.setData('targetY', targetY - TILE_SIZE);
        const body = portal.body as Phaser.Physics.Arcade.Body;
        body.setAllowGravity(false);
        body.setImmovable(true);
        const out = this.add.image(targetX, targetY - 58, 'portal_out').setDepth(40);
        portal.setData('outVisual', out);
        this.tweens.add({
          targets: [portal, out],
          scaleX: { from: 0.9, to: 1.1 },
          scaleY: { from: 1.1, to: 0.9 },
          duration: 1500,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      } else if (object.type === 'ladder') {
        const height = Math.max(2, object.height ?? 4) * TILE_SIZE;
        const ladder = this.ladders.create(
          x,
          y - height / 2,
          'ladder'
        ) as Phaser.Physics.Arcade.Sprite;
        ladder.setDisplaySize(TILE_SIZE, height);
        ladder.refreshBody();
      } else if (object.type === 'coin') {
        const coin = this.coins.create(x, y, 'coin_0') as Phaser.Physics.Arcade.Sprite;
        (coin.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
      } else if (object.type === 'heart') {
        const heart = this.heartPickups.create(
          x,
          y,
          'heart_pickup'
        ) as Phaser.Physics.Arcade.Sprite;
        (heart.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
      } else if (object.type === 'powerup') {
        const kinds: PowerUpKind[] = ['shield', 'magnet', 'freeze'];
        const kind = kinds[(object.col + object.row) % kinds.length];
        const powerUp = this.powerUps.create(
          x,
          y,
          `powerup_${kind}`
        ) as Phaser.Physics.Arcade.Sprite;
        powerUp.setData('kind', kind);
        (powerUp.body as Phaser.Physics.Arcade.Body).setAllowGravity(false);
      } else if (object.type.startsWith('zombie')) {
        const boss = object.type === 'zombie_boss';
        const armored = object.type !== 'zombie';
        this.zombies.add(
          new Zombie(this, x, y - 5, {
            patrolMinX: x - 56,
            patrolMaxX: x + 56,
            speed: boss ? 78 : 58,
            armorTier: boss ? 'obsidian' : armored ? 'iron' : 'none',
            weaponTier: boss ? 'obsidian' : 'none',
          })
        );
      }
    }
  }

  private updateMovingPlatforms(_delta: number): void {
    for (const child of this.movingPlatforms.getChildren()) {
      const platform = child as Phaser.Physics.Arcade.Sprite;
      const body = platform.body as Phaser.Physics.Arcade.Body;
      const minX = platform.getData('minX') as number;
      const maxX = platform.getData('maxX') as number;
      const speed = platform.getData('moveSpeed') as number;
      let direction = platform.getData('direction') as number;
      if (platform.x <= minX) direction = 1;
      if (platform.x >= maxX) direction = -1;
      platform.setData('direction', direction);
      body.setVelocityX(speed * direction);
      const prevX = platform.getData('prevX') as number;
      const deltaX = platform.x - prevX;
      platform.setData('prevX', platform.x);
      if (this.standingMovingPlatform === platform && deltaX !== 0) {
        this.player.x += deltaX;
      }
    }
    this.standingMovingPlatform = undefined;
  }

  private updateCountdown(): void {
    if (!this.countdownText) return;
    const seconds = this.lava.getCountdownSeconds();
    if (seconds > 0) {
      this.countdownText.setText(String(seconds));
      if (seconds !== this.lastCountdownSecond) {
        this.lastCountdownSecond = seconds;
        soundEngine.playCountdown(false);
        this.countdownText.setScale(1.25);
        this.tweens.add({ targets: this.countdownText, scale: 1, duration: 240 });
      }
    } else if (this.countdownGoTimer === 0 && this.lastCountdownSecond !== 0) {
      this.lastCountdownSecond = 0;
      this.countdownGoTimer = 900;
      this.countdownText.setText('ЛАВА ПОШЛА!');
      soundEngine.playCountdown(true);
    } else if (this.countdownGoTimer > 0) {
      this.countdownGoTimer -= this.game.loop.delta;
      if (this.countdownGoTimer <= 0) {
        this.countdownText.setText('');
      }
    }
  }

  private updateComboTimeout(): void {
    if (this.comboCount > 0 && this.time.now - this.lastCoinTime > 2500) {
      this.comboCount = 0;
    }
  }

  private updateMagnet(): void {
    if (this.player.getMagnetRemaining() <= 0) return;
    for (const child of this.coins.getChildren()) {
      const coin = child as Phaser.Physics.Arcade.Sprite;
      const dx = this.player.x - coin.x;
      const dy = this.player.y - coin.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 4 && distance < POWERUP.MAGNET_RADIUS) {
        const pull = 11 * (1 - distance / POWERUP.MAGNET_RADIUS) + 2;
        coin.x += (dx / distance) * pull;
        coin.y += (dy / distance) * pull;
      }
    }
  }

  private updateFireballs(delta: number): void {
    const hardMode =
      this.mode !== 'CLASSIC' ||
      this.difficulty === DifficultyLevel.NORMAL ||
      this.difficulty === DifficultyLevel.HARD ||
      this.difficulty === DifficultyLevel.HARDCORE;
    const eligible = hardMode && this.lava.isStarted() && this.getCurrentFloor() >= 6;
    for (const child of this.fireballs.getChildren()) {
      const fireball = child as Phaser.Physics.Arcade.Sprite;
      if (
        fireball.y > this.cameras.main.scrollY + GAME_HEIGHT + 120 ||
        fireball.y < this.cameras.main.scrollY - 180
      ) {
        fireball.destroy();
      }
    }
    if (!eligible) return;
    this.fireballTimer -= delta;
    if (this.fireballTimer > 0) return;
    this.fireballTimer = Phaser.Math.Between(5000, 7500);
    this.showFireballWarning();
  }

  private showFireballWarning(): void {
    const x = Phaser.Math.Between(90, GAME_WIDTH - 90);
    this.fireballWarning?.destroy();
    this.fireballWarning = this.add
      .text(x, GAME_HEIGHT - 36, '!', {
        fontFamily: 'Arial Black, Arial',
        fontSize: '42px',
        color: '#ffedd5',
        stroke: '#dc2626',
        strokeThickness: 8,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(930);
    this.tweens.add({
      targets: this.fireballWarning,
      scale: 1.35,
      duration: 130,
      yoyo: true,
      repeat: 5,
    });
    this.time.delayedCall(850, () => {
      this.fireballWarning?.destroy();
      this.fireballWarning = undefined;
      if (!this.scene.isActive() || this.gameState !== GameState.PLAYING) return;
      const fireball = this.fireballs.create(
        x,
        this.lava.getY() - 24,
        'fireball'
      ) as Phaser.Physics.Arcade.Sprite;
      const body = fireball.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(true);
      body.setGravityY(650);
      body.setVelocity(Phaser.Math.Between(-55, 55), -Phaser.Math.Between(490, 590));
      fireball.setBlendMode(Phaser.BlendModes.ADD);
    });
  }

  private updateEndlessSpeed(): void {
    if (this.mode !== 'ENDLESS') return;
    this.lava.setSpeed(Math.min(78, 24 + this.maxFloor * 0.55));
  }

  private updateBiomeBanner(floor: number): void {
    const biome = getBiomeForFloor(floor);
    if (this.currentBiomeId === biome.id) return;
    const isTransition = this.currentBiomeId !== '';
    this.currentBiomeId = biome.id;
    if (!isTransition) return;
    this.biomeBanner?.destroy();
    this.biomeBanner = this.add
      .text(GAME_WIDTH / 2, 92, biome.nameRu.toUpperCase(), {
        fontFamily: 'Arial Black, Arial',
        resolution: 2,
        fontSize: '27px',
        color: '#fff7ed',
        stroke: '#090510',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(940)
      .setAlpha(0);
    this.tweens.add({
      targets: this.biomeBanner,
      alpha: 1,
      y: 112,
      duration: 280,
      ease: 'Back.easeOut',
    });
    this.tweens.add({
      targets: this.biomeBanner,
      alpha: 0,
      delay: 1900,
      duration: 420,
      onComplete: () => this.biomeBanner?.destroy(),
    });
  }

  private updateGhost(_delta: number): void {
    if (!this.ghostSprite || this.ghostSamples.length < 2) return;
    const timeMs = this.scoreManager.getCurrentTime();
    let index = 0;
    while (index < this.ghostSamples.length - 2 && this.ghostSamples[index + 1].t < timeMs) index++;
    const a = this.ghostSamples[index];
    const b = this.ghostSamples[Math.min(index + 1, this.ghostSamples.length - 1)];
    const span = Math.max(1, b.t - a.t);
    const t = Phaser.Math.Clamp((timeMs - a.t) / span, 0, 1);
    this.ghostSprite.setPosition(Phaser.Math.Linear(a.x, b.x, t), Phaser.Math.Linear(a.y, b.y, t));
  }

  private recordGhost(delta: number): void {
    if (this.mode !== 'CLASSIC' || this.recordedGhost.length >= 2500) return;
    this.ghostRecordTimer -= delta;
    if (this.ghostRecordTimer <= 0) {
      this.ghostRecordTimer = 120;
      this.recordedGhost.push({
        t: this.scoreManager.getCurrentTime(),
        x: this.player.x,
        y: this.player.y,
      });
    }
  }

  private checkLavaCollision(): void {
    if (this.player.y + 18 > this.lava.getY() && this.player.canTakeDamage()) {
      const hadShield = this.player.hasActiveShield();
      this.deathCause = 'lava';
      const outcome = this.player.takeDamage(this.difficultySettings.damagePerHit);
      if (outcome !== 'ignored') this.player.ignite(900);
      if (outcome === 'armor') this.player.knockback();
      if (!hadShield && outcome === 'health') {
        this.player.knockback();
        this.effects.flashDamage();
        this.effects.triggerHitStop();
        soundEngine.playHurt();
      }
    }
  }

  private checkWinCondition(): void {
    if (this.mode === 'ENDLESS' || this.runFinished) return;
    const finishY = this.getFinishY();
    if (this.player.y < finishY) {
      this.finishRun(true);
    }
  }

  private checkLoseCondition(): void {
    if (!this.runFinished && this.player.getHealth() <= 0) {
      this.finishRun(false);
    }
  }

  private finishRun(won: boolean): void {
    this.runFinished = true;
    this.gameState = won ? GameState.WIN : GameState.LOSE;
    this.scoreManager.stop();
    soundEngine.stopMusic();
    if (won) soundEngine.playWin();
    else soundEngine.playLose();

    const finalTime = this.scoreManager.getCurrentTime();
    let isNewRecord = false;
    if (won && this.mode === 'CLASSIC') {
      isNewRecord = this.scoreManager.saveScore();
      if (isNewRecord && this.recordedGhost.length > 1)
        saveGhost(this.difficulty, this.recordedGhost);
    } else if (won && this.mode === 'DAILY') {
      const key = getDailyDateKey();
      const before = getDailyBestTime(key);
      isNewRecord = saveDailyBestTime(key, finalTime) || before === null;
    } else if (this.mode === 'ENDLESS') {
      isNewRecord = saveEndlessBestFloor(this.maxFloor);
    }

    addCoins(this.coinCount + this.comboBonusCoins);
    const newlyUnlockedAchievements: AchievementId[] = [];
    const checks: Array<[AchievementId, boolean]> = [
      ['first_win', won],
      ['untouchable', won && !this.player.hasTakenDamage()],
      ['coin_collector', this.coinCount >= 20],
      ['combo_master', this.maxCombo >= 8],
      ['sky_climber', this.maxFloor >= 100],
      ['zombie_slayer', this.zombiesDefeated >= 5],
      [
        'extreme_win',
        won && this.mode === 'CLASSIC' && this.difficulty === DifficultyLevel.EXTREME,
      ],
      [
        'hardcore_win',
        won && this.mode === 'CLASSIC' && this.difficulty === DifficultyLevel.HARDCORE,
      ],
    ];
    for (const [id, passed] of checks) {
      if (passed && unlockAchievement(id)) {
        const definition = ACHIEVEMENTS.find((achievement) => achievement.id === id);
        if (definition) addCoins(definition.rewardCoins);
        newlyUnlockedAchievements.push(id);
      }
    }

    let droppedAxe: GameData['droppedAxe'];
    if (won) {
      const axe = rollVictoryAxeDrop(this.difficulty, getUnlockedWeapons());
      if (axe) {
        unlockWeapon(axe.id);
        if (unlockAchievement('axe_master')) {
          addCoins(30);
          newlyUnlockedAchievements.push('axe_master');
        }
        droppedAxe = axe.id;
        soundEngine.playLootChest();
      }
    } else {
      this.player.playDeathAnimation(this.deathCause);
    }

    const gameData: GameData = {
      difficulty: this.difficulty,
      mode: this.mode,
      finalTime,
      won,
      coinsCollected: this.coinCount,
      comboBonusCoins: this.comboBonusCoins,
      maxCombo: this.maxCombo,
      maxFloor: this.maxFloor,
      tookDamage: this.player.hasTakenDamage(),
      isNewRecord,
      newlyUnlockedAchievements,
      zombiesDefeated: this.zombiesDefeated,
      customLevel: this.customLevel,
      returnToEditor: this.returnToEditor,
      droppedAxe,
    };
    this.time.delayedCall(won ? 650 : 850, () => this.scene.start(SCENES.RESULT, gameData));
  }

  private getCurrentFloor(): number {
    const startY = GAME_HEIGHT - 100;
    return Math.max(1, Math.floor((startY - this.player.y) / FLOOR_HEIGHT) + 1);
  }
}
