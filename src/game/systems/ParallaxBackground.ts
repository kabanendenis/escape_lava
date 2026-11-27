import Phaser from 'phaser';
import { BIOMES, GAME_HEIGHT, GAME_WIDTH, WALL_THICKNESS } from '../config';
import { BiomeDefinition, BiomeId } from '../types';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

function parseHex(hex: string): [number, number, number] {
  const value = parseInt(hex.replace('#', ''), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function splitColor(color: number): [number, number, number] {
  return [(color >> 16) & 255, (color >> 8) & 255, color & 255];
}

function joinColor(red: number, green: number, blue: number): number {
  return (Math.round(red) << 16) | (Math.round(green) << 8) | Math.round(blue);
}

function lerpNumberColor(from: number, to: number, t: number): number {
  const a = splitColor(from);
  const b = splitColor(to);
  return joinColor(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
}

function lerpHexColor(from: string, to: string, t: number): string {
  const a = parseHex(from);
  const b = parseHex(to);
  return `#${joinColor(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
    .toString(16)
    .padStart(6, '0')}`;
}

interface BiomeBlend {
  skyTop: string;
  skyBottom: string;
  farColor: number;
  midColor: number;
  accentColor: number;
  particleColor: number;
  blendT: number;
  floorBand: number;
}

export class ParallaxBackground {
  private scene: Phaser.Scene;
  private sky: Phaser.GameObjects.Image;
  private skyCanvas: HTMLCanvasElement;
  private skyTexture: Phaser.Textures.CanvasTexture;
  private farLayer: Phaser.GameObjects.TileSprite;
  private midLayer: Phaser.GameObjects.TileSprite;
  private leftWall: Phaser.GameObjects.TileSprite;
  private rightWall: Phaser.GameObjects.TileSprite;
  private embers: Phaser.GameObjects.Particles.ParticleEmitter;
  private lastSkyKey = '';
  private elapsed = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.skyTexture = this.createSkyTexture();
    this.skyCanvas = this.skyTexture.getSourceImage() as HTMLCanvasElement;

    this.sky = scene.add
      .image(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'bg_sky_dynamic')
      .setScrollFactor(0)
      .setDepth(-100);

    this.farLayer = scene.add
      .tileSprite(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH + 96, GAME_HEIGHT + 96, 'bg_far')
      .setScrollFactor(0)
      .setDepth(-90)
      .setAlpha(0.72);

    this.midLayer = scene.add
      .tileSprite(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH + 72, GAME_HEIGHT + 72, 'bg_mid')
      .setScrollFactor(0)
      .setDepth(-80)
      .setAlpha(0.78);

    this.leftWall = scene.add
      .tileSprite(WALL_THICKNESS / 2, GAME_HEIGHT / 2, WALL_THICKNESS, GAME_HEIGHT, 'wall_side')
      .setScrollFactor(0)
      .setDepth(-10);
    this.rightWall = scene.add
      .tileSprite(
        GAME_WIDTH - WALL_THICKNESS / 2,
        GAME_HEIGHT / 2,
        WALL_THICKNESS,
        GAME_HEIGHT,
        'wall_side'
      )
      .setScrollFactor(0)
      .setDepth(-10)
      .setFlipX(true);

    this.embers = scene.add.particles(GAME_WIDTH / 2, GAME_HEIGHT / 2, 'particle_glow', {
      x: { min: -GAME_WIDTH / 2, max: GAME_WIDTH / 2 },
      y: { min: -GAME_HEIGHT / 2, max: GAME_HEIGHT / 2 },
      lifespan: { min: 2400, max: 5200 },
      speedY: { min: -18, max: 10 },
      speedX: { min: -8, max: 8 },
      scale: { start: 0.18, end: 0 },
      alpha: { start: 0.36, end: 0 },
      frequency: 180,
      blendMode: Phaser.BlendModes.ADD,
    });
    this.embers.setScrollFactor(0);
    this.embers.setDepth(-15);

    this.update(scene.cameras.main.scrollY, 1, 0);
  }

  update(scrollY: number, currentFloor: number, delta: number, forcedBiomeId?: BiomeId): void {
    this.elapsed += delta;
    const blend = this.getBiomeBlend(currentFloor, forcedBiomeId);

    this.updateSky(blend);

    this.farLayer.setPosition(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    this.midLayer.setPosition(GAME_WIDTH / 2, GAME_HEIGHT / 2);
    this.farLayer.tilePositionY = scrollY * 0.14;
    this.midLayer.tilePositionY = scrollY * 0.32;
    this.farLayer.setTint(blend.farColor);
    this.midLayer.setTint(blend.midColor);

    this.leftWall.tilePositionY = scrollY;
    this.rightWall.tilePositionY = scrollY;
    const trimAlpha = 0.72 + Math.sin(this.elapsed / 420) * 0.16;
    this.leftWall.setAlpha(trimAlpha);
    this.rightWall.setAlpha(trimAlpha);
    this.leftWall.setTint(lerpNumberColor(0xffffff, blend.accentColor, 0.18));
    this.rightWall.setTint(lerpNumberColor(0xffffff, blend.accentColor, 0.18));

    this.embers.particleTint = blend.particleColor;
  }

  destroy(): void {
    this.sky.destroy();
    this.farLayer.destroy();
    this.midLayer.destroy();
    this.leftWall.destroy();
    this.rightWall.destroy();
    this.embers.destroy();
  }

  private createSkyTexture(): Phaser.Textures.CanvasTexture {
    const existing = this.scene.textures.get('bg_sky_dynamic') as
      | Phaser.Textures.CanvasTexture
      | undefined;
    if (existing && existing.getSourceImage() instanceof HTMLCanvasElement) {
      return existing;
    }

    const canvas = document.createElement('canvas');
    canvas.width = GAME_WIDTH;
    canvas.height = GAME_HEIGHT;
    const texture = this.scene.textures.addCanvas('bg_sky_dynamic', canvas);
    if (!texture) {
      throw new Error('Failed to create dynamic sky texture');
    }
    return texture;
  }

  private getBiomeBlend(floor: number, forcedBiomeId?: BiomeId): BiomeBlend {
    let index = forcedBiomeId
      ? Math.max(
          0,
          BIOMES.findIndex((biome) => biome.id === forcedBiomeId)
        )
      : 0;
    if (!forcedBiomeId) {
      for (let biomeIndex = 0; biomeIndex < BIOMES.length; biomeIndex++) {
        if (floor >= BIOMES[biomeIndex].startFloor) {
          index = biomeIndex;
        }
      }
    }

    const current = BIOMES[index];
    const next = forcedBiomeId ? undefined : (BIOMES[index + 1] as BiomeDefinition | undefined);
    let t = 0;
    if (next) {
      t = smoothstep(
        (floor - current.startFloor) / Math.max(1, next.startFloor - current.startFloor)
      );
    }

    return {
      skyTop: lerpHexColor(current.skyTop, next?.skyTop ?? current.skyTop, t),
      skyBottom: lerpHexColor(current.skyBottom, next?.skyBottom ?? current.skyBottom, t),
      farColor: lerpNumberColor(current.farColor, next?.farColor ?? current.farColor, t),
      midColor: lerpNumberColor(current.midColor, next?.midColor ?? current.midColor, t),
      accentColor: lerpNumberColor(
        current.accentColor,
        next?.accentColor ?? current.accentColor,
        t
      ),
      particleColor: lerpNumberColor(
        current.particleColor,
        next?.particleColor ?? current.particleColor,
        t
      ),
      blendT: t,
      floorBand: Math.floor(floor / 4),
    };
  }

  private updateSky(blend: BiomeBlend): void {
    const key = `${blend.skyTop}:${blend.skyBottom}:${blend.floorBand}`;
    if (key === this.lastSkyKey) {
      return;
    }
    this.lastSkyKey = key;

    const ctx = this.skyCanvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const gradient = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
    gradient.addColorStop(0, blend.skyTop);
    gradient.addColorStop(0.56, lerpHexColor(blend.skyTop, blend.skyBottom, 0.55));
    gradient.addColorStop(1, blend.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const nebula = ctx.createRadialGradient(
      GAME_WIDTH * 0.55,
      GAME_HEIGHT * 0.28,
      20,
      GAME_WIDTH * 0.55,
      GAME_HEIGHT * 0.28,
      GAME_WIDTH * 0.62
    );
    const accent = `#${blend.accentColor.toString(16).padStart(6, '0')}`;
    nebula.addColorStop(0, `${accent}30`);
    nebula.addColorStop(0.52, `${accent}0d`);
    nebula.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    const starStrength = clamp01((blend.floorBand - 8) / 14) * 0.8 + blend.blendT * 0.18;
    if (starStrength > 0.03) {
      ctx.fillStyle = '#ffffff';
      for (let index = 0; index < 90; index++) {
        const x = (index * 197 + blend.floorBand * 17) % GAME_WIDTH;
        const y = (index * 89 + 31) % Math.floor(GAME_HEIGHT * 0.72);
        const size = index % 11 === 0 ? 2 : 1;
        ctx.globalAlpha = starStrength * (0.18 + ((index * 37) % 70) / 100);
        ctx.fillRect(x, y, size, size);
      }
      ctx.globalAlpha = 1;
    }

    this.skyTexture.refresh();
  }
}
