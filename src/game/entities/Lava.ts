import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';

export class Lava extends Phaser.GameObjects.Container {
  private waveGraphics: Phaser.GameObjects.Graphics;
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

    this.waveGraphics = scene.add.graphics();
    this.add(this.waveGraphics);

    this.bubbles = scene.add.particles(0, 0, 'particle_glow', {
      x: { min: 12, max: GAME_WIDTH - 12 },
      y: { min: 2, max: 28 },
      speedY: { min: -46, max: -16 },
      speedX: { min: -9, max: 9 },
      scale: { start: 0.18, end: 0 },
      alpha: { start: 0.62, end: 0 },
      lifespan: { min: 650, max: 1450 },
      frequency: 90,
      tint: color,
      blendMode: Phaser.BlendModes.ADD,
    });
    this.add(this.bubbles);
    this.draw(0);
  }

  update(delta: number): void {
    this.elapsed += delta;

    if (!this.isRising) {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - delta);
      if (this.countdownRemaining <= 0) {
        this.isRising = true;
      }
    } else {
      if (this.freezeTimer > 0) {
        this.freezeTimer = Math.max(0, this.freezeTimer - delta);
      }
      if (this.slowTimer > 0) {
        this.slowTimer = Math.max(0, this.slowTimer - delta);
      }

      let effectiveSpeed = this.riseSpeed;
      if (this.freezeTimer > 0) {
        effectiveSpeed = 0;
      } else if (this.slowTimer > 0) {
        effectiveSpeed = this.baseSpeed * this.slowFactor;
      }

      this.currentY -= (effectiveSpeed * delta) / 1000;
      this.setY(this.currentY);
    }

    this.draw(delta);
  }

  private draw(_delta: number): void {
    const g = this.waveGraphics;
    const time = this.elapsed / 1000;
    const frozen = this.freezeTimer > 0;
    const surfaceColor = frozen ? 0xdff9ff : 0xfff3a3;
    const crestColor = frozen ? 0x9beafe : 0xffc247;
    const bodyColor = frozen ? 0x3ba6c9 : this.lavaColor;
    const deepColor = frozen ? 0x155e75 : 0x8f1600;

    g.clear();

    const hazeAlpha = this.isRising ? 0.2 : 0.09;
    for (let index = 0; index < 24; index++) {
      const alpha = hazeAlpha * (1 - index / 24);
      g.fillStyle(frozen ? 0x8eeeff : this.lavaColor, alpha);
      g.fillRect(0, -118 + index * 5, GAME_WIDTH, 5);
    }

    const bodyDepth = GAME_HEIGHT + 400;
    g.fillStyle(deepColor, frozen ? 0.88 : 0.94);
    g.fillRect(0, 18, GAME_WIDTH, bodyDepth);

    const midWave: Phaser.Types.Math.Vector2Like[] = [];
    const hotWave: Phaser.Types.Math.Vector2Like[] = [];
    for (let x = 0; x <= GAME_WIDTH + 16; x += 16) {
      const slowWave = Math.sin(x / 74 + time * 2.15) * 7;
      const fastWave = Math.sin(x / 31 - time * 4.2) * 3.5;
      const bubbleWave = Math.sin(x / 113 + time * 1.2) * 5;
      const y = slowWave + fastWave + bubbleWave;
      midWave.push({ x, y: y + 13 });
      hotWave.push({ x, y: y * 0.58 - 3 });
    }

    g.fillStyle(bodyColor, frozen ? 0.82 : 0.9);
    g.beginPath();
    g.moveTo(0, 22);
    for (const point of midWave) {
      g.lineTo(point.x, point.y);
    }
    g.lineTo(GAME_WIDTH, bodyDepth);
    g.lineTo(0, bodyDepth);
    g.closePath();
    g.fillPath();

    g.lineStyle(8, frozen ? 0x9beafe : 0xff6a00, 0.72);
    g.beginPath();
    g.moveTo(0, hotWave[0]?.y ?? 0);
    for (const point of hotWave) {
      g.lineTo(point.x, point.y);
    }
    g.strokePath();

    g.lineStyle(3, surfaceColor, frozen ? 0.95 : 0.9);
    g.beginPath();
    g.moveTo(0, (hotWave[0]?.y ?? 0) - 3);
    for (const point of hotWave) {
      g.lineTo(point.x, point.y - 3);
    }
    g.strokePath();

    g.fillStyle(crestColor, frozen ? 0.72 : 0.45);
    for (let x = 18; x < GAME_WIDTH; x += 52) {
      const y = Math.sin(x / 43 + time * 3.2) * 6 + 10;
      g.fillCircle(x, y, frozen ? 2.4 : 3.6);
    }

    if (frozen) {
      g.lineStyle(2, 0xffffff, 0.78);
      for (let x = 8; x < GAME_WIDTH; x += 45) {
        const y = Math.sin(x / 52 + time) * 5 + 2;
        g.beginPath();
        g.moveTo(x, y + 4);
        g.lineTo(x + 14, y + 16);
        g.lineTo(x + 29, y + 6);
        g.strokePath();
      }
      this.bubbles.particleTint = 0xcffafe;
    } else {
      this.bubbles.particleTint = this.lavaColor;
    }
  }

  getCountdownSeconds(): number {
    if (this.isRising) {
      return 0;
    }
    return Math.ceil(this.countdownRemaining / 1000);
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
