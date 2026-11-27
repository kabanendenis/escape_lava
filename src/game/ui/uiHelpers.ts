import Phaser from 'phaser';
import { soundEngine } from '../managers';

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
    fontFamily: 'Rubik, Arial, sans-serif',
    resolution: UI_TEXT_RESOLUTION,
    stroke: '#050814',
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
    r = opts.radius ?? 14;
  const bg = scene.add.graphics();
  const draw = (fill: number) => {
    bg.clear();
    bg.fillStyle(fill, 0.86).fillRoundedRect(-width / 2, -height / 2, width, height, r);
    bg.lineStyle(2, opts.borderColor ?? 0x7dd3fc, 0.48).strokeRoundedRect(
      -width / 2,
      -height / 2,
      width,
      height,
      r
    );
  };
  draw(opts.fillColor ?? 0x07111f);
  const text = createCrispText(scene, 0, 0, opts.label, {
    fontFamily: `${opts.fontFamily ?? 'Russo One'}, Rubik, Arial, sans-serif`,
    fontSize: `${opts.fontSize ?? 16}px`,
    color: opts.textColor ?? '#ffffff',
  }).setOrigin(0.5);
  const zone = scene.add.zone(0, 0, width, height).setInteractive({ useHandCursor: true });
  zone.on('pointerover', () => {
    draw(opts.hoverFillColor ?? opts.fillColor ?? 0x102033);
    soundEngine.playUiHover();
  });
  zone.on('pointerout', () => draw(opts.fillColor ?? 0x07111f));
  zone.on('pointerdown', () => {
    soundEngine.playUiClick();
    opts.onClick();
  });
  return scene.add.container(opts.x, opts.y, [bg, text, zone]);
}
