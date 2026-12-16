import Phaser from 'phaser';
import { soundEngine } from '../managers';
import {
  BG_CSS,
  FONT_BODY,
  FONT_DISPLAY,
  INFO,
  RADIUS_MD,
  SURFACE,
  SURFACE_2,
  TEXT_CSS,
} from './theme';

export const UI_TEXT_RESOLUTION =
  typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 2, 2) : 2;

export function createCrispText(
  scene: Phaser.Scene,
  x: number,
  y: number,
  value: string,
  style: Phaser.Types.GameObjects.Text.TextStyle = {}
): Phaser.GameObjects.Text {
  return scene.add.text(x, y, value, {
    fontFamily: `${FONT_BODY}, Arial, sans-serif`,
    resolution: UI_TEXT_RESOLUTION,
    stroke: BG_CSS,
    strokeThickness: 3,
    ...style,
  });
}

export function createCrispButton(
  scene: Phaser.Scene,
  opts: {
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
    fontSize?: number;
    fillColor?: number;
    hoverFillColor?: number;
    borderColor?: number;
    textColor?: string;
    radius?: number;
    fontFamily?: string;
    onClick: () => void;
  }
): Phaser.GameObjects.Container {
  const width = opts.width,
    height = opts.height,
    r = opts.radius ?? RADIUS_MD;
  const bg = scene.add.graphics();
  const draw = (fill: number) => {
    bg.clear();
    bg.fillStyle(fill, 0.86).fillRoundedRect(-width / 2, -height / 2, width, height, r);
    bg.lineStyle(2, opts.borderColor ?? INFO, 0.48).strokeRoundedRect(
      -width / 2,
      -height / 2,
      width,
      height,
      r
    );
  };
  draw(opts.fillColor ?? SURFACE);
  const text = createCrispText(scene, 0, 0, opts.label, {
    fontFamily: `${opts.fontFamily ?? FONT_DISPLAY}, ${FONT_BODY}, Arial, sans-serif`,
    fontSize: `${opts.fontSize ?? 16}px`,
    color: opts.textColor ?? TEXT_CSS,
  }).setOrigin(0.5);
  const zone = scene.add.zone(0, 0, width, height).setInteractive({ useHandCursor: true });
  zone.on('pointerover', () => {
    draw(opts.hoverFillColor ?? opts.fillColor ?? SURFACE_2);
    soundEngine.playUiHover();
  });
  zone.on('pointerout', () => draw(opts.fillColor ?? SURFACE));
  zone.on('pointerdown', () => {
    soundEngine.playUiClick();
    opts.onClick();
  });
  return scene.add.container(opts.x, opts.y, [bg, text, zone]);
}
