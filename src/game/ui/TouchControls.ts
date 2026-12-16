import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from '../config';
import { BG_CSS, FONT_BODY, INFO, INFO_INK, INFO_TEXT, SURFACE, TEXT, TEXT_CSS } from './theme';
import { UI_TEXT_RESOLUTION } from './uiHelpers';

interface TouchInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  up: boolean;
  down: boolean;
  attack: boolean;
}

interface NeonButton {
  container: Phaser.GameObjects.Container;
  ring: Phaser.GameObjects.Graphics;
  key: keyof TouchInput;
  pointerId: number | null;
}

export class TouchControls extends Phaser.GameObjects.Container {
  private touchInput: TouchInput = {
    left: false,
    right: false,
    jump: false,
    up: false,
    down: false,
    attack: false,
  };
  private buttons: NeonButton[] = [];
  private isTouchDevice: boolean;

  constructor(scene: Phaser.Scene, hasWeapon = false) {
    super(scene, 0, 0);
    this.isTouchDevice = scene.sys.game.device.input.touch || navigator.maxTouchPoints > 0;
    scene.add.existing(this);
    this.setScrollFactor(0).setDepth(920);
    this.createButton(70, GAME_HEIGHT - 74, '◀', 'left');
    this.createButton(170, GAME_HEIGHT - 74, '▶', 'right');
    this.createButton(GAME_WIDTH - 82, GAME_HEIGHT - 82, '▲', 'jump');
    if (hasWeapon) this.createButton(GAME_WIDTH - 170, GAME_HEIGHT - 82, '⚔', 'attack');
    this.setVisible(this.isTouchDevice);
  }

  private createButton(x: number, y: number, label: string, key: keyof TouchInput): void {
    const container = this.scene.add.container(x, y);
    const ring = this.scene.add.graphics();
    this.drawRing(ring, false);
    const text = this.scene.add
      .text(0, -1, label, {
        fontFamily: `${FONT_BODY}, Arial, sans-serif`,
        resolution: UI_TEXT_RESOLUTION,
        fontSize: '31px',
        color: TEXT_CSS,
        stroke: BG_CSS,
        strokeThickness: 5,
      })
      .setOrigin(0.5);
    container.add([ring, text]);
    container.setSize(72, 72);
    container.setInteractive({ useHandCursor: true });
    const button: NeonButton = { container, ring, key, pointerId: null };
    container.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      button.pointerId = pointer.id;
      this.touchInput[key] = true;
      this.touchInput.up = key === 'jump' ? true : this.touchInput.up;
      this.drawRing(ring, true);
    });
    container.on('pointerup', () => this.releaseButton(button));
    container.on('pointerout', () => this.releaseButton(button));
    container.on('pointerupoutside', () => this.releaseButton(button));
    this.buttons.push(button);
    this.add(container);
  }

  private releaseButton(button: NeonButton): void {
    if (button.pointerId === null) return;
    button.pointerId = null;
    this.touchInput[button.key] = false;
    if (button.key === 'jump') this.touchInput.up = false;
    this.drawRing(button.ring, false);
  }

  private drawRing(ring: Phaser.GameObjects.Graphics, pressed: boolean): void {
    ring.clear();
    ring.fillStyle(pressed ? INFO_INK : SURFACE, pressed ? 0.82 : 0.52);
    ring.fillCircle(0, 0, 34);
    ring.lineStyle(pressed ? 4 : 2.5, pressed ? INFO_TEXT : INFO, pressed ? 0.95 : 0.55);
    ring.strokeCircle(0, 0, 32);
    ring.lineStyle(1, TEXT, pressed ? 0.5 : 0.18);
    ring.strokeCircle(0, 0, 25);
  }

  getInput(): TouchInput {
    return { ...this.touchInput };
  }

  show(): void {
    if (this.isTouchDevice) this.setVisible(true);
  }

  hide(): void {
    this.setVisible(false);
  }

  isEnabled(): boolean {
    return this.isTouchDevice;
  }
}
