import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { createSkinAnimations, generateAllTextures } from '../graphics/TextureFactory';

export class BootScene extends Phaser.Scene {
  private progressBar?: Phaser.GameObjects.Graphics;
  private percentText?: Phaser.GameObjects.Text;

  constructor() {
    super({ key: SCENES.BOOT });
  }

  preload(): void {
    this.createLoadingBar();
  }

  create(): void {
    this.setProgress(0.22);

    this.time.delayedCall(30, () => {
      generateAllTextures(this);
      this.setProgress(0.72);
    });

    this.time.delayedCall(90, () => {
      createSkinAnimations(this);
      this.setProgress(1);
    });

    this.time.delayedCall(180, () => {
      this.scene.start(SCENES.MENU);
    });
  }

  private createLoadingBar(): void {
    const centerX = GAME_WIDTH / 2;
    const centerY = GAME_HEIGHT / 2;

    this.cameras.main.setBackgroundColor('#090510');

    const glow = this.add.graphics();
    glow.fillStyle(0xff3d00, 0.09);
    glow.fillCircle(centerX, centerY, 150);
    glow.fillStyle(0x38bdf8, 0.05);
    glow.fillCircle(centerX + 80, centerY - 35, 115);

    const title = this.add.text(centerX, centerY - 72, 'ESCAPE LAVA', {
      fontFamily: 'Arial Black, Arial, sans-serif',
      fontSize: '34px',
      color: '#fff7ed',
    });
    title.setOrigin(0.5);
    title.setShadow(0, 0, '#ff5722', 14, true, true);

    const subtitle = this.add.text(centerX, centerY - 40, 'зажигаем неоновую башню…', {
      fontFamily: 'Arial, sans-serif',
      fontSize: '15px',
      color: '#fdba74',
    });
    subtitle.setOrigin(0.5);

    const progressBox = this.add.graphics();
    progressBox.fillStyle(0x120b18, 0.92);
    progressBox.fillRoundedRect(centerX - 170, centerY - 13, 340, 26, 13);
    progressBox.lineStyle(2, 0xff7043, 0.72);
    progressBox.strokeRoundedRect(centerX - 170, centerY - 13, 340, 26, 13);
    progressBox.lineStyle(1, 0x38bdf8, 0.32);
    progressBox.strokeRoundedRect(centerX - 166, centerY - 9, 332, 18, 9);

    this.progressBar = this.add.graphics();
    this.percentText = this.add.text(centerX, centerY + 34, '0%', {
      fontFamily: 'Arial, sans-serif',
      fontSize: '14px',
      color: '#bae6fd',
    });
    this.percentText.setOrigin(0.5);
    this.setProgress(0);
  }

  private setProgress(value: number): void {
    const centerX = GAME_WIDTH / 2;
    const centerY = GAME_HEIGHT / 2;
    const width = Math.max(10, 324 * value);

    if (this.progressBar) {
      this.progressBar.clear();
      this.progressBar.fillStyle(0x3b1020, 1);
      this.progressBar.fillRoundedRect(centerX - 162, centerY - 7, 324, 14, 7);
      this.progressBar.fillStyle(0xff5722, 1);
      this.progressBar.fillRoundedRect(centerX - 162, centerY - 7, width, 14, 7);
      this.progressBar.fillStyle(0xffd166, 0.82);
      this.progressBar.fillRoundedRect(centerX - 160, centerY - 5, Math.max(4, width - 4), 4, 2);
      this.progressBar.fillStyle(0x38bdf8, 0.75);
      this.progressBar.fillCircle(centerX - 162 + width, centerY, 5);
    }
    this.percentText?.setText(`${Math.round(value * 100)}%`);
  }
}
