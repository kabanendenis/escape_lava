import Phaser from 'phaser';
import {
  GAME_WIDTH,
  LAVA,
  PLAYER,
  WALL_THICKNESS,
  getArmorById,
  getWeaponById,
  getWeaponTextureKey,
  isAxeWeapon,
} from '../config';
import { getSkinById } from '../config/SkinsConfig';
import { soundEngine } from '../managers/SoundEngine';
import { EffectsManager } from '../systems/EffectsManager';
import { ArmorTier, SkinId, WeaponTier } from '../types';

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
  private shieldGraphic: Phaser.GameObjects.Image;
  private magnetTimer = 0;
  private magnetGraphic: Phaser.GameObjects.Image;
  private tookDamageCount = 0;
  private previousBottom = 0;
  private armorTier: ArmorTier;
  private weaponTier: WeaponTier;
  private maxArmor: number;
  private armor: number;
  private armorHelmet: Phaser.GameObjects.Image | null = null;
  private swordImage: Phaser.GameObjects.Image | null = null;
  private attackCooldown = 0;
  private attackAnimTimer = 0;
  private burnTimer = 0;
  private flameSprites: Phaser.GameObjects.Image[] = [];
  private lavaUnderglow: Phaser.GameObjects.Image;
  private lavaProximity = 0;
  private dead = false;
  private controlsEnabled = true;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    maxHealth: number,
    skinId: SkinId,
    effects: EffectsManager,
    armorTier: ArmorTier = 'none',
    weaponTier: WeaponTier = 'none',
    armorPlateBonus = 0
  ) {
    super(scene, x, y, `skin_${skinId}_idle_0`);

    this.maxHealth = maxHealth;
    this.health = maxHealth;
    this.skinId = skinId;
    this.effects = effects;
    this.armorTier = armorTier;
    this.weaponTier = weaponTier;
    this.maxArmor = getArmorById(armorTier).defense + (armorTier === 'none' ? 0 : armorPlateBonus);
    this.armor = this.maxArmor;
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

    this.shieldGraphic = scene.add.image(x, y, 'fx_shield_ring').setDepth(99).setVisible(false);
    this.magnetGraphic = scene.add.image(x, y, 'fx_magnet_ring').setDepth(99).setVisible(false);
    this.lavaUnderglow = scene.add
      .image(x, y, 'fx_ring')
      .setDepth(98)
      .setVisible(false)
      .setTint(0xff7a1a)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(1.1)
      .setAlpha(0.25);
    if (armorTier !== 'none')
      this.armorHelmet = scene.add
        .image(x, y - 17, `armor_helmet_${armorTier}`)
        .setDepth(101)
        .setScale(0.95);
    if (weaponTier !== 'none')
      this.swordImage = scene.add
        .image(x + 13, y + 4, getWeaponTextureKey(weaponTier))
        .setDepth(101)
        .setScale(0.78);
    this.anims.play(`skin_${skinId}_idle`);
  }

  handleInput(input: PlayerInput): void {
    if (!this.controlsEnabled || this.dead) return;
    this.currentInput = input;
  }

  update(delta: number): void {
    if (this.dead) {
      this.updatePowerupVisuals(delta);
      return;
    }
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
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    if (this.attackAnimTimer > 0) this.attackAnimTimer = Math.max(0, this.attackAnimTimer - delta);
    if (this.armorHelmet)
      this.armorHelmet
        .setPosition(this.x, this.y - 17)
        .setFlipX(this.flipX)
        .setVisible(this.armor > 0);
    if (this.swordImage) {
      const facing = this.flipX ? -1 : 1;
      const swing = this.attackAnimTimer > 0 ? 10 : 0;
      this.swordImage
        .setPosition(this.x + facing * (13 + swing), this.y + 4)
        .setFlipX(this.flipX)
        .setRotation(facing * (this.attackAnimTimer > 0 ? 0.72 : 0.18));
    }
    if (this.burnTimer > 0) {
      this.burnTimer = Math.max(0, this.burnTimer - delta);
      this.setTint(0xff9a3d);
      this.flameSprites.forEach((flame, index) => {
        flame
          .setVisible(true)
          .setPosition(this.x + (index - 1) * 8, this.y - 8 - index * 6)
          .setTexture(`fx_flame_${(index + Math.floor(this.scene.time.now / 120)) % 2}`);
      });
      if (this.burnTimer === 0) {
        this.clearTint();
        this.flameSprites.forEach((flame) => flame.setVisible(false));
      }
    }
    this.lavaUnderglow
      .setVisible(this.lavaProximity > 0.03)
      .setPosition(this.x, this.y + 5)
      .setAlpha(this.lavaProximity * 0.42)
      .setScale(0.8 + this.lavaProximity * 0.8);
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
    if (this.attackAnimTimer > 0) {
      this.anims.play(`skin_${this.skinId}_attack`, true);
    } else if (this.isClimbing) {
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

  private updatePowerupVisuals(delta: number): void {
    if (this.shieldActive) {
      const pulse = 1 + Math.sin(this.scene.time.now / 120) * 0.05;
      this.shieldGraphic.setVisible(true).setPosition(this.x, this.y).setScale(pulse);
    } else {
      this.shieldGraphic.setVisible(false);
    }

    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - delta);
    if (this.attackAnimTimer > 0) this.attackAnimTimer = Math.max(0, this.attackAnimTimer - delta);
    if (this.armorHelmet)
      this.armorHelmet
        .setPosition(this.x, this.y - 17)
        .setFlipX(this.flipX)
        .setVisible(this.armor > 0);
    if (this.swordImage) {
      const facing = this.flipX ? -1 : 1;
      const swing = this.attackAnimTimer > 0 ? 10 : 0;
      this.swordImage
        .setPosition(this.x + facing * (13 + swing), this.y + 4)
        .setFlipX(this.flipX)
        .setRotation(facing * (this.attackAnimTimer > 0 ? 0.72 : 0.18));
    }
    if (this.magnetTimer > 0) {
      const pulse = 1 + Math.sin(this.scene.time.now / 150) * 0.1;
      this.magnetGraphic.setVisible(true).setPosition(this.x, this.y).setScale(pulse);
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

  takeDamage(amount: number): 'ignored' | 'shield' | 'armor' | 'health' {
    if (this.isInvincible) return 'ignored';
    if (this.consumeShield()) return 'shield';
    if (this.armor > 0) {
      this.armor = Math.max(0, this.armor - 1);
      this.isInvincible = true;
      this.invincibilityTimer = PLAYER.INVINCIBILITY_MS;
      const armorDef = getArmorById(this.armorTier);
      soundEngine.playArmorHit(this.armorTier);
      this.effects.spawnPickupBurst(this.x, this.y, armorDef.colorNum, 10);
      this.effects.spawnFloatingText(
        this.x,
        this.y - 28,
        this.armor > 0 ? 'БРОНЯ!' : 'БРОНЯ СЛОМАНА!',
        armorDef.colorHex,
        16
      );
      const body = this.body as Phaser.Physics.Arcade.Body;
      body.velocity.y = Math.min(body.velocity.y, -260);
      return 'armor';
    }
    this.health = Math.max(0, this.health - amount);
    this.tookDamageCount += 1;
    this.isInvincible = true;
    this.invincibilityTimer = PLAYER.INVINCIBILITY_MS;
    return 'health';
  }

  tryAttack(): {
    x: number;
    y: number;
    range: number;
    damage: number;
    knockback: number;
    isAxe: boolean;
    isCrit: boolean;
    canDeflectFireball: boolean;
    facing: number;
  } | null {
    const weapon = getWeaponById(this.weaponTier);
    if (this.weaponTier === 'none' || this.attackCooldown > 0 || this.dead) return null;
    this.attackCooldown = weapon.cooldownMs;
    this.attackAnimTimer = 190;
    const isAxe = isAxeWeapon(this.weaponTier);
    if (isAxe) soundEngine.playAxeSwing();
    else soundEngine.playSwordSwing();
    const isCrit = Math.random() < PLAYER.CRIT_CHANCE;
    if (isCrit) soundEngine.playCrit();
    const facing = this.flipX ? -1 : 1;
    this.effects.spawnAttackSlash(this.x, this.y, facing, weapon.colorNum, isAxe);
    return {
      x: this.x + facing * weapon.range * 0.52,
      y: this.y,
      range: weapon.range,
      damage: isCrit ? weapon.damage * PLAYER.CRIT_MULTIPLIER : weapon.damage,
      knockback: (weapon.knockback ?? (isAxe ? 24 : 12)) * (isCrit ? 1.5 : 1),
      isAxe,
      isCrit,
      canDeflectFireball: !!weapon.canDeflectFireball,
      facing,
    };
  }

  ignite(durationMs = 950): void {
    if (this.dead) return;
    this.burnTimer = Math.max(this.burnTimer, durationMs);
    if (!this.flameSprites.length) {
      for (let index = 0; index < 3; index++)
        this.flameSprites.push(
          this.scene.add
            .image(this.x, this.y, `fx_flame_${index % 2}`)
            .setDepth(145)
            .setScale(0.78)
        );
    }
    soundEngine.playBurn();
  }

  setLavaProximity(value: number): void {
    this.lavaProximity = Phaser.Math.Clamp(value, 0, 1);
  }

  setControlsEnabled(enabled: boolean): void {
    this.controlsEnabled = enabled;
    if (!enabled)
      this.currentInput = { left: false, right: false, jump: false, up: false, down: false };
  }

  isDead(): boolean {
    return this.dead;
  }

  playDeathAnimation(cause: 'lava' | 'zombie' | 'pvp'): void {
    if (this.dead) return;
    this.dead = true;
    this.setControlsEnabled(false);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.enable = false;
    this.effects.spawnDeathBurst(this.x, this.y, cause, this.glowColor);
    if (cause === 'lava') this.ignite(1100);
    this.scene.tweens.add({
      targets: this,
      rotation: cause === 'lava' ? 0 : this.flipX ? -2.4 : 2.4,
      x: this.x + (cause === 'lava' ? 0 : this.flipX ? -48 : 48),
      y: this.y + (cause === 'lava' ? 34 : -38),
      alpha: 0.25,
      duration: 760,
      ease: cause === 'lava' ? 'Quad.easeIn' : 'Quad.easeOut',
    });
  }

  stompBounce(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityY(-435);
    this.hasAirJump = true;
    this.isInAirJump = false;
    this.springLaunched = true;
    this.jumpCutApplied = false;
  }

  getAttackCooldownRatio(): number {
    const cooldown = getWeaponById(this.weaponTier).cooldownMs;
    return cooldown > 0 ? this.attackCooldown / cooldown : 0;
  }

  getArmor(): number {
    return this.armor;
  }
  getMaxArmor(): number {
    return this.maxArmor;
  }
  getArmorTier(): ArmorTier {
    return this.armorTier;
  }
  getWeaponTier(): WeaponTier {
    return this.weaponTier;
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + amount);
  }

  knockback(): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setVelocityY(LAVA.KNOCKBACK_VELOCITY);
  }

  setHorizontalBounds(minX: number, maxX: number): void {
    this.minX = minX;
    this.maxX = maxX;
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
    this.armorHelmet?.destroy();
    this.swordImage?.destroy();
    this.lavaUnderglow.destroy();
    this.flameSprites.forEach((flame) => flame.destroy());
    super.destroy(fromScene);
  }
}
