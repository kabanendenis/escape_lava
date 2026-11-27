import Phaser from 'phaser';
import { GAME_WIDTH } from '../config';

export interface HUDState {
  health: number;
  maxHealth: number;
  timeText: string;
  floor: number;
  targetFloors: number;
  isEndless: boolean;
  biomeName: string;
  coins: number;
  combo: number;
  hasShield: boolean;
  magnetMs: number;
  freezeMs: number;
  playerY: number;
  lavaY: number;
  finishY: number;
  startY: number;
  lavaFrozen: boolean;
}

export interface HUDCallbacks {
  onTogglePause: () => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
}

export class HUD extends Phaser.GameObjects.Container {
  private hearts: Phaser.GameObjects.Image[] = [];
  private maxHearts: number;
  private timerText: Phaser.GameObjects.Text;
  private biomeText: Phaser.GameObjects.Text;
  private floorText: Phaser.GameObjects.Text;
  private coinText: Phaser.GameObjects.Text;
  private coinIcon: Phaser.GameObjects.Image;
  private comboText: Phaser.GameObjects.Text;
  private shieldText: Phaser.GameObjects.Text;
  private magnetText: Phaser.GameObjects.Text;
  private freezeText: Phaser.GameObjects.Text;
  private sfxText: Phaser.GameObjects.Text;
  private musicText: Phaser.GameObjects.Text;
  private minimap: Phaser.GameObjects.Graphics;
  private lastCoins = -1;

  constructor(scene: Phaser.Scene, maxHearts: number, callbacks: HUDCallbacks) {
    super(scene, 0, 0);
    this.maxHearts = maxHearts;
    scene.add.existing(this);
    this.setScrollFactor(0).setDepth(900);

    for (let i = 0; i < maxHearts; i++) {
      const heart = scene.add.image(18 + i * 27, 21, 'heart').setScale(0.9);
      this.hearts.push(heart);
      this.add(heart);
    }

    this.shieldText = this.makePill(15, 43, 'ЩИТ', '#67e8f9');
    this.addGlass(8, 62, 75, 29, 14);
    this.coinIcon = scene.add.image(18, 76, 'coin_0').setScale(0.82);
    this.coinText = this.makeText(39, 67, '0', 19, '#ffd166');
    this.add([this.coinIcon, this.coinText]);
    this.comboText = this.makePill(91, 61, '', '#facc15');
    this.magnetText = this.makePill(15, 91, '', '#f0abfc');
    this.freezeText = this.makePill(96, 91, '', '#a5f3fc');

    this.timerText = this.makeText(GAME_WIDTH / 2, 12, '00:00.0', 23, '#ffffff', 'JetBrains Mono');
    this.timerText.setOrigin(0.5, 0);
    this.biomeText = this.makeText(GAME_WIDTH / 2, 43, '', 13, '#fdba74');
    this.biomeText.setOrigin(0.5, 0);
    this.add([this.timerText, this.biomeText]);
    this.addGlass(GAME_WIDTH / 2 - 77, 6, 154, 39, 19);

    this.floorText = this.makeText(700, 14, '', 17, '#ffffff');
    this.add(this.floorText);
    this.addGlass(688, 7, 106, 36, 18);

    let bx = 805;
    this.sfxText = this.makeIconButton(bx, 15, '🔊', callbacks.onToggleSound);
    bx += 39;
    this.musicText = this.makeIconButton(bx, 15, '♪', callbacks.onToggleMusic);
    bx += 39;
    this.makeIconButton(bx, 15, '⛶', () => this.toggleFullscreen());
    bx += 39;
    this.makeIconButton(bx, 15, '⏸', callbacks.onTogglePause);

    this.minimap = scene.add.graphics();
    this.add(this.minimap);
  }

  private makeText(
    x: number,
    y: number,
    text: string,
    size: number,
    color: string,
    font = 'Russo One'
  ): Phaser.GameObjects.Text {
    return this.scene.add.text(x, y, text, {
      fontFamily: `${font}, Rubik, Arial, sans-serif`,
      fontSize: `${size}px`,
      color,
      stroke: '#050814',
      strokeThickness: 3,
    });
  }

  private addGlass(x: number, y: number, w: number, h: number, r: number): void {
    const g = this.scene.add.graphics();
    g.fillStyle(0x07111f, 0.58).fillRoundedRect(x, y, w, h, r);
    g.lineStyle(1, 0x7dd3fc, 0.18).strokeRoundedRect(x, y, w, h, r);
    this.addAt(g, 0);
    g.setPosition(0, 0);
  }

  private makePill(x: number, y: number, text: string, color: string): Phaser.GameObjects.Text {
    const bg = this.scene.add.graphics();
    bg.setVisible(false);
    this.addAt(bg, 1);
    const t = this.makeText(x + 9, y + 4, text, 12, color, 'Rubik');
    t.setVisible(false);
    t.setData('bg', bg);
    t.setData('pillX', x);
    t.setData('pillY', y);
    t.setData('pillColor', color);
    this.add(t);
    return t;
  }

  private makeIconButton(
    x: number,
    y: number,
    label: string,
    callback: () => void
  ): Phaser.GameObjects.Text {
    this.addGlass(x - 4, y - 5, 32, 32, 10);
    const t = this.makeText(x + 5, y, label, 16, '#e0f2fe', 'Rubik');
    t.setInteractive({ useHandCursor: true }).on('pointerdown', callback);
    this.add(t);
    return t;
  }

  private toggleFullscreen(): void {
    if (this.scene.scale.isFullscreen) this.scene.scale.stopFullscreen();
    else this.scene.scale.startFullscreen();
  }

  update(state: HUDState): void {
    for (let i = 0; i < this.hearts.length; i++) {
      const heart = this.hearts[i];
      if (i < Math.floor(state.health)) heart.setTexture('heart');
      else if (i < state.health) heart.setTexture('heart_half');
      else heart.setTexture('heart_empty');
    }
    this.timerText.setText(state.timeText);
    this.biomeText.setText(state.biomeName);
    this.floorText.setText(
      state.isEndless ? `${state.floor} эт. ∞` : `${state.floor} / ${state.targetFloors} эт.`
    );
    this.coinText.setText(String(state.coins));
    if (state.coins !== this.lastCoins && this.lastCoins >= 0) {
      this.scene.tweens.add({ targets: this.coinIcon, scale: 1.2, duration: 90, yoyo: true });
    }
    this.lastCoins = state.coins;

    this.setBadge(this.comboText, state.combo >= 2 ? `КОМБО x${state.combo}` : '');
    this.setBadge(this.shieldText, state.hasShield ? 'ЩИТ' : '');
    this.setBadge(
      this.magnetText,
      state.magnetMs > 0 ? `МАГНИТ ${Math.ceil(state.magnetMs / 1000)}` : ''
    );
    this.setBadge(
      this.freezeText,
      state.freezeMs > 0 ? `ЛЁД ${Math.ceil(state.freezeMs / 1000)}` : ''
    );
    this.drawMinimap(state);
  }

  private setBadge(text: Phaser.GameObjects.Text, value: string): void {
    const bg = text.getData('bg') as Phaser.GameObjects.Graphics;
    const visible = value.length > 0;
    text.setText(value).setVisible(visible);
    bg.setVisible(visible);
    if (!visible) return;
    const x = text.getData('pillX') as number;
    const y = text.getData('pillY') as number;
    const color = Phaser.Display.Color.HexStringToColor(text.getData('pillColor') as string).color;
    const width = Math.max(52, text.width + 18);
    bg.clear();
    bg.fillStyle(0x07111f, 0.72).fillRoundedRect(x, y, width, 24, 12);
    bg.lineStyle(1.4, color, 0.48).strokeRoundedRect(x, y, width, 24, 12);
  }

  private drawMinimap(state: HUDState): void {
    const x = GAME_WIDTH - 22;
    const top = 115;
    const height = 360;
    const bottom = top + height;
    const g = this.minimap;
    g.clear();
    g.fillStyle(0x07111f, 0.68).fillRoundedRect(x - 5, top, 10, height, 5);
    g.lineStyle(1, 0x7dd3fc, 0.22).strokeRoundedRect(x - 5, top, 10, height, 5);
    const span = Math.max(1, state.startY - state.finishY);
    const ratio = Phaser.Math.Clamp((state.startY - state.playerY) / span, 0, 1);
    const lavaRatio = Phaser.Math.Clamp((state.startY - state.lavaY) / span, 0, 1);
    const lavaY = bottom - lavaRatio * height;
    g.fillStyle(state.lavaFrozen ? 0x67e8f9 : 0xff5e1a, 0.78);
    g.fillRoundedRect(x - 3, lavaY, 6, bottom - lavaY, 3);
    const playerY = bottom - ratio * height;
    g.fillStyle(state.hasShield ? 0x67e8f9 : 0xfacc15, 1).fillCircle(x, playerY, 5);
    if (!state.isEndless) {
      g.fillStyle(0xfbbf24, 1);
      g.fillTriangle(x - 6, top - 3, x + 7, top + 2, x - 6, top + 8);
      g.fillRect(x - 7, top - 3, 2, 13);
    }
  }

  setAudioLabels(soundMuted: boolean, musicMuted: boolean): void {
    this.sfxText.setText(soundMuted ? '🔇' : '🔊');
    this.musicText.setText(musicMuted ? '✕' : '♪');
  }
}
