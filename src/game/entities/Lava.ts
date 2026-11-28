import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';

export class Lava extends Phaser.GameObjects.Container {
  private hazeSprite: Phaser.GameObjects.Image;
  private bodyRect: Phaser.GameObjects.Rectangle;
  private waveLayer1: Phaser.GameObjects.TileSprite;
  private waveLayer2: Phaser.GameObjects.TileSprite;
  private glowCrest: Phaser.GameObjects.TileSprite;
  private riseSpeed: number;
  private baseSpeed: number;
  private currentY: number;
  private lavaColor: number;
  private startDelay: number;
  private countdownRemaining: number;
  private isRising = false;
  private slowTimer = 0;
  private freezeTimer = 0;
  private slowFactor = 0.2;
  private elapsed = 0;
  private bubbles: Phaser.GameObjects.Particles.ParticleEmitter;

  constructor(
    scene: Phaser.Scene,
    startY: number,
    riseSpeed: number,
    color: number,
    startDelay = 4000
  ) {
    super(scene, 0, startY);
    this.currentY = startY;
    this.riseSpeed = riseSpeed;
    this.baseSpeed = riseSpeed;
    this.lavaColor = color;
    this.startDelay = startDelay;
    this.countdownRemaining = startDelay;
    scene.add.existing(this);
    this.setDepth(100);

    this.hazeSprite = scene.add
      .image(0, -148, 'lava_haze_normal')
      .setOrigin(0, 0)
      .setDisplaySize(GAME_WIDTH, 150)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.bodyRect = scene.add
      .rectangle(0, 34, GAME_WIDTH, GAME_HEIGHT + 400, color, 0.94)
      .setOrigin(0, 0);
    this.waveLayer1 = scene.add
      .tileSprite(0, 0, GAME_WIDTH, 64, 'lava_wave_normal')
      .setOrigin(0, 0);
    this.waveLayer2 = scene.add
      .tileSprite(0, 7, GAME_WIDTH, 64, 'lava_wave_normal')
      .setOrigin(0, 0)
      .setAlpha(0.48);
    this.waveLayer2.setScale(1, 0.82);
    this.glowCrest = scene.add
      .tileSprite(0, -18, GAME_WIDTH, 48, 'lava_glow_crest')
      .setOrigin(0, 0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.78);
    this.add([this.hazeSprite, this.bodyRect, this.waveLayer2, this.waveLayer1, this.glowCrest]);

    this.bubbles = scene.add.particles(0, 0, 'particle_glow', {
      x: { min: 12, max: GAME_WIDTH - 12 },
      y: { min: 2, max: 28 },
      speedY: { min: -46, max: -16 },
      speedX: { min: -9, max: 9 },
      scale: { start: 0.16, end: 0 },
      alpha: { start: 0.55, end: 0 },
      lifespan: { min: 650, max: 1350 },
      frequency: 130,
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
    });
    this.add(this.bubbles);
    this.updateVisualState();
  }

  update(delta: number): void {
    this.elapsed += delta;
    if (!this.isRising) {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - delta);
      if (this.countdownRemaining <= 0) this.isRising = true;
    } else {
      if (this.freezeTimer > 0) this.freezeTimer = Math.max(0, this.freezeTimer - delta);
      if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - delta);
      let effectiveSpeed = this.riseSpeed;
      if (this.freezeTimer > 0) effectiveSpeed = 0;
      else if (this.slowTimer > 0) effectiveSpeed = this.baseSpeed * this.slowFactor;
      this.currentY -= (effectiveSpeed * delta) / 1000;
      this.setY(this.currentY);
    }
    const time = this.elapsed / 1000;
    this.waveLayer1.tilePositionX += delta * 0.028;
    this.waveLayer2.tilePositionX -= delta * 0.017;
    this.waveLayer1.y = Math.sin(time * 2.1) * 3;
    this.waveLayer2.y = 7 + Math.sin(time * 1.55 + 1.4) * 4;
    this.hazeSprite.alpha = this.isRising ? 0.95 : 0.45;
    this.glowCrest.tilePositionX += delta * 0.011;
    this.glowCrest.alpha = this.freezeTimer > 0 ? 0.15 : 0.8 + Math.sin(time * 4.2) * 0.15;
    this.updateVisualState();
  }

  private updateVisualState(): void {
    const frozen = this.freezeTimer > 0;
    const waveKey = frozen ? 'lava_wave_frozen' : 'lava_wave_normal';
    const hazeKey = frozen ? 'lava_haze_frozen' : 'lava_haze_normal';
    if (this.waveLayer1.texture.key !== waveKey) {
      this.waveLayer1.setTexture(waveKey);
      this.waveLayer2.setTexture(waveKey);
      this.hazeSprite.setTexture(hazeKey);
    }
    this.bodyRect.fillColor = frozen ? 0x155e75 : this.lavaColor;
    this.waveLayer1.setTint(frozen ? 0xffffff : this.lavaColor);
    this.waveLayer2.setTint(frozen ? 0xe0f2fe : 0xffc247);
    this.glowCrest.setTint(frozen ? 0x67e8f9 : 0xffffff);
    this.bubbles.particleTint = frozen ? 0xcffafe : this.lavaColor;
  }

  getCountdownSeconds(): number {
    return this.isRising ? 0 : Math.ceil(this.countdownRemaining / 1000);
  }
  isStarted(): boolean {
    return this.isRising;
  }
  getStartDelay(): number {
    return this.startDelay;
  }
  getY(): number {
    return this.currentY;
  }
  setSpeed(speed: number): void {
    this.riseSpeed = speed;
    this.baseSpeed = speed;
  }
  getSpeed(): number {
    return this.riseSpeed;
  }
  applySlow(durationMs: number): void {
    this.slowTimer = Math.min(5000, this.slowTimer + durationMs);
  }
  applyFreeze(durationMs: number): void {
    this.freezeTimer = Math.max(this.freezeTimer, durationMs);
    this.updateVisualState();
  }
  isFrozen(): boolean {
    return this.freezeTimer > 0;
  }
  getFreezeRemaining(): number {
    return this.freezeTimer;
  }
  getSlowRemaining(): number {
    return this.slowTimer;
  }
}
