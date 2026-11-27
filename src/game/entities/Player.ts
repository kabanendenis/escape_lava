import Phaser from 'phaser';
import { GAME_WIDTH, LAVA, PLAYER, WALL_THICKNESS } from '../config';
import { getSkinById } from '../config/SkinsConfig';
import { soundEngine } from '../managers/SoundEngine';
import { EffectsManager } from '../systems/EffectsManager';
import { SkinId } from '../types';

interface PlayerInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  up: boolean;
  down: boolean;
}

export class Player extends Phaser.Physics.Arcade.Sprite {
  private health: number;
  private maxHealth: number;
  private isOnGround = false;
  private wasOnGround = false;
  private isClimbing = false;
  private lastGroundedTime = 0;
  private jumpBufferedTime = 0;
  private isInvincible = false;
  private invincibilityTimer = 0;
  private portalCooldown = 0;
  private nearLadder: Phaser.Physics.Arcade.Sprite | null = null;
  private hasAirJump = true;
  private isInAirJump = false;
  private wasJumpPressed = false;
  private currentInput: PlayerInput = {
    left: false,
    right: false,
    jump: false,
    up: false,
    down: false,
  };

  private skinId: SkinId;
  private effects: EffectsManager;
  private trailColor: number;
  private glowColor: number;
  private minX = WALL_THICKNESS + 14;
  private maxX = GAME_WIDTH - WALL_THICKNESS - 14;
  private isWallSliding = false;
  private wallSlideDirection = 0;
  private wallSparkTimer = 0;
  private wallJumpLockTimer = 0;
  private trailTimer = 0;
  private jumpCutApplied = false;
  private springLaunched = false;
  private shieldActive = false;
  private shieldGraphic: Phaser.GameObjects.Graphics;
  private magnetTimer = 0;
  private magnetGraphic: Phaser.GameObjects.Graphics;
  private tookDamageCount = 0;
  private previousBottom = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    maxHealth: number,
    skinId: SkinId,
    effects: EffectsManager
  ) {
    super(scene, x, y, `skin_${skinId}_idle_0`);

    this.maxHealth = maxHealth;
    this.health = maxHealth;
    this.skinId = skinId;
    this.effects = effects;
    const skin = getSkinById(skinId);
    this.trailColor = skin.trailColor;
    this.glowColor = skin.glowColor;

    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.setCollideWorldBounds(true);
    this.setSize(22, 42);
    this.setOffset(7, 6);
    this.setDepth(100);

    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setGravityY(PLAYER.GRAVITY);
    body.setMaxVelocityY(PLAYER.MAX_FALL_SPEED);
    this.previousBottom = body.y + body.height;

    this.shieldGraphic = scene.add.graphics().setDepth(99).setVisible(false);
    this.magnetGraphic = scene.add.graphics().setDepth(99).setVisible(false);
    this.anims.play(`skin_${skinId}_idle`);
  }

  handleInput(input: PlayerInput): void {
    this.currentInput = input;
  }

  update(delta: number): void {
    this.updateTimers(delta);
    this.updateMovement(delta);
    this.updateJump();
    this.updateWallSlide(delta);
    this.updateClimbing();
    this.updatePowerupVisuals(delta);
    this.updateTrail(delta);
    this.updateVisuals();
    this.wasOnGround = this.isOnGround;
  }

  private updateTimers(delta: number): void {
    if (this.invincibilityTimer > 0) {
      this.invincibilityTimer -= delta;
      if (this.invincibilityTimer <= 0) {
        this.isInvincible = false;
      }
    }
    if (this.portalCooldown > 0) {
      this.portalCooldown -= delta;
    }
    if (this.wallJumpLockTimer > 0) {
      this.wallJumpLockTimer -= delta;
    }
    if (this.magnetTimer > 0) {
      this.magnetTimer = Math.max(0, this.magnetTimer - delta);
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    const grounded = body.blocked.down || body.touching.down;
    this.isOnGround = grounded;
    if (grounded) {
      this.lastGroundedTime = this.scene.time.now;
      this.hasAirJump = true;
      this.isInAirJump = false;
      this.springLaunched = false;
      this.jumpCutApplied = false;
      this.isWallSliding = false;
    }

    if (!this.wasOnGround && this.isOnGround) {
      this.effects.spawnLandDust(this.x, this.y + 24);
      soundEngine.playLand();
      this.scene.tweens.add({
        targets: this,
        scaleX: 1.22,
        scaleY: 0.8,
        duration: 70,
        yoyo: true,
        ease: 'Quad.easeOut',
        onComplete: () => this.setScale(1),
      });
    }

    if (this.currentInput.jump) {
      this.jumpBufferedTime = this.scene.time.now;
    }
  }

  private updateMovement(delta: number): void {
    if (this.isClimbing) {
      return;
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    if (this.wallJumpLockTimer <= 0) {
      if (this.currentInput.left) {
        body.setVelocityX(-PLAYER.MOVE_SPEED);
        this.setFlipX(true);
      } else if (this.currentInput.right) {
        body.setVelocityX(PLAYER.MOVE_SPEED);
        this.setFlipX(false);
      } else {
        body.setVelocityX(0);
      }
    }

    this.x = Phaser.Math.Clamp(this.x, this.minX, this.maxX);
    if (
      (this.x === this.minX && body.velocity.x < 0) ||
      (this.x === this.maxX && body.velocity.x > 0)
    ) {
      body.setVelocityX(0);
    }

    if (this.isWallSliding) {
      this.wallSparkTimer -= delta;
      if (this.wallSparkTimer <= 0) {
        this.wallSparkTimer = 125;
        this.effects.spawnWallSpark(
          this.x + this.wallSlideDirection * 15,
          this.y + 12,
          this.glowColor
        );
      }
    }
  }

  private updateJump(): void {
    if (this.isClimbing) {
      return;
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    const canCoyoteJump = this.scene.time.now - this.lastGroundedTime < PLAYER.COYOTE_TIME_MS;
    const hasBufferedJump = this.scene.time.now - this.jumpBufferedTime < PLAYER.JUMP_BUFFER_MS;
    const canJump = this.isOnGround || canCoyoteJump;
    const jumpJustPressed = this.currentInput.jump && !this.wasJumpPressed;

    if (jumpJustPressed && this.isWallSliding) {
      this.wallJump();
    } else if ((this.currentInput.jump && canJump) || (hasBufferedJump && this.isOnGround)) {
      this.jump();
      this.jumpBufferedTime = 0;
      this.lastGroundedTime = 0;
    } else if (jumpJustPressed && !this.isOnGround && this.hasAirJump) {
      this.airJump();
    }

    if (
      !this.currentInput.jump &&
      this.wasJumpPressed &&
      !this.jumpCutApplied &&
      !this.springLaunched &&
      body.velocity.y < -140
    ) {
      body.setVelocityY(body.velocity.y * 0.55);
      this.jumpCutApplied = true;
    }

    this.wasJumpPressed = this.currentInput.jump;
  }

  private updateWallSlide(_delta: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const touchingLeft = this.x <= this.minX + 2 && this.currentInput.left;
    const touchingRight = this.x >= this.maxX - 2 && this.currentInput.right;
    const shouldSlide =
      !this.isOnGround &&
      !this.isClimbing &&
      body.velocity.y > 20 &&
      (touchingLeft || touchingRight);

    this.isWallSliding = shouldSlide;
    if (!shouldSlide) {
      return;
    }

    this.wallSlideDirection = touchingLeft ? -1 : 1;
    body.setVelocityY(Math.min(body.velocity.y, PLAYER.WALL_SLIDE_SPEED));
    this.setFlipX(this.wallSlideDirection > 0);
  }

  private wallJump(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const away = -this.wallSlideDirection;
    body.setVelocityX(away * PLAYER.WALL_JUMP_VELOCITY_X);
    body.setVelocityY(PLAYER.WALL_JUMP_VELOCITY_Y);
    this.wallJumpLockTimer = 130;
    this.isWallSliding = false;
    this.hasAirJump = true;
    this.isInAirJump = false;
    this.springLaunched = false;
    this.jumpCutApplied = false;
    this.setFlipX(away < 0);
    this.effects.spawnJumpDust(this.x, this.y + 20, this.trailColor);
    this.effects.spawnTrailGhost(this, this.trailColor);
    soundEngine.playWallJump();
  }

  private airJump(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityY(PLAYER.AIR_JUMP_VELOCITY);

    if (this.currentInput.left) {
      body.setVelocityX(-PLAYER.AIR_JUMP_HORIZONTAL_BOOST);
      this.setFlipX(true);
    } else if (this.currentInput.right) {
      body.setVelocityX(PLAYER.AIR_JUMP_HORIZONTAL_BOOST);
      this.setFlipX(false);
    }

    this.hasAirJump = false;
    this.isInAirJump = true;
    this.springLaunched = false;
    this.jumpCutApplied = false;
    this.effects.spawnJumpDust(this.x, this.y + 18, this.trailColor);
    this.effects.spawnTrailGhost(this, this.trailColor);
    soundEngine.playAirJump();

    this.scene.tweens.killTweensOf(this);
    this.setRotation(0);
    this.scene.tweens.add({
      targets: this,
      rotation: this.flipX ? -Math.PI * 2 : Math.PI * 2,
      duration: 330,
      ease: 'Cubic.easeOut',
      onComplete: () => this.setRotation(0),
    });
  }

  private jump(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityY(PLAYER.JUMP_VELOCITY);
    this.springLaunched = false;
    this.jumpCutApplied = false;
    this.effects.spawnJumpDust(this.x, this.y + 24, this.trailColor);
    soundEngine.playJump();
    this.scene.tweens.add({
      targets: this,
      scaleX: 0.84,
      scaleY: 1.18,
      duration: 85,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => this.setScale(1),
    });
  }

  bounce(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityY(PLAYER.BOUNCE_VELOCITY);
    this.hasAirJump = true;
    this.isInAirJump = false;
    this.springLaunched = true;
    this.jumpCutApplied = true;
    this.effects.spawnBounceWave(this.x, this.y + 24);
    this.effects.spawnTrailGhost(this, this.trailColor);
    soundEngine.playBounce();
    this.scene.tweens.add({
      targets: this,
      scaleX: 0.78,
      scaleY: 1.28,
      duration: 110,
      yoyo: true,
      ease: 'Back.easeOut',
      onComplete: () => this.setScale(1),
    });
  }

  private updateClimbing(): void {
    if (!this.nearLadder) {
      if (this.isClimbing) {
        this.stopClimbing();
      }
      return;
    }

    const body = this.body as Phaser.Physics.Arcade.Body;
    if ((this.currentInput.up || this.currentInput.down) && !this.isClimbing) {
      this.startClimbing();
    }

    if (!this.isClimbing) {
      return;
    }

    if (this.currentInput.up) {
      body.setVelocityY(-PLAYER.CLIMB_SPEED);
    } else if (this.currentInput.down) {
      body.setVelocityY(PLAYER.CLIMB_SPEED);
    } else {
      body.setVelocityY(0);
    }

    if (this.currentInput.jump) {
      this.stopClimbing();
      this.jump();
    }

    const ladderLeft = this.nearLadder.x - this.nearLadder.width / 2;
    const ladderRight = this.nearLadder.x + this.nearLadder.width / 2;
    if (this.x < ladderLeft - 14 || this.x > ladderRight + 14) {
      this.stopClimbing();
    }
  }

  private startClimbing(): void {
    this.isClimbing = true;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setVelocityX(0);
    this.hasAirJump = true;
    this.isInAirJump = false;
  }

  private stopClimbing(): void {
    this.isClimbing = false;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(true);
  }

  private updatePowerupVisuals(_delta: number): void {
    if (this.shieldActive) {
      const pulse = 1 + Math.sin(this.scene.time.now / 120) * 0.05;
      this.shieldGraphic.setVisible(true).setPosition(this.x, this.y).setScale(pulse);
      this.shieldGraphic.clear();
      this.shieldGraphic.lineStyle(2.5, 0x67e8f9, 0.72);
      this.shieldGraphic.strokeCircle(0, 0, 29);
      this.shieldGraphic.lineStyle(1, 0xffffff, 0.42);
      this.shieldGraphic.strokeCircle(0, 0, 24);
    } else {
      this.shieldGraphic.setVisible(false);
    }

    if (this.magnetTimer > 0) {
      const pulse = 1 + Math.sin(this.scene.time.now / 150) * 0.1;
      this.magnetGraphic.setVisible(true).setPosition(this.x, this.y).setScale(pulse);
      this.magnetGraphic.clear();
      this.magnetGraphic.lineStyle(1.8, 0xf0abfc, 0.45);
      this.magnetGraphic.strokeCircle(0, 0, 34);
    } else {
      this.magnetGraphic.setVisible(false);
    }
  }

  private updateTrail(delta: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const energetic = this.isInAirJump || this.wallJumpLockTimer > 0 || body.velocity.y < -500;
    if (!energetic) {
      this.trailTimer = 0;
      return;
    }
    this.trailTimer -= delta;
    if (this.trailTimer <= 0) {
      this.trailTimer = 45;
      this.effects.spawnTrailGhost(this, this.trailColor);
    }
  }

  private updateVisuals(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    const moving = Math.abs(body.velocity.x) > 10;

    if (this.isClimbing) {
      this.anims.play(`skin_${this.skinId}_climb`, true);
    } else if (this.isWallSliding) {
      this.anims.play(`skin_${this.skinId}_wall`, true);
    } else if (this.isInAirJump) {
      this.anims.play(`skin_${this.skinId}_flip`, true);
    } else if (!this.isOnGround && body.velocity.y < 0) {
      this.anims.play(`skin_${this.skinId}_jump`, true);
    } else if (!this.isOnGround) {
      this.anims.play(`skin_${this.skinId}_fall`, true);
    } else if (moving) {
      this.anims.play(`skin_${this.skinId}_run`, true);
    } else {
      this.anims.play(`skin_${this.skinId}_idle`, true);
    }

    if (this.isInvincible) {
      this.setAlpha(Math.sin(this.scene.time.now / 50) * 0.3 + 0.7);
    } else {
      this.setAlpha(1);
    }
  }

  grantShield(): void {
    this.shieldActive = true;
  }

  hasActiveShield(): boolean {
    return this.shieldActive;
  }

  consumeShield(): boolean {
    if (!this.shieldActive) {
      return false;
    }
    this.shieldActive = false;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityY(-460);
    this.invincibilityTimer = 900;
    this.isInvincible = true;
    this.effects.spawnPickupBurst(this.x, this.y, 0x67e8f9, 14);
    soundEngine.playShieldBreak();
    return true;
  }

  grantMagnet(durationMs: number): void {
    this.magnetTimer = Math.max(this.magnetTimer, durationMs);
  }

  getMagnetRemaining(): number {
    return this.magnetTimer;
  }

  takeDamage(amount: number): void {
    if (this.isInvincible) {
      return;
    }
    if (this.consumeShield()) {
      return;
    }

    this.health = Math.max(0, this.health - amount);
    this.tookDamageCount += 1;
    this.isInvincible = true;
    this.invincibilityTimer = PLAYER.INVINCIBILITY_MS;
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  knockback(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityY(LAVA.KNOCKBACK_VELOCITY);
  }

  teleport(x: number, y: number): void {
    this.setPosition(x, y);
    this.portalCooldown = 500;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(0, 0);
    this.hasAirJump = true;
    this.isInAirJump = false;
    this.isWallSliding = false;
  }

  setNearLadder(ladder: Phaser.Physics.Arcade.Sprite): void {
    this.nearLadder = ladder;
  }

  clearNearLadder(): void {
    this.nearLadder = null;
  }

  isInPortalCooldown(): boolean {
    return this.portalCooldown > 0;
  }

  canTakeDamage(): boolean {
    return !this.isInvincible;
  }

  hasTakenDamage(): boolean {
    return this.tookDamageCount > 0;
  }

  isGrounded(): boolean {
    return this.isOnGround;
  }

  updatePreviousBottom(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    this.previousBottom = body.y + body.height;
  }

  getPreviousBottom(): number {
    return this.previousBottom;
  }

  getSkinId(): SkinId {
    return this.skinId;
  }

  getHealth(): number {
    return this.health;
  }

  getMaxHealth(): number {
    return this.maxHealth;
  }

  destroy(fromScene?: boolean): void {
    this.shieldGraphic.destroy();
    this.magnetGraphic.destroy();
    super.destroy(fromScene);
  }
}
