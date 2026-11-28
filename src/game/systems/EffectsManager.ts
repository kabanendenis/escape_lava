import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { UI_TEXT_RESOLUTION } from '../ui/uiHelpers';

export class EffectsManager {
  private scene: Phaser.Scene;
  private vignette: Phaser.GameObjects.Image;
  private flashOverlay: Phaser.GameObjects.Rectangle;
  private hitStopActive = false;
  private destroyed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.vignette = scene.add
      .image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'danger_vignette')
      .setScrollFactor(0)
      .setDepth(850)
      .setAlpha(0);
    this.flashOverlay = scene.add
      .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0xff2038, 0)
      .setScrollFactor(0)
      .setDepth(990);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
  }

  spawnJumpDust(x: number, y: number, color = 0xd6c7b2): void {
    this.spawnPuffs(x, y, color, 6, 0.16, 42);
  }

  spawnLandDust(x: number, y: number): void {
    this.spawnPuffs(x, y, 0xd6c7b2, 9, 0.22, 68);
  }

  spawnWallSpark(x: number, y: number, color: number): void {
    for (let index = 0; index < 3; index++) {
      const spark = this.scene.add.image(x, y, 'particle_spark').setTint(color).setDepth(120);
      const direction = x < GAME_WIDTH / 2 ? 1 : -1;
      this.scene.tweens.add({
        targets: spark,
        x: x + direction * (12 + index * 6),
        y: y + 12 + index * 7,
        alpha: 0,
        scale: 0.2,
        duration: 260,
        ease: 'Quad.easeOut',
        onComplete: () => spark.destroy(),
      });
    }
  }

  spawnTrailGhost(sprite: Phaser.GameObjects.Sprite, tint: number): void {
    const ghost = this.scene.add
      .image(sprite.x, sprite.y, sprite.texture.key)
      .setFlipX(sprite.flipX)
      .setRotation(sprite.rotation)
      .setScale(sprite.scaleX, sprite.scaleY)
      .setTint(tint)
      .setAlpha(0.34)
      .setDepth(Math.max(0, sprite.depth - 1));
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      scaleX: sprite.scaleX * 1.08,
      scaleY: sprite.scaleY * 1.08,
      duration: 240,
      ease: 'Quad.easeOut',
      onComplete: () => ghost.destroy(),
    });
  }

  spawnPickupBurst(x: number, y: number, color: number, count = 9): void {
    for (let index = 0; index < count; index++) {
      const angle = (index / count) * Math.PI * 2;
      const spark = this.scene.add
        .image(x, y, 'particle_spark')
        .setTint(color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(150);
      this.scene.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * 36,
        y: y + Math.sin(angle) * 36,
        alpha: 0,
        scale: 0.15,
        duration: 360,
        ease: 'Cubic.easeOut',
        onComplete: () => spark.destroy(),
      });
    }

    this.spawnFxRing(x, y, color, 1.65, 1.65, 330, 149);
  }

  spawnPortalWarp(x: number, y: number, color: number): void {
    this.spawnPickupBurst(x, y, color, 14);
    this.spawnFxRing(x, y, color, 1.7, 2.7, 420, 151);
  }

  spawnCrumbleDebris(x: number, y: number, widthPx: number): void {
    const count = Phaser.Math.Clamp(Math.floor(widthPx / 15), 10, 14);
    for (let index = 0; index < count; index++) {
      const debris = this.scene.add
        .image(x - widthPx / 2 + (index + 0.5) * (widthPx / count), y, `chunk_crumble_${index % 3}`)
        .setDepth(140)
        .setScale(Phaser.Math.FloatBetween(0.75, 1.25));
      const dx = Phaser.Math.Between(-46, 46);
      this.scene.tweens.add({
        targets: debris,
        x: debris.x + dx * 0.45,
        y: y - Phaser.Math.Between(18, 46),
        rotation: Phaser.Math.FloatBetween(-1.2, 1.2),
        duration: 150,
        ease: 'Quad.easeOut',
      });
      this.scene.tweens.add({
        targets: debris,
        x: debris.x + dx,
        y: y + Phaser.Math.Between(55, 115),
        rotation: Phaser.Math.FloatBetween(-3, 3),
        alpha: 0,
        delay: 145,
        duration: 540,
        ease: 'Quad.easeIn',
        onComplete: () => debris.destroy(),
      });
    }
    this.spawnPickupBurst(x, y, 0xff8a2a, 8);
  }

  spawnAttackSlash(x: number, y: number, dir: number, color: number, isAxe: boolean): void {
    const slash = this.scene.add
      .image(x + dir * 28, y, isAxe ? 'axe_slash' : 'sword_slash')
      .setTint(color)
      .setFlipX(dir < 0)
      .setScale(isAxe ? 1.15 : 0.9)
      .setAlpha(0.9)
      .setDepth(260)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: slash,
      alpha: 0,
      scale: isAxe ? 1.75 : 1.35,
      rotation: dir * (isAxe ? 0.38 : 0.2),
      duration: isAxe ? 210 : 150,
      onComplete: () => slash.destroy(),
    });
  }

  spawnDeathBurst(
    x: number,
    y: number,
    cause: 'lava' | 'zombie' | 'pvp',
    primaryColor: number
  ): void {
    const count = cause === 'lava' ? 12 : 15;
    for (let i = 0; i < count; i++) {
      const key = cause === 'lava' ? `fx_flame_${i % 2}` : `chunk_crumble_${i % 3}`;
      const bit = this.scene.add
        .image(x, y, key)
        .setTint(cause === 'lava' ? 0xffffff : primaryColor)
        .setDepth(280)
        .setScale(cause === 'lava' ? 1.15 : 0.9);
      const angle =
        cause === 'lava'
          ? -Math.PI / 2 + Phaser.Math.FloatBetween(-0.45, 0.45)
          : (i / count) * Math.PI * 2;
      this.scene.tweens.add({
        targets: bit,
        x: x + Math.cos(angle) * Phaser.Math.Between(18, 58),
        y: y + Math.sin(angle) * Phaser.Math.Between(20, 76),
        alpha: 0,
        rotation: Phaser.Math.FloatBetween(-2, 2),
        duration: 650,
        onComplete: () => bit.destroy(),
      });
    }
  }

  spawnZombieDefeat(x: number, y: number, color = 0x4ade80): void {
    for (let i = 0; i < 12; i++) {
      const bit = this.scene.add
        .image(x, y, `chunk_crumble_${i % 3}`)
        .setTint(color)
        .setDepth(180)
        .setScale(0.72);
      const angle = (i / 12) * Math.PI * 2;
      this.scene.tweens.add({
        targets: bit,
        x: x + Math.cos(angle) * Phaser.Math.Between(16, 48),
        y: y + Math.sin(angle) * Phaser.Math.Between(12, 42),
        alpha: 0,
        rotation: Phaser.Math.FloatBetween(-2.5, 2.5),
        duration: 520,
        onComplete: () => bit.destroy(),
      });
    }
  }

  spawnBounceWave(x: number, y: number): void {
    this.spawnFxRing(x, y, 0xa3e635, 2.2, 0.85, 360, 145);
  }

  spawnFloatingText(x: number, y: number, text: string, color: string, fontSize = 20): void {
    const label = this.scene.add
      .text(x, y, text, {
        fontFamily: 'Arial Black, Arial, sans-serif',
        resolution: UI_TEXT_RESOLUTION,
        fontSize: `${fontSize}px`,
        color,
        stroke: '#08111f',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(500);
    this.scene.tweens.add({
      targets: label,
      y: y - 48,
      alpha: 0,
      scale: 1.12,
      duration: 850,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  updateDangerVignette(dangerLevel: number, time: number): void {
    if (dangerLevel <= 0.02) {
      this.vignette.setAlpha(0);
      return;
    }
    const pulse = dangerLevel > 0.35 ? 0.78 + Math.sin(time / 145) * 0.22 : 1;
    this.vignette.setAlpha(Math.min(0.78, dangerLevel * 0.82) * pulse);
  }

  flashDamage(): void {
    this.flashOverlay.setAlpha(0.3);
    this.scene.tweens.killTweensOf(this.flashOverlay);
    this.scene.tweens.add({
      targets: this.flashOverlay,
      alpha: 0,
      duration: 230,
      ease: 'Quad.easeOut',
    });
    this.scene.cameras.main.shake(130, 0.011);
  }

  triggerHitStop(durationMs = 45): void {
    if (this.hitStopActive || this.destroyed) {
      return;
    }
    this.hitStopActive = true;
    this.scene.physics.world.pause();
    this.scene.time.delayedCall(durationMs, () => {
      if (!this.destroyed && this.scene.scene.isActive()) {
        this.scene.physics.world.resume();
      }
      this.hitStopActive = false;
    });
  }

  spawnSwordSlash(x: number, y: number, flipX: boolean, color: number, range: number): void {
    const slash = this.scene.add
      .image(x, y, 'sword_slash')
      .setTint(color)
      .setFlipX(flipX)
      .setScale(range / 96)
      .setAlpha(0.88)
      .setDepth(260)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: slash,
      alpha: 0,
      scaleX: (range / 96) * 1.45,
      scaleY: (range / 96) * 1.25,
      rotation: flipX ? -0.18 : 0.18,
      duration: 150,
      ease: 'Cubic.easeOut',
      onComplete: () => slash.destroy(),
    });
  }

  spawnZombiePoof(x: number, y: number, color = 0x3fae52): void {
    for (let index = 0; index < 11; index++) {
      const poof = this.scene.add
        .image(x, y - 8, index % 3 === 0 ? 'particle_debris' : 'particle_smoke')
        .setTint(index % 3 === 0 ? color : 0x86efac)
        .setDepth(170)
        .setAlpha(0.82)
        .setScale(0.65);
      const angle = (index / 11) * Math.PI * 2;
      this.scene.tweens.add({
        targets: poof,
        x: x + Math.cos(angle) * Phaser.Math.Between(12, 36),
        y: y - 8 + Math.sin(angle) * Phaser.Math.Between(8, 30) - 10,
        alpha: 0,
        rotation: Phaser.Math.FloatBetween(-1.8, 1.8),
        duration: 460,
        ease: 'Quad.easeOut',
        onComplete: () => poof.destroy(),
      });
    }
  }

  private spawnFxRing(
    x: number,
    y: number,
    color: number,
    scaleX: number,
    scaleY: number,
    duration: number,
    depth: number
  ): void {
    const ring = this.scene.add
      .image(x, y, 'fx_ring')
      .setTint(color)
      .setScale(0.18, 0.18)
      .setAlpha(0.9)
      .setDepth(depth)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.scene.tweens.add({
      targets: ring,
      scaleX,
      scaleY,
      alpha: 0,
      duration,
      ease: 'Cubic.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.vignette.destroy();
    this.flashOverlay.destroy();
  }

  private spawnPuffs(
    x: number,
    y: number,
    color: number,
    count: number,
    scale: number,
    distance: number
  ): void {
    for (let index = 0; index < count; index++) {
      const angle = Math.PI + (index / Math.max(1, count - 1)) * Math.PI;
      const puff = this.scene.add
        .image(x, y, 'particle_smoke')
        .setTint(color)
        .setAlpha(0.5)
        .setScale(scale)
        .setDepth(110);
      this.scene.tweens.add({
        targets: puff,
        x: x + Math.cos(angle) * distance * Phaser.Math.FloatBetween(0.45, 1),
        y: y + Math.sin(angle) * 15 - Phaser.Math.Between(0, 12),
        alpha: 0,
        scale: scale * 2.3,
        duration: 420,
        ease: 'Quad.easeOut',
        onComplete: () => puff.destroy(),
      });
    }
  }
}
