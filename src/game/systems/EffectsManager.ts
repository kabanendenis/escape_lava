import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';

export class EffectsManager {
  private scene: Phaser.Scene;
  private vignette: Phaser.GameObjects.Graphics;
  private flashOverlay: Phaser.GameObjects.Rectangle;
  private hitStopActive = false;
  private destroyed = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.vignette = scene.add.graphics().setScrollFactor(0).setDepth(850);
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

    const ring = this.scene.add.graphics().setDepth(149);
    ring.lineStyle(3, color, 0.85);
    ring.strokeCircle(x, y, 8);
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 330,
      ease: 'Cubic.easeOut',
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        ring.clear();
        ring.lineStyle(3 * (1 - t), color, 0.85 * (1 - t));
        ring.strokeCircle(x, y, 8 + t * 42);
      },
      onComplete: () => ring.destroy(),
    });
  }

  spawnPortalWarp(x: number, y: number, color: number): void {
    this.spawnPickupBurst(x, y, color, 14);
    const warp = this.scene.add.graphics().setDepth(151);
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 420,
      ease: 'Cubic.easeOut',
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        warp.clear();
        warp.lineStyle(4 * (1 - t), color, 0.9 * (1 - t));
        warp.strokeEllipse(x, y, 24 + t * 70, 42 + t * 110);
      },
      onComplete: () => warp.destroy(),
    });
  }

  spawnCrumbleDebris(x: number, y: number, widthPx: number): void {
    const count = Math.max(5, Math.floor(widthPx / 18));
    for (let index = 0; index < count; index++) {
      const debris = this.scene.add.image(
        x - widthPx / 2 + (index + 0.5) * (widthPx / count),
        y,
        'particle_debris'
      );
      debris.setDepth(140);
      this.scene.tweens.add({
        targets: debris,
        x: debris.x + Phaser.Math.Between(-28, 28),
        y: y + Phaser.Math.Between(38, 95),
        rotation: Phaser.Math.FloatBetween(-2.5, 2.5),
        alpha: 0,
        duration: 620,
        ease: 'Quad.easeIn',
        onComplete: () => debris.destroy(),
      });
    }
  }

  spawnBounceWave(x: number, y: number): void {
    const wave = this.scene.add.graphics().setDepth(145);
    this.scene.tweens.addCounter({
      from: 0,
      to: 1,
      duration: 360,
      ease: 'Cubic.easeOut',
      onUpdate: (tween) => {
        const t = tween.getValue() ?? 0;
        wave.clear();
        wave.lineStyle(4 * (1 - t), 0xa3e635, 0.85 * (1 - t));
        wave.strokeEllipse(x, y, 24 + t * 92, 10 + t * 28);
      },
      onComplete: () => wave.destroy(),
    });
  }

  spawnFloatingText(x: number, y: number, text: string, color: string, fontSize = 20): void {
    const label = this.scene.add
      .text(x, y, text, {
        fontFamily: 'Arial Black, Arial, sans-serif',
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
    this.vignette.clear();
    if (dangerLevel <= 0.02) {
      return;
    }

    const pulse = dangerLevel > 0.35 ? 0.78 + Math.sin(time / 145) * 0.22 : 1;
    const alpha = Math.min(0.42, dangerLevel * 0.46) * pulse;
    const bottomHeight = 105 + dangerLevel * 75;
    for (let index = 0; index < 18; index++) {
      const stripAlpha = alpha * (1 - index / 18) * 0.32;
      this.vignette.fillStyle(0xff3200, stripAlpha);
      this.vignette.fillRect(
        0,
        GAME_HEIGHT - bottomHeight + index * (bottomHeight / 18),
        GAME_WIDTH,
        bottomHeight / 18 + 1
      );
    }

    const edgeAlpha = alpha * 0.32;
    for (let index = 0; index < 9; index++) {
      const size = 8 + index * 8;
      const stripAlpha = edgeAlpha * (1 - index / 9);
      this.vignette.fillStyle(0xff5400, stripAlpha);
      this.vignette.fillRect(0, 0, size, GAME_HEIGHT);
      this.vignette.fillRect(GAME_WIDTH - size, 0, size, GAME_HEIGHT);
    }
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
