import Phaser from 'phaser';
import { ARMORS, BIOMES, GAME_HEIGHT, GAME_WIDTH, SKINS, WEAPONS } from '../config';
import { BiomeDefinition, SkinDefinition } from '../types';

type SkinPose = 'idle' | 'run' | 'jump' | 'fall' | 'flip' | 'wall' | 'climb' | 'attack';
type DrawCallback = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

function makeCanvas(width: number, height: number, draw: DrawCallback): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    draw(ctx, width, height);
  }
  return canvas;
}

function addCanvas(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): void {
  if (!scene.textures.exists(key)) {
    scene.textures.addCanvas(key, canvas);
  }
}

function shade(hex: string, amount: number): string {
  const value = hex.replace('#', '');
  const number = parseInt(value, 16);
  const red = Math.max(0, Math.min(255, (number >> 16) + amount));
  const green = Math.max(0, Math.min(255, ((number >> 8) & 255) + amount));
  const blue = Math.max(0, Math.min(255, (number & 255) + amount));
  return `#${((red << 16) | (green << 8) | blue).toString(16).padStart(6, '0')}`;
}

function rgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '');
  const number = parseInt(value, 16);
  return `rgba(${number >> 16},${(number >> 8) & 255},${number & 255},${alpha})`;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fillRounded(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  fill: string | CanvasGradient | CanvasPattern
): void {
  roundedRect(ctx, x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeLimb(
  ctx: CanvasRenderingContext2D,
  points: Array<[number, number]>,
  color: string,
  width = 4
): void {
  ctx.strokeStyle = 'rgba(3,7,18,0.88)';
  ctx.lineWidth = width + 2;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) {
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) {
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function skinPosePoints(
  pose: SkinPose,
  frame: number
): {
  leftArm: Array<[number, number]>;
  rightArm: Array<[number, number]>;
  leftLeg: Array<[number, number]>;
  rightLeg: Array<[number, number]>;
  lean: number;
} {
  const runA = frame % 2 === 0 ? 1 : -1;
  const climbA = frame % 2 === 0 ? 1 : -1;
  const idleA = frame % 2 === 0 ? 1 : -1;

  if (pose === 'run') {
    return {
      leftArm: [
        [16, 21],
        [11 - runA * 3, 28],
        [8 - runA * 4, 33],
      ],
      rightArm: [
        [20, 21],
        [25 + runA * 3, 27],
        [28 + runA * 4, 31],
      ],
      leftLeg: [
        [16, 31],
        [12 + runA * 4, 38],
        [9 + runA * 5, 45],
      ],
      rightLeg: [
        [20, 31],
        [25 - runA * 4, 38],
        [28 - runA * 5, 45],
      ],
      lean: runA * 0.08,
    };
  }
  if (pose === 'attack') {
    const windup = frame === 0;
    return {
      leftArm: windup
        ? [
            [16, 21],
            [11, 13],
            [8, 9],
          ]
        : [
            [16, 21],
            [9, 27],
            [5, 31],
          ],
      rightArm: windup
        ? [
            [20, 21],
            [26, 11],
            [30, 7],
          ]
        : [
            [20, 21],
            [30, 23],
            [34, 27],
          ],
      leftLeg: [
        [16, 31],
        [13, 39],
        [10, 46],
      ],
      rightLeg: [
        [20, 31],
        [25, 38],
        [29, 44],
      ],
      lean: windup ? -0.12 : 0.28,
    };
  }
  if (pose === 'jump') {
    return {
      leftArm: [
        [16, 20],
        [10, 15],
        [8, 9],
      ],
      rightArm: [
        [20, 20],
        [27, 15],
        [29, 9],
      ],
      leftLeg: [
        [16, 31],
        [11, 36],
        [13, 42],
      ],
      rightLeg: [
        [20, 31],
        [25, 35],
        [23, 42],
      ],
      lean: 0,
    };
  }
  if (pose === 'fall') {
    return {
      leftArm: [
        [16, 20],
        [9, 23],
        [6, 28],
      ],
      rightArm: [
        [20, 20],
        [28, 23],
        [31, 28],
      ],
      leftLeg: [
        [16, 31],
        [13, 39],
        [11, 47],
      ],
      rightLeg: [
        [20, 31],
        [24, 39],
        [26, 47],
      ],
      lean: 0,
    };
  }
  if (pose === 'wall') {
    return {
      leftArm: [
        [16, 20],
        [10, 15],
        [8, 12],
      ],
      rightArm: [
        [20, 21],
        [26, 26],
        [29, 31],
      ],
      leftLeg: [
        [16, 31],
        [11, 36],
        [8, 41],
      ],
      rightLeg: [
        [20, 31],
        [25, 38],
        [28, 44],
      ],
      lean: -0.18,
    };
  }
  if (pose === 'climb') {
    return {
      leftArm: [
        [16, 20],
        [12, 15 - climbA * 2],
        [14, 10 - climbA * 3],
      ],
      rightArm: [
        [20, 20],
        [24, 16 + climbA * 2],
        [22, 11 + climbA * 3],
      ],
      leftLeg: [
        [16, 31],
        [13, 37 + climbA * 2],
        [14, 44],
      ],
      rightLeg: [
        [20, 31],
        [23, 37 - climbA * 2],
        [22, 44],
      ],
      lean: 0,
    };
  }
  if (pose === 'flip') {
    return {
      leftArm: [
        [16, 20],
        [10, 18],
        [7, 22],
      ],
      rightArm: [
        [20, 20],
        [26, 18],
        [30, 22],
      ],
      leftLeg: [
        [16, 31],
        [12, 35],
        [15, 39],
      ],
      rightLeg: [
        [20, 31],
        [24, 35],
        [21, 39],
      ],
      lean: 0.68,
    };
  }

  return {
    leftArm: [
      [16, 21],
      [12, 28 + idleA],
      [10, 34],
    ],
    rightArm: [
      [20, 21],
      [24, 28 - idleA],
      [26, 34],
    ],
    leftLeg: [
      [16, 31],
      [14, 39],
      [13, 46],
    ],
    rightLeg: [
      [20, 31],
      [22, 39],
      [23, 46],
    ],
    lean: idleA * 0.025,
  };
}

function drawSkinAccessories(
  ctx: CanvasRenderingContext2D,
  skin: SkinDefinition,
  pose: SkinPose,
  frame: number
): void {
  const wave = Math.sin(frame * 1.7) * 2;
  ctx.save();

  if (skin.id === 'cyber' || skin.id === 'ninja') {
    ctx.strokeStyle = skin.accentColor;
    ctx.lineWidth = skin.id === 'cyber' ? 3 : 2.5;
    ctx.shadowColor = skin.accentColor;
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.moveTo(13, 17);
    ctx.bezierCurveTo(5, 19 + wave, 2, 25 - wave, 4, 32 + wave);
    ctx.stroke();
    if (skin.id === 'ninja') {
      ctx.fillStyle = skin.accentColor;
      ctx.fillRect(10, 8, 16, 3);
      ctx.beginPath();
      ctx.moveTo(24, 9);
      ctx.lineTo(31, 5 + wave);
      ctx.lineTo(28, 12);
      ctx.fill();
    }
  }

  if (skin.id === 'magma') {
    ctx.fillStyle = skin.accentColor;
    ctx.shadowColor = skin.primaryColor;
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.moveTo(10, 8);
    ctx.lineTo(7, 1);
    ctx.lineTo(14, 5);
    ctx.moveTo(26, 8);
    ctx.lineTo(29, 1);
    ctx.lineTo(22, 5);
    ctx.fill();
    ctx.fillStyle = rgba(skin.primaryColor, 0.8);
    ctx.fillRect(13, 23, 10, 3);
  }

  if (skin.id === 'astro_cat') {
    ctx.fillStyle = skin.primaryColor;
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(11, 7);
    ctx.lineTo(9, 1);
    ctx.lineTo(16, 5);
    ctx.moveTo(25, 7);
    ctx.lineTo(27, 1);
    ctx.lineTo(20, 5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = skin.secondaryColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(23, 31);
    ctx.bezierCurveTo(31, 34, 31, 41 + wave, 27, 44);
    ctx.stroke();
  }

  if (skin.id === 'skeleton') {
    ctx.strokeStyle = skin.secondaryColor;
    ctx.lineWidth = 1.4;
    for (let rib = 0; rib < 4; rib++) {
      ctx.beginPath();
      ctx.moveTo(13, 22 + rib * 2.5);
      ctx.lineTo(23, 22 + rib * 2.5);
      ctx.stroke();
    }
    ctx.fillStyle = skin.primaryColor;
    ctx.shadowColor = skin.primaryColor;
    ctx.shadowBlur = 6;
    ctx.fillRect(12, 9, 4, 3);
    ctx.fillRect(20, 9, 4, 3);
  }

  if (skin.id === 'phoenix') {
    const wingLift = pose === 'jump' || pose === 'fall' ? -6 : wave;
    ctx.fillStyle = rgba(skin.accentColor, 0.78);
    ctx.shadowColor = skin.accentColor;
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(12, 21);
    ctx.lineTo(1, 15 + wingLift);
    ctx.lineTo(5, 28);
    ctx.lineTo(12, 27);
    ctx.moveTo(24, 21);
    ctx.lineTo(35, 15 + wingLift);
    ctx.lineTo(31, 28);
    ctx.lineTo(24, 27);
    ctx.fill();
    ctx.fillStyle = skin.primaryColor;
    ctx.beginPath();
    ctx.moveTo(13, 4);
    ctx.lineTo(18, 0);
    ctx.lineTo(23, 4);
    ctx.fill();
  }

  ctx.restore();
}

function drawSkinFrame(skin: SkinDefinition, pose: SkinPose, frame: number): HTMLCanvasElement {
  return makeCanvas(36, 50, (ctx) => {
    const posePoints = skinPosePoints(pose, frame);
    const bob = pose === 'idle' ? Math.sin(frame * Math.PI * 0.5) * 0.8 : 0;
    ctx.save();
    ctx.translate(0, bob);

    drawSkinAccessories(ctx, skin, pose, frame);

    strokeLimb(ctx, posePoints.leftLeg, skin.primaryColor, 4.5);
    strokeLimb(ctx, posePoints.rightLeg, skin.primaryColor, 4.5);
    strokeLimb(ctx, posePoints.leftArm, skin.primaryColor, 4);
    strokeLimb(ctx, posePoints.rightArm, skin.primaryColor, 4);

    ctx.save();
    ctx.translate(18, 25);
    ctx.rotate(posePoints.lean);
    ctx.translate(-18, -25);

    const torsoGradient = ctx.createLinearGradient(12, 17, 24, 33);
    torsoGradient.addColorStop(0, shade(skin.secondaryColor, 28));
    torsoGradient.addColorStop(0.48, skin.secondaryColor);
    torsoGradient.addColorStop(1, shade(skin.secondaryColor, -32));
    fillRounded(ctx, 11, 17, 14, 16, 5, torsoGradient);
    ctx.strokeStyle = 'rgba(2,6,23,0.9)';
    ctx.lineWidth = 1.5;
    roundedRect(ctx, 11, 17, 14, 16, 5);
    ctx.stroke();

    ctx.fillStyle = skin.primaryColor;
    ctx.shadowColor = skin.primaryColor;
    ctx.shadowBlur = 5;
    ctx.fillRect(13, 20, 10, 2);
    ctx.fillRect(17, 18, 2, 14);
    ctx.shadowBlur = 0;

    const headGradient = ctx.createRadialGradient(15, 7, 2, 18, 11, 10);
    headGradient.addColorStop(0, shade(skin.secondaryColor, 55));
    headGradient.addColorStop(0.75, skin.secondaryColor);
    headGradient.addColorStop(1, shade(skin.secondaryColor, -35));
    ctx.fillStyle = headGradient;
    ctx.beginPath();
    ctx.ellipse(18, 11, 8.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(2,6,23,0.9)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.shadowColor = skin.accentColor;
    ctx.shadowBlur = 7;
    if (skin.id === 'skeleton') {
      ctx.fillStyle = '#071207';
      ctx.beginPath();
      ctx.ellipse(15, 10, 2.3, 2.8, 0, 0, Math.PI * 2);
      ctx.ellipse(21, 10, 2.3, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = skin.primaryColor;
      ctx.fillRect(14, 10, 3, 1.5);
      ctx.fillRect(20, 10, 3, 1.5);
    } else if (skin.id === 'astro_cat') {
      fillRounded(ctx, 11, 8, 14, 6, 3, rgba('#0f172a', 0.78));
      ctx.fillStyle = skin.accentColor;
      ctx.fillRect(14, 10, 3, 2);
      ctx.fillRect(20, 10, 3, 2);
    } else {
      fillRounded(ctx, 11, 8, 14, 5, 2.5, skin.accentColor);
      ctx.fillStyle = rgba('#ffffff', 0.76);
      ctx.fillRect(13, 9, 5, 1.4);
    }
    ctx.shadowBlur = 0;
    ctx.restore();

    ctx.fillStyle = skin.accentColor;
    ctx.shadowColor = skin.accentColor;
    ctx.shadowBlur = 4;
    for (const foot of [posePoints.leftLeg[2], posePoints.rightLeg[2]]) {
      ctx.beginPath();
      ctx.ellipse(foot[0], foot[1], 3.4, 2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });
}

function drawPlatformExtrusion(ctx: CanvasRenderingContext2D, width: number, accent: string): void {
  const tiles = Math.max(1, Math.round(width / 32));
  for (let tile = 0; tile < tiles; tile++) {
    const x = tile * 32;
    const side = ctx.createLinearGradient(x + 25, 0, x + 32, 0);
    side.addColorStop(0, 'rgba(0,0,0,0)');
    side.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = side;
    ctx.fillRect(x + 25, 9, 7, 19);
    ctx.fillStyle = 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.moveTo(x + 3, 8);
    ctx.lineTo(x + 8, 3);
    ctx.lineTo(x + 29, 3);
    ctx.lineTo(x + 25, 8);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(x + 7, 3, 18, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(x + 30, 8, 1.5, 20);
  }
  const underside = ctx.createLinearGradient(0, 26, 0, 32);
  underside.addColorStop(0, 'rgba(0,0,0,0.12)');
  underside.addColorStop(1, 'rgba(0,0,0,0.52)');
  ctx.fillStyle = underside;
  ctx.fillRect(1, 26, width - 2, 5);
  ctx.save();
  ctx.shadowColor = accent;
  ctx.shadowBlur = 6;
  ctx.fillStyle = accent;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(4, 29, width - 8, 1.5);
  ctx.restore();
}

function drawBiomePlatform(biome: BiomeDefinition, tiles: number): HTMLCanvasElement {
  const width = tiles * 32;
  return makeCanvas(width, 32, (ctx) => {
    const bodyGradient = ctx.createLinearGradient(0, 0, 0, 32);
    bodyGradient.addColorStop(0, shade(biome.platformBodyColor, 35));
    bodyGradient.addColorStop(0.35, biome.platformBodyColor);
    bodyGradient.addColorStop(1, shade(biome.platformBodyColor, -36));
    fillRounded(ctx, 0, 2, width, 28, 6, bodyGradient);

    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    fillRounded(ctx, 3, 25, width - 6, 5, 3, 'rgba(0,0,0,0.28)');

    ctx.fillStyle = biome.platformTopColor;
    ctx.shadowColor = biome.platformTopColor;
    ctx.shadowBlur = 7;
    fillRounded(ctx, 2, 2, width - 4, 7, 4, biome.platformTopColor);
    ctx.shadowBlur = 0;
    ctx.fillStyle = rgba('#ffffff', 0.42);
    ctx.fillRect(6, 3, width - 12, 1.5);

    ctx.strokeStyle = biome.platformEdgeColor;
    ctx.lineWidth = 2;
    roundedRect(ctx, 1, 2, width - 2, 28, 6);
    ctx.stroke();

    for (let tile = 0; tile < tiles; tile++) {
      const x = tile * 32;
      ctx.strokeStyle = rgba('#000000', 0.22);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 2, 14);
      ctx.lineTo(x + 30, 12 + ((tile * 7) % 5));
      ctx.moveTo(x + 8, 19);
      ctx.lineTo(x + 24, 25);
      if (tile > 0) {
        ctx.moveTo(x, 8);
        ctx.lineTo(x, 28);
      }
      ctx.stroke();

      ctx.fillStyle = rgba(biome.platformTopColor, biome.id === 'magma' ? 0.28 : 0.18);
      if (biome.id === 'crystal') {
        ctx.beginPath();
        ctx.moveTo(x + 10, 21);
        ctx.lineTo(x + 16, 11);
        ctx.lineTo(x + 22, 21);
        ctx.closePath();
        ctx.fill();
      } else if (biome.id === 'sky') {
        ctx.beginPath();
        ctx.arc(x + 16, 19, 4, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(biome.platformTopColor, 0.35);
        ctx.stroke();
      } else {
        ctx.fillRect(x + 10, 17, 12, 2);
        ctx.fillRect(x + 14, 21, 5, 2);
      }
    }
    drawPlatformExtrusion(ctx, width, biome.platformTopColor);
  });
}

function drawSpecialPlatform(
  kind: 'crumble' | 'moving' | 'bouncy',
  tiles: number
): HTMLCanvasElement {
  const width = tiles * 32;
  return makeCanvas(width, 32, (ctx) => {
    if (kind === 'crumble') {
      fillRounded(ctx, 0, 3, width, 27, 4, '#4a1714');
      fillRounded(ctx, 2, 2, width - 4, 8, 4, '#ff9a3d');
      ctx.strokeStyle = '#ff3d00';
      ctx.lineWidth = 2;
      roundedRect(ctx, 1, 3, width - 2, 27, 4);
      ctx.stroke();
      ctx.shadowColor = '#ffea00';
      ctx.shadowBlur = 6;
      ctx.strokeStyle = '#ffd166';
      for (let x = 10; x < width; x += 27) {
        ctx.beginPath();
        ctx.moveTo(x, 7);
        ctx.lineTo(x - 5, 15);
        ctx.lineTo(x + 3, 20);
        ctx.lineTo(x - 4, 29);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    } else if (kind === 'moving') {
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, '#172554');
      gradient.addColorStop(0.5, '#1e3a8a');
      gradient.addColorStop(1, '#172554');
      fillRounded(ctx, 0, 4, width, 25, 6, gradient);
      fillRounded(ctx, 2, 2, width - 4, 7, 4, '#67e8f9');
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      roundedRect(ctx, 1, 4, width - 2, 25, 6);
      ctx.stroke();
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 7;
      ctx.fillStyle = '#a5f3fc';
      for (let x = 14; x < width; x += 32) {
        ctx.fillRect(x - 5, 15, 10, 3);
        ctx.beginPath();
        ctx.moveTo(x + 6, 13);
        ctx.lineTo(x + 13, 16.5);
        ctx.lineTo(x + 6, 20);
        ctx.fill();
      }
      ctx.fillStyle = '#f0abfc';
      ctx.fillRect(3, 13, 3, 9);
      ctx.fillRect(width - 6, 13, 3, 9);
      ctx.shadowBlur = 0;
    } else {
      fillRounded(ctx, 0, 7, width, 22, 8, '#14532d');
      fillRounded(ctx, 2, 4, width - 4, 10, 6, '#84cc16');
      ctx.strokeStyle = '#bef264';
      ctx.lineWidth = 2;
      roundedRect(ctx, 1, 6, width - 2, 23, 8);
      ctx.stroke();
      ctx.shadowColor = '#d9f99d';
      ctx.shadowBlur = 7;
      ctx.strokeStyle = '#ecfccb';
      ctx.lineWidth = 2.5;
      for (let x = 14; x < width; x += 30) {
        ctx.beginPath();
        ctx.moveTo(x - 6, 19);
        ctx.lineTo(x, 12);
        ctx.lineTo(x + 6, 19);
        ctx.moveTo(x - 6, 25);
        ctx.lineTo(x, 18);
        ctx.lineTo(x + 6, 25);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
    }
    drawPlatformExtrusion(
      ctx,
      width,
      kind === 'bouncy' ? '#bef264' : kind === 'moving' ? '#22d3ee' : '#ff8a2a'
    );
  });
}

function heartPath(ctx: CanvasRenderingContext2D, scale = 1, offsetX = 0, offsetY = 0): void {
  ctx.beginPath();
  ctx.moveTo(offsetX + 13 * scale, offsetY + 22 * scale);
  ctx.bezierCurveTo(
    offsetX + 2 * scale,
    offsetY + 14 * scale,
    offsetX + 2 * scale,
    offsetY + 6 * scale,
    offsetX + 8 * scale,
    offsetY + 5 * scale
  );
  ctx.bezierCurveTo(
    offsetX + 11 * scale,
    offsetY + 5 * scale,
    offsetX + 13 * scale,
    offsetY + 8 * scale,
    offsetX + 13 * scale,
    offsetY + 8 * scale
  );
  ctx.bezierCurveTo(
    offsetX + 14 * scale,
    offsetY + 8 * scale,
    offsetX + 16 * scale,
    offsetY + 5 * scale,
    offsetX + 19 * scale,
    offsetY + 5 * scale
  );
  ctx.bezierCurveTo(
    offsetX + 25 * scale,
    offsetY + 6 * scale,
    offsetX + 24 * scale,
    offsetY + 14 * scale,
    offsetX + 13 * scale,
    offsetY + 22 * scale
  );
  ctx.closePath();
}

function drawHeartCanvas(
  key: 'heart' | 'heart_half' | 'heart_empty' | 'heart_pickup'
): HTMLCanvasElement {
  const size = key === 'heart_pickup' ? 28 : 26;
  return makeCanvas(size, size, (ctx) => {
    const scale = size / 26;
    ctx.save();
    ctx.scale(scale, scale);
    if (key === 'heart_empty') {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 2;
      heartPath(ctx);
      ctx.stroke();
      ctx.fillStyle = 'rgba(15,23,42,0.55)';
      ctx.fill();
    } else {
      const gradient = ctx.createLinearGradient(4, 4, 20, 23);
      gradient.addColorStop(0, '#fecdd3');
      gradient.addColorStop(0.35, '#f43f5e');
      gradient.addColorStop(1, '#881337');
      heartPath(ctx);
      ctx.fillStyle = gradient;
      ctx.shadowColor = '#fb7185';
      ctx.shadowBlur = key === 'heart_pickup' ? 8 : 3;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffe4e6';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (key === 'heart_half') {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = 'rgba(15,23,42,0.72)';
        ctx.fillRect(13, 0, 14, 26);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath();
      ctx.ellipse(9, 8, 3, 2, -0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });
}

function drawCoinFrame(frame: number): HTMLCanvasElement {
  return makeCanvas(26, 26, (ctx) => {
    const squeeze = [1, 0.58, 0.92, 0.58][frame];
    ctx.translate(13, 13);
    ctx.scale(squeeze, 1);
    const gradient = ctx.createRadialGradient(-4, -5, 2, 0, 0, 12);
    gradient.addColorStop(0, '#fff7ad');
    gradient.addColorStop(0.35, '#ffd166');
    gradient.addColorStop(0.78, '#f59e0b');
    gradient.addColorStop(1, '#92400e');
    ctx.fillStyle = gradient;
    ctx.shadowColor = '#fde047';
    ctx.shadowBlur = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#78350f';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.strokeStyle = '#fff3c4';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-4, -5);
    ctx.lineTo(4, -5);
    ctx.lineTo(6, 3);
    ctx.lineTo(0, 7);
    ctx.lineTo(-6, 3);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.beginPath();
    ctx.ellipse(-4, -6, 2.5, 1.4, -0.6, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawPortalCanvas(out = false, legacy = false): HTMLCanvasElement {
  const width = legacy ? 48 : 56;
  const height = legacy ? 96 : 88;
  return makeCanvas(width, height, (ctx) => {
    const cx = width / 2;
    const cy = height / 2;
    const inner = out ? '#ff2a6d' : '#38bdf8';
    const outer = out ? '#c77dff' : '#00f5d4';
    ctx.shadowColor = inner;
    ctx.shadowBlur = 12;
    for (let ring = 0; ring < 4; ring++) {
      ctx.strokeStyle = rgba(ring % 2 === 0 ? inner : outer, 0.75 - ring * 0.13);
      ctx.lineWidth = 3 - ring * 0.35;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy,
        width * (0.39 - ring * 0.055),
        height * (0.43 - ring * 0.055),
        ring * 0.35,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
    const gradient = ctx.createRadialGradient(cx, cy, 2, cx, cy, height * 0.42);
    gradient.addColorStop(0, 'rgba(255,255,255,0.88)');
    gradient.addColorStop(0.25, rgba(inner, 0.58));
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.ellipse(cx, cy, width * 0.31, height * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = rgba(outer, 0.85);
    for (let index = 0; index < 8; index++) {
      const angle = (index / 8) * Math.PI * 2;
      const x = cx + Math.cos(angle) * width * 0.41;
      const y = cy + Math.sin(angle) * height * 0.43;
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  });
}

function drawPowerup(kind: 'shield' | 'magnet' | 'freeze'): HTMLCanvasElement {
  return makeCanvas(34, 34, (ctx) => {
    const colors = {
      shield: ['#38bdf8', '#e0f2fe'],
      magnet: ['#fb7185', '#fecdd3'],
      freeze: ['#a5f3fc', '#ffffff'],
    }[kind];
    const gradient = ctx.createRadialGradient(17, 17, 2, 17, 17, 17);
    gradient.addColorStop(0, colors[1]);
    gradient.addColorStop(0.38, rgba(colors[0], 0.85));
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 34, 34);
    ctx.strokeStyle = colors[1];
    ctx.lineWidth = 2;
    ctx.shadowColor = colors[0];
    ctx.shadowBlur = 6;
    if (kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(17, 7);
      ctx.lineTo(25, 10);
      ctx.lineTo(23, 21);
      ctx.lineTo(17, 27);
      ctx.lineTo(11, 21);
      ctx.lineTo(9, 10);
      ctx.closePath();
      ctx.stroke();
    } else if (kind === 'magnet') {
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(17, 15, 8, Math.PI, 0);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(9, 15);
      ctx.lineTo(9, 24);
      ctx.moveTo(25, 15);
      ctx.lineTo(25, 24);
      ctx.stroke();
    } else {
      ctx.lineWidth = 2;
      for (let arm = 0; arm < 6; arm++) {
        const angle = (arm / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(17, 17);
        ctx.lineTo(17 + Math.cos(angle) * 10, 17 + Math.sin(angle) * 10);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(17, 17, 4, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
  });
}

function drawBackgroundLayer(kind: 'far' | 'mid'): HTMLCanvasElement {
  return makeCanvas(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    if (kind === 'far') {
      ctx.fillStyle = '#ffffff';
      for (let x = -20; x < 276; x += 86) {
        ctx.globalAlpha = 0.34;
        ctx.beginPath();
        ctx.moveTo(x, 256);
        ctx.lineTo(x + 22, 60);
        ctx.lineTo(x + 45, 256);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.22;
        ctx.fillRect(x + 16, 110, 12, 146);
      }
      ctx.globalAlpha = 0.38;
      for (let x = 0; x < 256; x += 64) {
        ctx.beginPath();
        ctx.arc(x + 32, 120, 30, Math.PI, 0);
        ctx.lineTo(x + 62, 256);
        ctx.lineTo(x + 2, 256);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#ffffff';
      for (let x = 12; x < 256; x += 58) {
        const height = 58 + (x % 3) * 18;
        ctx.globalAlpha = 0.32;
        ctx.beginPath();
        ctx.moveTo(x, 256);
        ctx.lineTo(x + 12, 256 - height);
        ctx.lineTo(x + 24, 256);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.17;
        ctx.fillRect(x + 8, 256 - height * 0.55, 8, height * 0.55);
      }
      ctx.globalAlpha = 0.5;
      for (let index = 0; index < 32; index++) {
        const x = (index * 47) % 256;
        const y = (index * 83) % 150;
        ctx.fillRect(x, y, index % 5 === 0 ? 2 : 1, index % 5 === 0 ? 2 : 1);
      }
    }
    ctx.globalAlpha = 1;
  });
}

function drawWallTexture(): HTMLCanvasElement {
  return makeCanvas(32, 128, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, 32, 0);
    gradient.addColorStop(0, '#0b0f1e');
    gradient.addColorStop(0.5, '#263149');
    gradient.addColorStop(1, '#090d18');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 128);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let y = 0; y < 128; y += 16) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(32, y + 3);
      ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect((y / 16) % 2 === 0 ? 4 : 18, y + 2, 10, 5);
    }
    ctx.fillStyle = 'rgba(255,122,41,0.4)';
    ctx.fillRect(1, 0, 2, 128);
    ctx.fillRect(29, 0, 2, 128);
  });
}

function generateSkinTextures(scene: Phaser.Scene): void {
  for (const skin of SKINS) {
    for (let frame = 0; frame < 4; frame++) {
      addCanvas(scene, `skin_${skin.id}_idle_${frame}`, drawSkinFrame(skin, 'idle', frame));
      addCanvas(scene, `skin_${skin.id}_run_${frame}`, drawSkinFrame(skin, 'run', frame));
    }
    for (let frame = 0; frame < 2; frame++) {
      addCanvas(scene, `skin_${skin.id}_climb_${frame}`, drawSkinFrame(skin, 'climb', frame));
      addCanvas(scene, `skin_${skin.id}_attack_${frame}`, drawSkinFrame(skin, 'attack', frame));
    }
    addCanvas(scene, `skin_${skin.id}_jump`, drawSkinFrame(skin, 'jump', 0));
    addCanvas(scene, `skin_${skin.id}_fall`, drawSkinFrame(skin, 'fall', 0));
    addCanvas(scene, `skin_${skin.id}_flip`, drawSkinFrame(skin, 'flip', 0));
    addCanvas(scene, `skin_${skin.id}_wall`, drawSkinFrame(skin, 'wall', 0));
  }
}

function generatePlatformTextures(scene: Phaser.Scene): void {
  for (const biome of BIOMES) {
    for (let width = 1; width <= 6; width++) {
      addCanvas(scene, `plat_${biome.id}_w${width}`, drawBiomePlatform(biome, width));
    }
  }

  for (let width = 2; width <= 4; width++) {
    addCanvas(scene, `plat_crumble_w${width}`, drawSpecialPlatform('crumble', width));
    addCanvas(scene, `plat_moving_w${width}`, drawSpecialPlatform('moving', width));
    addCanvas(scene, `plat_bouncy_w${width}`, drawSpecialPlatform('bouncy', width));
  }

  addCanvas(
    scene,
    'plat_ground',
    makeCanvas(GAME_WIDTH, 32, (ctx, width) => {
      ctx.drawImage(drawBiomePlatform(BIOMES[0], 6), 0, 0);
      for (let x = 192; x < width; x += 192) {
        ctx.drawImage(drawBiomePlatform(BIOMES[0], 6), x, 0);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.fillRect(0, 26, width, 6);
      ctx.fillStyle = '#ff7043';
      ctx.fillRect(0, 2, width, 3);
    })
  );

  addCanvas(
    scene,
    'ladder',
    makeCanvas(32, 32, (ctx) => {
      ctx.fillStyle = '#3b2412';
      ctx.fillRect(4, 0, 5, 32);
      ctx.fillRect(23, 0, 5, 32);
      ctx.fillStyle = '#a16207';
      ctx.fillRect(5, 0, 2, 32);
      ctx.fillRect(24, 0, 2, 32);
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 4;
      for (let y = 4; y < 32; y += 10) {
        fillRounded(ctx, 5, y, 22, 4, 2, '#d97706');
        ctx.fillStyle = '#fde68a';
        ctx.fillRect(8, y + 1, 16, 1);
      }
      ctx.shadowBlur = 0;
    })
  );
}

function generatePickupTextures(scene: Phaser.Scene): void {
  addCanvas(scene, 'portal_in', drawPortalCanvas(false));
  addCanvas(scene, 'portal_out', drawPortalCanvas(true));

  for (let frame = 0; frame < 4; frame++) {
    addCanvas(scene, `coin_${frame}`, drawCoinFrame(frame));
  }

  addCanvas(scene, 'heart', drawHeartCanvas('heart'));
  addCanvas(scene, 'heart_half', drawHeartCanvas('heart_half'));
  addCanvas(scene, 'heart_empty', drawHeartCanvas('heart_empty'));
  addCanvas(scene, 'heart_pickup', drawHeartCanvas('heart_pickup'));
  addCanvas(scene, 'powerup_shield', drawPowerup('shield'));
  addCanvas(scene, 'powerup_magnet', drawPowerup('magnet'));
  addCanvas(scene, 'powerup_freeze', drawPowerup('freeze'));

  addCanvas(
    scene,
    'fireball',
    makeCanvas(30, 30, (ctx) => {
      const gradient = ctx.createRadialGradient(15, 15, 1, 15, 15, 15);
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.28, '#fde047');
      gradient.addColorStop(0.58, '#fb923c');
      gradient.addColorStop(1, 'rgba(220,38,38,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 30, 30);
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath();
      ctx.arc(12, 11, 4, 0, Math.PI * 2);
      ctx.fill();
    })
  );

  addCanvas(
    scene,
    'particle_glow',
    makeCanvas(32, 32, (ctx) => {
      const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(0.35, 'rgba(255,255,255,0.34)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 32, 32);
    })
  );
  addCanvas(
    scene,
    'particle_spark',
    makeCanvas(12, 12, (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 4;
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(8, 4);
      ctx.lineTo(12, 6);
      ctx.lineTo(8, 8);
      ctx.lineTo(6, 12);
      ctx.lineTo(4, 8);
      ctx.lineTo(0, 6);
      ctx.lineTo(4, 4);
      ctx.closePath();
      ctx.fill();
    })
  );
  addCanvas(
    scene,
    'particle_smoke',
    makeCanvas(24, 24, (ctx) => {
      const gradient = ctx.createRadialGradient(12, 12, 2, 12, 12, 12);
      gradient.addColorStop(0, 'rgba(226,232,240,0.45)');
      gradient.addColorStop(1, 'rgba(100,116,139,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 24, 24);
    })
  );
  addCanvas(
    scene,
    'particle_debris',
    makeCanvas(10, 10, (ctx) => {
      ctx.fillStyle = '#7c2d12';
      ctx.strokeStyle = '#fdba74';
      ctx.beginPath();
      ctx.moveTo(1, 3);
      ctx.lineTo(5, 0);
      ctx.lineTo(9, 4);
      ctx.lineTo(7, 9);
      ctx.lineTo(2, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    })
  );
}

function generateEnvironmentTextures(scene: Phaser.Scene): void {
  addCanvas(scene, 'bg_far', drawBackgroundLayer('far'));
  addCanvas(scene, 'bg_mid', drawBackgroundLayer('mid'));
  addCanvas(scene, 'wall_side', drawWallTexture());
  addCanvas(
    scene,
    'finish_gate',
    makeCanvas(GAME_WIDTH, 64, (ctx, width) => {
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, 'rgba(251,191,36,0)');
      gradient.addColorStop(0.18, '#f59e0b');
      gradient.addColorStop(0.5, '#fff7ad');
      gradient.addColorStop(0.82, '#f59e0b');
      gradient.addColorStop(1, 'rgba(251,191,36,0)');
      ctx.shadowColor = '#fbbf24';
      ctx.shadowBlur = 15;
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(60, 58);
      ctx.quadraticCurveTo(width / 2, -26, width - 60, 58);
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#fff7ad';
      ctx.beginPath();
      ctx.moveTo(0, 51);
      ctx.lineTo(width, 51);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,247,173,0.35)';
      for (let x = 20; x < width; x += 44) {
        ctx.beginPath();
        ctx.moveTo(x, 51);
        ctx.lineTo(x + 12, 38);
        ctx.lineTo(x + 24, 51);
        ctx.fill();
      }
      ctx.shadowBlur = 0;
    })
  );
}

function generateLegacyTextures(scene: Phaser.Scene): void {
  const cyber = SKINS[0];
  addCanvas(scene, 'player_idle_1', drawSkinFrame(cyber, 'idle', 0));
  addCanvas(scene, 'player_idle_2', drawSkinFrame(cyber, 'idle', 1));
  addCanvas(scene, 'player_run_1', drawSkinFrame(cyber, 'run', 0));
  addCanvas(scene, 'player_run_2', drawSkinFrame(cyber, 'run', 1));
  addCanvas(scene, 'player_climb_1', drawSkinFrame(cyber, 'climb', 0));
  addCanvas(scene, 'player_climb_2', drawSkinFrame(cyber, 'climb', 1));
  addCanvas(scene, 'player_jump', drawSkinFrame(cyber, 'jump', 0));
  addCanvas(scene, 'platform', drawBiomePlatform(BIOMES[0], 1));
  addCanvas(scene, 'portal', drawPortalCanvas(false, true));
  addCanvas(
    scene,
    'coin',
    makeCanvas(20, 20, (ctx) => {
      ctx.drawImage(drawCoinFrame(0), 0, 0, 26, 26, -3, -3, 26, 26);
    })
  );
  addCanvas(
    scene,
    'lava',
    makeCanvas(64, 64, (ctx) => {
      const gradient = ctx.createLinearGradient(0, 0, 0, 64);
      gradient.addColorStop(0, '#ffcc00');
      gradient.addColorStop(0.24, '#ff6600');
      gradient.addColorStop(1, '#991b1b');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(255,238,130,0.55)';
      for (let x = 0; x < 64; x += 16) {
        ctx.beginPath();
        ctx.arc(x + 8, 12 + (x % 32) / 4, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    })
  );
  addCanvas(
    scene,
    'background',
    makeCanvas(64, 64, (ctx) => {
      ctx.fillStyle = '#21131c';
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = 'rgba(255,112,67,0.13)';
      for (let y = 0; y < 64; y += 16) {
        const offset = (y / 16) % 2 === 0 ? 0 : 32;
        for (let x = -32 + offset; x < 96; x += 64) {
          ctx.strokeRect(x, y, 64, 16);
        }
      }
    })
  );
  addCanvas(
    scene,
    'button',
    makeCanvas(200, 50, (ctx) => {
      fillRounded(ctx, 0, 0, 200, 50, 12, '#243146');
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      roundedRect(ctx, 1, 1, 198, 48, 12);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(8, 4, 184, 8);
    })
  );
  addCanvas(
    scene,
    'button_hover',
    makeCanvas(200, 50, (ctx) => {
      fillRounded(ctx, 0, 0, 200, 50, 12, '#31537a');
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 8;
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2.5;
      roundedRect(ctx, 1, 1, 198, 48, 12);
      ctx.stroke();
      ctx.shadowBlur = 0;
    })
  );
  addCanvas(
    scene,
    'finish_line',
    makeCanvas(800, 32, (ctx) => {
      ctx.fillStyle = 'rgba(251,191,36,0.72)';
      ctx.fillRect(0, 0, 800, 32);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (let x = 0; x < 800; x += 40) {
        ctx.fillRect(x, 0, 20, 16);
        ctx.fillRect(x + 20, 16, 20, 16);
      }
    })
  );
}

function drawZombieFrame(frame: number): HTMLCanvasElement {
  return makeCanvas(36, 48, (ctx) => {
    const attack = frame >= 10;
    const step = frame % 2 === 0 ? 1 : -1;
    ctx.imageSmoothingEnabled = false;
    const outline = '#101827',
      skin = '#3fae52',
      skinDark = '#23773a',
      shirt = '#1f9ea8',
      pants = '#273c8f';
    ctx.fillStyle = outline;
    ctx.fillRect(7, 2, 22, 20);
    ctx.fillStyle = skin;
    ctx.fillRect(8, 3, 20, 18);
    ctx.fillStyle = skinDark;
    ctx.fillRect(8, 16, 20, 5);
    ctx.fillStyle = attack ? '#ff2d20' : '#07111f';
    ctx.fillRect(13, 9, 4, 4);
    ctx.fillRect(22, 9, 4, 4);
    ctx.fillStyle = '#14532d';
    ctx.fillRect(17, 15, 6, 2);
    ctx.fillStyle = outline;
    ctx.fillRect(9, 22, 18, 14);
    ctx.fillStyle = shirt;
    ctx.fillRect(10, 23, 16, 12);
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(11, 24, 14, 2);
    ctx.fillStyle = outline;
    ctx.fillRect(2, 24, 8, 5);
    ctx.fillRect(26, 24, 8, 5);
    ctx.fillStyle = skin;
    if (attack) {
      ctx.fillRect(1, frame === 10 ? 18 : 28, 8, 3);
      ctx.fillRect(27, frame === 10 ? 18 : 28, 8, 3);
    } else {
      ctx.fillRect(1, 25, 8, 3);
      ctx.fillRect(27, 25, 8, 3);
    }
    ctx.fillStyle = pants;
    ctx.fillRect(11, 36, 6, 9);
    ctx.fillRect(20, 36, 6, 9);
    ctx.fillStyle = outline;
    ctx.fillRect(10 + step, 44, 8, 3);
    ctx.fillRect(19 - step, 44, 8, 3);
  });
}

function drawArmorIcon(colorHex: string, trimColor: string): HTMLCanvasElement {
  return makeCanvas(40, 40, (ctx) => {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = 'rgba(2,6,23,0.55)';
    ctx.fillRect(4, 3, 32, 34);
    ctx.fillStyle = trimColor;
    ctx.fillRect(11, 4, 18, 9);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(13, 7, 14, 4);
    ctx.fillStyle = colorHex;
    ctx.fillRect(12, 5, 16, 7);
    ctx.fillRect(9, 16, 22, 17);
    ctx.fillRect(5, 17, 5, 12);
    ctx.fillRect(30, 17, 5, 12);
    ctx.fillStyle = trimColor;
    ctx.fillRect(10, 17, 20, 3);
    ctx.fillRect(18, 20, 4, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fillRect(11, 18, 3, 12);
  });
}

function drawArmorHelmet(colorHex: string, trimColor: string): HTMLCanvasElement {
  return makeCanvas(26, 14, (ctx) => {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2, 2, 22, 11);
    ctx.fillStyle = colorHex;
    ctx.fillRect(3, 1, 20, 8);
    ctx.fillRect(5, 8, 16, 4);
    ctx.fillStyle = trimColor;
    ctx.fillRect(4, 2, 18, 2);
    ctx.fillRect(12, 5, 2, 7);
  });
}

function drawAxe(colorHex: string, obsidian = false): HTMLCanvasElement {
  return makeCanvas(40, 40, (ctx) => {
    ctx.imageSmoothingEnabled = false;
    ctx.lineJoin = 'miter';
    // Diagonal sturdy handle from lower-left pommel to upper-right head.
    ctx.strokeStyle = '#160b08';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(7, 34);
    ctx.lineTo(30, 11);
    ctx.stroke();
    ctx.strokeStyle = obsidian ? '#24112f' : '#7a3f13';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(8, 33);
    ctx.lineTo(29, 12);
    ctx.stroke();
    ctx.strokeStyle = obsidian ? '#6d28d9' : '#b06a24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(10, 32);
    ctx.lineTo(27, 15);
    ctx.stroke();
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(4, 32, 7, 5);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(5, 32, 4, 1);

    // Heavy double-bit / bearded blade head, mounted across the top shaft.
    ctx.save();
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = obsidian || colorHex === '#38bdf8' ? 8 : 4;
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.moveTo(21, 5);
    ctx.lineTo(31, 7);
    ctx.lineTo(36, 13);
    ctx.lineTo(33, 20);
    ctx.lineTo(28, 18);
    ctx.lineTo(25, 23);
    ctx.lineTo(18, 20);
    ctx.lineTo(14, 14);
    ctx.lineTo(17, 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = colorHex;
    ctx.beginPath();
    // Upper-left curved cutting horn.
    ctx.moveTo(25, 7);
    ctx.quadraticCurveTo(15, 2, 8, 8);
    ctx.quadraticCurveTo(13, 9, 16, 14);
    // Central bearded body and lower-right bit.
    ctx.lineTo(25, 19);
    ctx.quadraticCurveTo(30, 25, 37, 24);
    ctx.quadraticCurveTo(34, 17, 30, 12);
    ctx.lineTo(31, 7);
    ctx.closePath();
    ctx.fill();
    // Deep double notch and dark inner shading.
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(20,10,8,0.42)';
    ctx.beginPath();
    ctx.moveTo(24, 8);
    ctx.lineTo(28, 13);
    ctx.lineTo(25, 20);
    ctx.lineTo(22, 14);
    ctx.closePath();
    ctx.fill();
    // Bright sharpened cutting rims.
    ctx.strokeStyle = 'rgba(255,255,255,0.78)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(9, 8);
    ctx.quadraticCurveTo(14, 9, 17, 14);
    ctx.moveTo(30, 13);
    ctx.quadraticCurveTo(34, 18, 36, 23);
    ctx.stroke();
    if (obsidian || colorHex === '#38bdf8') {
      ctx.strokeStyle = colorHex;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(10, 7);
      ctx.quadraticCurveTo(20, 1, 31, 7);
      ctx.moveTo(25, 20);
      ctx.quadraticCurveTo(31, 26, 37, 24);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  });
}

function drawRockChunk(seed: number): HTMLCanvasElement {
  return makeCanvas(14, 14, (ctx) => {
    ctx.fillStyle = '#251311';
    ctx.beginPath();
    ctx.moveTo(2, 4 + seed);
    ctx.lineTo(6, 1);
    ctx.lineTo(12, 4);
    ctx.lineTo(13, 10);
    ctx.lineTo(7, 13);
    ctx.lineTo(2, 11);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6b3426';
    ctx.fillRect(4, 4, 7, 6);
    ctx.fillStyle = '#a85432';
    ctx.fillRect(4, 3, 5, 2);
    ctx.strokeStyle = '#ffb703';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(5 + seed, 4);
    ctx.lineTo(7, 8);
    ctx.lineTo(5, 11);
    ctx.stroke();
  });
}
function drawFlame(frame: number): HTMLCanvasElement {
  return makeCanvas(24, 30, (ctx) => {
    const sway = frame ? 2 : -1;
    ctx.shadowColor = '#ff6b00';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ff5e1a';
    ctx.beginPath();
    ctx.moveTo(12, 2);
    ctx.quadraticCurveTo(22 + sway, 13, 18, 24);
    ctx.quadraticCurveTo(12, 30, 6, 24);
    ctx.quadraticCurveTo(2 + sway, 13, 12, 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(12, 8);
    ctx.quadraticCurveTo(17, 15, 15, 23);
    ctx.quadraticCurveTo(12, 26, 9, 23);
    ctx.quadraticCurveTo(7, 15, 12, 8);
    ctx.fill();
    ctx.fillStyle = '#fff7ad';
    ctx.beginPath();
    ctx.moveTo(12, 14);
    ctx.quadraticCurveTo(15, 19, 13, 24);
    ctx.quadraticCurveTo(10, 23, 10, 19);
    ctx.fill();
  });
}

function drawSword(colorHex: string): HTMLCanvasElement {
  return makeCanvas(36, 36, (ctx) => {
    ctx.imageSmoothingEnabled = false;
    ctx.translate(18, 18);
    ctx.rotate(-Math.PI / 4);
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 5;
    ctx.fillStyle = '#111827';
    ctx.fillRect(-4, -15, 8, 23);
    ctx.fillStyle = colorHex;
    ctx.fillRect(-2, -15, 4, 21);
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillRect(0, -14, 1, 18);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-8, 5, 16, 4);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(-2, 8, 4, 10);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(-3, 16, 6, 3);
  });
}

function generateStageOneTextures(scene: Phaser.Scene): void {
  const wave = (frozen: boolean) =>
    makeCanvas(256, 64, (ctx) => {
      const hot = frozen
        ? ['#e0f2fe', '#67e8f9', '#0ea5e9', '#075985']
        : ['#fff7ad', '#ffb703', '#ff5e1a', '#991b1b'];
      ctx.fillStyle = hot[3];
      ctx.fillRect(0, 30, 256, 34);
      for (let layer = 0; layer < 3; layer++) {
        ctx.beginPath();
        ctx.moveTo(0, 64);
        for (let x = 0; x <= 256; x += 4) {
          const y = 28 + layer * 5 + Math.sin((x / 256) * Math.PI * 2 + layer * 1.7) * (5 - layer);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(256, 64);
        ctx.closePath();
        ctx.fillStyle = hot[layer];
        ctx.globalAlpha = layer === 0 ? 0.96 : 0.72;
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
  addCanvas(scene, 'lava_wave_normal', wave(false));
  addCanvas(scene, 'lava_wave_frozen', wave(true));
  const haze = (frozen: boolean) =>
    makeCanvas(32, 120, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 120);
      g.addColorStop(0, frozen ? 'rgba(125,211,252,0)' : 'rgba(255,82,0,0)');
      g.addColorStop(0.62, frozen ? 'rgba(125,211,252,0.18)' : 'rgba(255,82,0,0.2)');
      g.addColorStop(1, frozen ? 'rgba(224,242,254,0.45)' : 'rgba(255,190,80,0.48)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 120);
    });
  addCanvas(scene, 'lava_haze_normal', haze(false));
  addCanvas(scene, 'lava_haze_frozen', haze(true));
  addCanvas(
    scene,
    'danger_vignette',
    makeCanvas(GAME_WIDTH, GAME_HEIGHT, (ctx) => {
      const radial = ctx.createRadialGradient(
        GAME_WIDTH / 2,
        GAME_HEIGHT * 0.46,
        120,
        GAME_WIDTH / 2,
        GAME_HEIGHT * 0.52,
        GAME_WIDTH * 0.72
      );
      radial.addColorStop(0, 'rgba(255,40,0,0)');
      radial.addColorStop(0.62, 'rgba(255,40,0,0.08)');
      radial.addColorStop(1, 'rgba(255,30,0,0.58)');
      ctx.fillStyle = radial;
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
      const bottom = ctx.createLinearGradient(0, GAME_HEIGHT * 0.52, 0, GAME_HEIGHT);
      bottom.addColorStop(0, 'rgba(255,40,0,0)');
      bottom.addColorStop(1, 'rgba(255,70,0,0.62)');
      ctx.fillStyle = bottom;
      ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    })
  );
  addCanvas(
    scene,
    'fx_ring',
    makeCanvas(64, 64, (ctx) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      ctx.arc(32, 32, 24, 0, Math.PI * 2);
      ctx.stroke();
    })
  );
  addCanvas(
    scene,
    'fx_shield_ring',
    makeCanvas(68, 68, (ctx) => {
      const g = ctx.createRadialGradient(34, 34, 18, 34, 34, 33);
      g.addColorStop(0, 'rgba(103,232,249,0)');
      g.addColorStop(0.72, 'rgba(103,232,249,0.16)');
      g.addColorStop(1, 'rgba(103,232,249,0.78)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 68, 68);
      ctx.strokeStyle = '#a5f3fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(34, 34, 27, 0, Math.PI * 2);
      ctx.stroke();
    })
  );
  addCanvas(
    scene,
    'fx_magnet_ring',
    makeCanvas(76, 76, (ctx) => {
      ctx.strokeStyle = '#f0abfc';
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 7]);
      ctx.shadowColor = '#f0abfc';
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(38, 38, 30, 0, Math.PI * 2);
      ctx.stroke();
    })
  );

  for (let frame = 0; frame < 4; frame++)
    addCanvas(scene, `zombie_walk_${frame}`, drawZombieFrame(frame));
  addCanvas(scene, 'zombie_attack_0', drawZombieFrame(10));
  addCanvas(scene, 'zombie_attack_1', drawZombieFrame(11));
  for (const armor of ARMORS.filter((item) => item.id !== 'none')) {
    addCanvas(scene, `armor_icon_${armor.id}`, drawArmorIcon(armor.colorHex, armor.trimColor));
    addCanvas(scene, `armor_helmet_${armor.id}`, drawArmorHelmet(armor.colorHex, armor.trimColor));
  }
  for (const weapon of WEAPONS.filter((item) => item.id !== 'none')) {
    if (weapon.kind === 'axe')
      addCanvas(scene, weapon.id, drawAxe(weapon.colorHex, weapon.id.includes('obsidian')));
    else addCanvas(scene, `sword_${weapon.id}`, drawSword(weapon.colorHex));
  }
  addCanvas(
    scene,
    'lava_glow_crest',
    makeCanvas(128, 48, (ctx) => {
      const g = ctx.createLinearGradient(0, 0, 0, 48);
      g.addColorStop(0, 'rgba(255,105,20,0)');
      g.addColorStop(0.42, 'rgba(255,105,20,0.45)');
      g.addColorStop(0.75, 'rgba(255,220,90,0.92)');
      g.addColorStop(0.92, 'rgba(255,220,90,0.92)');
      g.addColorStop(1, 'rgba(255,105,20,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 48);
    })
  );
  addCanvas(
    scene,
    'lava_wall_edge',
    makeCanvas(64, 128, (ctx) => {
      const waveX = (y: number) => 31 + Math.sin((y / 128) * Math.PI * 4) * 6;
      // Solid molten body on the left, clipped by a vertically seamless sine-wave front.
      const body = ctx.createLinearGradient(0, 0, 46, 0);
      body.addColorStop(0, '#8f1608');
      body.addColorStop(0.48, '#e64710');
      body.addColorStop(1, '#ff821c');
      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let y = 0; y <= 128; y++) ctx.lineTo(waveX(y), y);
      ctx.lineTo(0, 128);
      ctx.closePath();
      ctx.fillStyle = body;
      ctx.fill();
      // Smooth yellow-white molten crest following the same seamless wave.
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#ffb21f';
      ctx.shadowBlur = 7;
      ctx.strokeStyle = '#ffd66b';
      ctx.lineWidth = 9;
      ctx.beginPath();
      for (let y = 0; y <= 128; y++) {
        const x = waveX(y);
        if (y === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.shadowBlur = 2;
      ctx.strokeStyle = '#fff4b8';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.restore();
      // Transparent orange heat glow feathering out to the right.
      const rim = ctx.createLinearGradient(35, 0, 64, 0);
      rim.addColorStop(0, 'rgba(255,195,70,0.32)');
      rim.addColorStop(0.48, 'rgba(255,115,20,0.18)');
      rim.addColorStop(1, 'rgba(255,90,15,0)');
      ctx.fillStyle = rim;
      ctx.fillRect(35, 0, 29, 128);
    })
  );
  for (let i = 0; i < 3; i++) addCanvas(scene, `chunk_crumble_${i}`, drawRockChunk(i));
  addCanvas(scene, 'fx_flame_0', drawFlame(0));
  addCanvas(scene, 'fx_flame_1', drawFlame(1));
  addCanvas(
    scene,
    'axe_slash',
    makeCanvas(78, 78, (ctx) => {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 15;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#fff';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(38, 43, 30, -1.4, 1.1);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,120,20,.48)';
      ctx.lineWidth = 25;
      ctx.beginPath();
      ctx.arc(38, 43, 24, -1.25, 0.9);
      ctx.stroke();
    })
  );
  addCanvas(
    scene,
    'sword_slash',
    makeCanvas(96, 72, (ctx) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(48, 48, 34, -1.25, 0.85);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(48, 48, 27, -1.12, 0.72);
      ctx.stroke();
    })
  );
}
export function generateAllTextures(scene: Phaser.Scene): void {
  generateSkinTextures(scene);
  generatePlatformTextures(scene);
  generatePickupTextures(scene);
  generateEnvironmentTextures(scene);
  generateStageOneTextures(scene);
  generateLegacyTextures(scene);
}

function createAnimation(
  scene: Phaser.Scene,
  key: string,
  textureKeys: string[],
  frameRate: number,
  repeat = -1
): void {
  if (!scene.anims.exists(key)) {
    scene.anims.create({
      key,
      frames: textureKeys.map((textureKey) => ({ key: textureKey })),
      frameRate,
      repeat,
    });
  }
}

export function createSkinAnimations(scene: Phaser.Scene): void {
  for (const skin of SKINS) {
    createAnimation(
      scene,
      `skin_${skin.id}_idle`,
      [0, 1, 2, 3].map((frame) => `skin_${skin.id}_idle_${frame}`),
      5
    );
    createAnimation(
      scene,
      `skin_${skin.id}_run`,
      [0, 1, 2, 3].map((frame) => `skin_${skin.id}_run_${frame}`),
      10
    );
    createAnimation(scene, `skin_${skin.id}_jump`, [`skin_${skin.id}_jump`], 1, 0);
    createAnimation(scene, `skin_${skin.id}_fall`, [`skin_${skin.id}_fall`], 1, 0);
    createAnimation(scene, `skin_${skin.id}_flip`, [`skin_${skin.id}_flip`], 1, 0);
    createAnimation(scene, `skin_${skin.id}_wall`, [`skin_${skin.id}_wall`], 1, 0);
    createAnimation(
      scene,
      `skin_${skin.id}_attack`,
      [0, 1].map((frame) => `skin_${skin.id}_attack_${frame}`),
      14,
      0
    );
    createAnimation(
      scene,
      `skin_${skin.id}_climb`,
      [0, 1].map((frame) => `skin_${skin.id}_climb_${frame}`),
      7
    );
  }

  createAnimation(
    scene,
    'zombie_walk',
    [0, 1, 2, 3].map((frame) => `zombie_walk_${frame}`),
    8
  );
  createAnimation(scene, 'zombie_attack', ['zombie_attack_0', 'zombie_attack_1'], 12, 0);

  createAnimation(
    scene,
    'coin_spin',
    [0, 1, 2, 3].map((frame) => `coin_${frame}`),
    10
  );
  createAnimation(scene, 'player_idle', ['player_idle_1', 'player_idle_2'], 4);
  createAnimation(scene, 'player_run', ['player_run_1', 'player_run_2'], 9);
  createAnimation(scene, 'player_climb', ['player_climb_1', 'player_climb_2'], 7);
  createAnimation(scene, 'player_jump', ['player_jump'], 1, 0);
}
