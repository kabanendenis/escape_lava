import Phaser from 'phaser';
import {
  ACHIEVEMENTS,
  DIFFICULTIES,
  GAME_HEIGHT,
  GAME_WIDTH,
  POWERUP,
  SCENES,
  rollVictoryAxeDrop,
  getWeaponById,
} from '../config';
import { Player } from '../entities/Player';
import { Lava } from '../entities/Lava';
import { soundEngine } from '../managers';
import { EffectsManager } from '../systems/EffectsManager';
import {
  AchievementId,
  ArmorTier,
  DifficultyLevel,
  GameData,
  LootReward,
  PowerUpKind,
  WeaponTier,
} from '../types';
import { createCrispText } from '../ui';
import {
  addCoins,
  getSelectedArmor,
  getSelectedSkin,
  getSelectedWeapon,
  getUnlockedArmors,
  getUnlockedWeapons,
  unlockAchievement,
  unlockArmor,
  unlockWeapon,
} from '../utils';

interface ArenaSceneData {
  difficulty?: DifficultyLevel;
  isTwoPlayer?: boolean;
}
type InputState = {
  left: boolean;
  right: boolean;
  jump: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
};

export class ArenaScene extends Phaser.Scene {
  private difficulty = DifficultyLevel.NORMAL;
  private isTwoPlayer = false;
  private effects!: EffectsManager;
  private p1!: Player;
  private p2!: Player;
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
  private botWanderX = 0;
  private botWanderTimer = 0;
  private arenaPlats: Array<{
    sprite: Phaser.Physics.Arcade.Sprite;
    tier: number;
    widthPx: number;
    crumbled: boolean;
  }> = [];
  private suddenDeathMs: number | null = null;

  constructor() {
    super({ key: SCENES.ARENA });
  }
  init(data: ArenaSceneData) {
    this.difficulty = data.difficulty ?? DifficultyLevel.NORMAL;
    this.isTwoPlayer = !!data.isTwoPlayer;
    this.finished = false;
    this.elapsed = 0;
    this.pickupTimer = 9000;
    this.pressed.clear();
    this.attackHeld = { p1: false, p2: false };
    this.botWanderX = 0;
    this.botWanderTimer = 0;
    this.arenaPlats = [];
    this.suddenDeathMs = null;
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
    const armor = getSelectedArmor();
    let weapon = getSelectedWeapon();
    if (weapon === 'none') weapon = 'copper';
    this.p1 = new Player(
      this,
      200,
      360,
      DIFFICULTIES[this.difficulty].hearts,
      getSelectedSkin(),
      this.effects,
      armor,
      weapon
    );
    const p2skin = getSelectedSkin() === 'magma' ? 'ninja' : 'magma';
    const fairWeapon = this.isTwoPlayer ? weapon : this.botWeapon();
    const fairArmor = this.isTwoPlayer ? armor : this.botArmor();
    this.p2 = new Player(
      this,
      760,
      360,
      DIFFICULTIES[this.difficulty].hearts,
      p2skin,
      this.effects,
      fairArmor,
      fairWeapon
    );
    this.lava = new Lava(this, 555, 10, DIFFICULTIES[this.difficulty].lavaColor, 35000);
    this.setupCollisions();
    this.setupInput();
    this.createHud();
    soundEngine.startMusic();
  }
  update(_time: number, delta: number): void {
    if (this.finished || this.paused) return;
    this.elapsed += delta;
    this.pickupTimer -= delta;
    if (this.pickupTimer <= 0) {
      this.spawnArenaPickup();
      this.pickupTimer = 9000;
    }
    this.controlHuman('p1', this.p1);
    if (this.isTwoPlayer) this.controlHuman('p2', this.p2);
    else this.controlBot(delta);
    this.p1.update(delta);
    this.p2.update(delta);
    this.p1.clearNearLadder();
    this.p2.clearNearLadder();
    this.lava.update(delta);
    this.updateSuddenDeath(delta);
    this.checkCombat();
    this.checkLavaHits();
    this.updateHud();
  }
  private updateSuddenDeath(delta: number): void {
    if (!this.lava.isStarted()) return;
    if (this.suddenDeathMs === null) {
      this.suddenDeathMs = 0;
      soundEngine.playBurn();
      const banner = createCrispText(this, 480, 150, 'ВНЕЗАДНАЯ СМЕРТЬ!\nПлатформы рушатся!', {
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
    [this.p1, this.p2].forEach((player) => {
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
        this.scene.restart({ difficulty: this.difficulty, isTwoPlayer: this.isTwoPlayer });
    };
    this.keyup = (event: KeyboardEvent) => this.pressed.delete(event.code);
    window.addEventListener('keydown', this.keydown);
    window.addEventListener('keyup', this.keyup);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      if (this.keydown) window.removeEventListener('keydown', this.keydown);
      if (this.keyup) window.removeEventListener('keyup', this.keyup);
    });
  }
  private togglePause(): void {
    this.paused = !this.paused;
    soundEngine.setPaused(this.paused);
    if (this.paused) {
      this.physics.pause();
      this.pauseText?.setVisible(true);
      this.p1.setControlsEnabled(false);
      this.p2.setControlsEnabled(false);
    } else {
      this.physics.resume();
      this.pauseText?.setVisible(false);
      this.p1.setControlsEnabled(true);
      this.p2.setControlsEnabled(true);
    }
  }
  private controlHuman(which: 'p1' | 'p2', player: Player): void {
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
    if (input.attack && !this.attackHeld[which])
      this.swing(player, which === 'p1' ? this.p2 : this.p1);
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
  private controlBot(delta: number): void {
    const dy = this.p1.y - this.p2.y;
    this.botWanderTimer -= delta;
    if (this.botWanderTimer <= 0) {
      this.botWanderTimer = Phaser.Math.Between(380, 850);
      // When the player is below, wander much wider so the bot walks off
      // ledges and drops down instead of camping on the top platform.
      this.botWanderX = Phaser.Math.Between(-32, 32) * (dy > 30 ? 3 : 1);
    }
    const dx = this.p1.x + this.botWanderX - this.p2.x;
    const realDx = this.p1.x - this.p2.x;
    const input: InputState = {
      left: dx < -8,
      right: dx > 8,
      jump: dy < -38 || (Math.abs(realDx) < 42 && dy < -10),
      up: dy < -20,
      down: false,
      attack: Math.abs(realDx) < 82 && Math.abs(dy) < 56,
    };
    if (dy > 30) {
      // The player is below: walk off the nearest edge of the platform
      // underfoot so the bot drops down to fight instead of camping.
      const under = this.platformUnder(this.p2);
      if (under) {
        const ub = under.body as Phaser.Physics.Arcade.StaticBody;
        const distLeft = this.p2.x - ub.left;
        const distRight = ub.right - this.p2.x;
        input.left = distLeft <= distRight;
        input.right = distRight < distLeft;
        input.jump = false;
        input.up = false;
      }
    }
    this.p2.handleInput(input);
    if (input.attack && !this.attackHeld.p2) this.swing(this.p2, this.p1);
    this.attackHeld.p2 = input.attack;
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
  private swing(attacker: Player, target: Player): void {
    const slash = attacker.tryAttack();
    if (!slash) return;
    if (Math.abs(target.x - slash.x) <= slash.range * 0.68 && Math.abs(target.y - slash.y) < 54) {
      if (this.floorBlocksAttack(attacker, target)) return;
      const result = target.takeDamage(slash.damage);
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
      if (target.getHealth() <= 0 && result !== 'ignored') this.endMatch(attacker, target, 'pvp');
    }
  }
  private checkCombat(): void {
    const pairs: Array<[Player, Player]> = [
      [this.p1, this.p2],
      [this.p2, this.p1],
    ];
    pairs.forEach(([attacker, victim]) => {
      const ab = attacker.body as Phaser.Physics.Arcade.Body,
        vb = victim.body as Phaser.Physics.Arcade.Body;
      if (ab.velocity.y > 80 && ab.bottom <= vb.top + 18 && Math.abs(attacker.x - victim.x) < 28) {
        attacker.stompBounce();
        soundEngine.playZombieStomp();
        const result = victim.takeDamage(1);
        this.effects.spawnFloatingText(victim.x, victim.y - 34, 'БОНК! -1', '#86efac', 15);
        if (victim.getHealth() <= 0 && result !== 'ignored') this.endMatch(attacker, victim, 'pvp');
      }
    });
  }
  private checkLavaHits(): void {
    [this.p1, this.p2].forEach((player) => {
      if (player.y + 18 > this.lava.getY() && !player.isDead()) {
        const result = player.takeDamage(1);
        player.ignite(900);
        const body = player.body as Phaser.Physics.Arcade.Body;
        body.setVelocityY(-520);
        body.setVelocityX(player.x < GAME_WIDTH / 2 ? 180 : -180);
        if (player.getHealth() <= 0 && result !== 'ignored')
          this.endMatch(player === this.p1 ? this.p2 : this.p1, player, 'lava');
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
  private endMatch(winner: Player, loser: Player, cause: 'lava' | 'pvp'): void {
    if (this.finished) return;
    this.finished = true;
    winner.setControlsEnabled(false);
    loser.setControlsEnabled(false);
    loser.playDeathAnimation(cause);
    soundEngine.stopMusic();
    const p1won = winner === this.p1;
    const banner = createCrispText(this, 480, 250, p1won ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ!', {
      fontFamily: 'Russo One, Arial',
      fontSize: '48px',
      color: p1won ? '#4ade80' : '#fb7185',
    })
      .setOrigin(0.5)
      .setDepth(800);
    this.tweens.add({ targets: banner, scale: 1.08, duration: 220, yoyo: true, repeat: 2 });
    this.time.delayedCall(950, () => this.scene.start(SCENES.RESULT, this.buildResult(p1won)));
  }
  private buildResult(p1won: boolean): GameData {
    const achievements: AchievementId[] = [];
    let lootReward: LootReward | undefined;
    let droppedAxe: WeaponTier | undefined;
    let bonus = 0;
    if (p1won) {
      if (unlockAchievement('pvp_champion')) {
        const a = ACHIEVEMENTS.find((x) => x.id === 'pvp_champion');
        if (a) addCoins(a.rewardCoins);
        achievements.push('pvp_champion');
      }
      bonus =
        this.difficulty === DifficultyLevel.HARDCORE || this.difficulty === DifficultyLevel.EXTREME
          ? 130
          : this.difficulty === DifficultyLevel.HARD
            ? 110
            : 90;
      const next = (['iron', 'mithril', 'obsidian'] as ArmorTier[]).find(
        (a) => !getUnlockedArmors().includes(a)
      );
      if (next) unlockArmor(next);
      else bonus += 50;
      const axe = rollVictoryAxeDrop(this.difficulty, getUnlockedWeapons(), 2.5);
      if (axe) {
        unlockWeapon(axe.id);
        droppedAxe = axe.id;
        if (unlockAchievement('axe_master')) {
          addCoins(30);
          achievements.push('axe_master');
        }
      }
      lootReward = {
        coins: bonus,
        unlockedArmor: next,
        unlockedWeapon: droppedAxe,
        headlineRu: 'СУНДУК ЧЕМПИОНА PVP!',
        rarityRu: droppedAxe ? 'Легендарная добыча' : 'Чемпионская добыча',
      };
      addCoins(bonus);
      soundEngine.playLootChest();
    }
    return {
      difficulty: this.difficulty,
      mode: 'PVP',
      finalTime: this.elapsed,
      won: p1won,
      coinsCollected: p1won ? bonus : 0,
      newlyUnlockedAchievements: achievements,
      lootReward,
      droppedAxe,
      matchPlayers: 2,
      matchPlacement: p1won ? 1 : 2,
      isTwoPlayer: this.isTwoPlayer,
      winnerLabel: p1won
        ? 'ПОБЕДИЛ ИГРОК 1!'
        : this.isTwoPlayer
          ? 'ПОБЕДИЛ ИГРОК 2!'
          : 'ПОБЕДИЛ СОПЕРНИК!',
    };
  }
  private botArmor(): ArmorTier {
    return this.difficulty === DifficultyLevel.EXTREME
      ? 'obsidian'
      : this.difficulty === DifficultyLevel.HARDCORE
        ? 'mithril'
        : this.difficulty === DifficultyLevel.HARD
          ? 'iron'
          : 'copper';
  }
  private botWeapon(): WeaponTier {
    return this.difficulty === DifficultyLevel.EXTREME
      ? 'axe_mithril'
      : this.difficulty === DifficultyLevel.HARDCORE
        ? 'mithril'
        : this.difficulty === DifficultyLevel.HARD
          ? 'iron'
          : 'copper';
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

  private updateHud(): void {
    this.hud.clear();
    this.hud.fillStyle(0x07111f, 0.82).fillRoundedRect(8, 8, 944, 56, 14);
    this.hud.lineStyle(2, 0x38bdf8, 0.2).strokeRoundedRect(8, 8, 944, 56, 14);
    const timer = Math.floor(this.elapsed / 1000);
    const sudden = this.elapsed >= 35000 ? ' • ВНЕЗАПНАЯ СМЕРТЬ!' : '';
    this.hudText.setText(
      `${Math.floor(timer / 60)}:${String(timer % 60).padStart(2, '0')}${sudden}`
    );
    const drawHealth = (x: number, player: Player, alignRight = false) => {
      this.hud.fillStyle(0x17243a, 1).fillRoundedRect(x, 27, 236, 13, 7);
      this.hud
        .fillStyle(0xef4444, 1)
        .fillRoundedRect(
          alignRight ? x + 236 * (1 - player.getHealth() / player.getMaxHealth()) : x,
          27,
          236 * (player.getHealth() / player.getMaxHealth()),
          13,
          7
        );
    };
    drawHealth(20, this.p1);
    drawHealth(704, this.p2, true);
    const p1Weapon = getWeaponById(this.p1.getWeaponTier());
    const p2Weapon = getWeaponById(this.p2.getWeaponTier());
    const botName =
      this.difficulty === DifficultyLevel.HARDCORE || this.difficulty === DifficultyLevel.EXTREME
        ? 'ObsidianKnight'
        : 'LavaKing';
    this.leftHudText.setText(
      `ИГРОК 1   🛡 ${this.p1.getArmor()}/${this.p1.getMaxArmor()}   ${p1Weapon.kind === 'axe' ? '🪓' : '⚔'} ${p1Weapon.nameRu}`
    );
    this.rightHudText.setText(
      `${this.isTwoPlayer ? 'ИГРОК 2' : botName}   🛡 ${this.p2.getArmor()}/${this.p2.getMaxArmor()}   ${p2Weapon.kind === 'axe' ? '🪓' : '⚔'} ${p2Weapon.nameRu}`
    );
  }
}
