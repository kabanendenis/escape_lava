import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENES } from '../config';
import { showHub } from '../../ui/hub';
import { launchMode } from '../../app/launcher';
import { getSharedLevelFromUrl, saveCustomLevel } from '../utils';

// Thin backdrop scene (Escape Lava 4.0): the real menu is the DOM hub (#ui-root).
// Phaser only draws the ember/lava backdrop behind it and hands over via showHub().
export class MenuScene extends Phaser.Scene {
  constructor() {
    super({ key: SCENES.MENU });
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x120811);
    this.createBackdrop();
    this.detectSharedLevel();
    showHub('home');
    this.detectSubwayDeepLink();
  }

  private createBackdrop(): void {
    for (let i = 0; i < 24; i++) {
      const ember = this.add.circle(
        Phaser.Math.Between(0, GAME_WIDTH),
        Phaser.Math.Between(0, GAME_HEIGHT),
        Phaser.Math.Between(1, 3),
        0xff8a2a,
        0.25,
      );
      this.tweens.add({
        targets: ember,
        y: ember.y - Phaser.Math.Between(60, 180),
        alpha: 0,
        duration: Phaser.Math.Between(2500, 5200),
        repeat: -1,
        delay: Phaser.Math.Between(0, 2000),
      });
    }
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT - 10, GAME_WIDTH, 28, 0xff5e1a, 0.55);
  }

  private detectSharedLevel(): void {
    // Legacy share links (?level=…): keep the imported level, then let the hub
    // surface it (Workshop screen owns custom levels in 4.0).
    const shared = getSharedLevelFromUrl();
    if (!shared) return;
    window.history.replaceState({}, '', window.location.pathname);
    saveCustomLevel(shared);
  }

  private detectSubwayDeepLink(): void {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') !== 'subway25d') return;
    window.history.replaceState({}, '', window.location.pathname);
    launchMode('run25d');
  }
}
