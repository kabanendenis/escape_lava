import Phaser from 'phaser';
import { GAME_WIDTH } from '../config';
import {
  ACCENT,
  ACCENT_TEXT_CSS,
  FONT_BODY,
  FONT_DISPLAY,
  INFO,
  INFO_TEXT,
  INFO_TEXT_CSS,
  RADIUS_LG,
  RADIUS_MD,
  RADIUS_SM,
  SURFACE,
  TEXT_CSS,
  TEXT_MUTED_CSS,
} from './theme';
import { createCrispText } from './uiHelpers';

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
  armor: number;
  maxArmor: number;
  armorColor: string;
  weaponName: string;
  weaponColor: string;
}

export interface HUDCallbacks {
  onTogglePause: () => void;
  onToggleSound: () => void;
  onToggleMusic: () => void;
}

export class HUD extends Phaser.GameObjects.Container {
  private hearts: Phaser.GameObjects.Image[] = [];
  private armorText: Phaser.GameObjects.Text;
  private weaponText: Phaser.GameObjects.Text;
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
  private minimapBase: Phaser.GameObjects.Graphics;
  private minimapFlag: Phaser.GameObjects.Graphics;
  private lavaBar: Phaser.GameObjects.Rectangle;
  private playerDot: Phaser.GameObjects.Arc;
  private lastCoins = -1;
  private badgeLastValues = new Map<Phaser.GameObjects.Text, string>();

  constructor(scene: Phaser.Scene, maxHearts: number, callbacks: HUDCallbacks) {
    super(scene, 0, 0);
    scene.add.existing(this);
    this.setScrollFactor(0).setDepth(900);

    for (let i = 0; i < maxHearts; i++) {
      const heart = scene.add.image(18 + i * 27, 21, 'heart').setScale(0.9);
      this.hearts.push(heart);
      this.add(heart);
    }
    this.armorText = this.makeText(15, 40, '', 13, TEXT_MUTED_CSS);
    this.weaponText = this.makeText(15, 116, '', 12, ACCENT_TEXT_CSS);
    this.add([this.armorText, this.weaponText]);

    this.shieldText = this.makePill(104, 40, 'ЩИТ', INFO_TEXT_CSS);
    this.addGlass(8, 67, 75, 29, RADIUS_MD);
    this.coinIcon = scene.add.image(18, 81, 'coin_0').setScale(0.82);
    this.coinText = this.makeText(39, 72, '0', 19, '#ffd166');
    this.add([this.coinIcon, this.coinText]);
    this.comboText = this.makePill(91, 66, '', '#facc15');
    this.magnetText = this.makePill(15, 96, '', '#f0abfc');
    this.freezeText = this.makePill(96, 96, '', INFO_TEXT_CSS);

    this.timerText = this.makeText(GAME_WIDTH / 2, 12, '00:00.0', 23, TEXT_CSS, 'JetBrains Mono');
    this.timerText.setOrigin(0.5, 0);
    this.biomeText = this.makeText(GAME_WIDTH / 2, 43, '', 13, ACCENT_TEXT_CSS);
    this.biomeText.setOrigin(0.5, 0);
    this.add([this.timerText, this.biomeText]);
    this.addGlass(GAME_WIDTH / 2 - 77, 6, 154, 39, RADIUS_LG);

    this.floorText = this.makeText(700, 14, '', 17, TEXT_CSS);
    this.add(this.floorText);
    this.addGlass(688, 7, 106, 36, RADIUS_LG);

    let bx = 805;
    this.sfxText = this.makeIconButton(bx, 15, '🔊', callbacks.onToggleSound);
    bx += 39;
    this.musicText = this.makeIconButton(bx, 15, '♪', callbacks.onToggleMusic);
    bx += 39;
    this.makeIconButton(bx, 15, '⛶', () => this.toggleFullscreen());
    bx += 39;
    this.makeIconButton(bx, 15, '⏸', callbacks.onTogglePause);

    const x = GAME_WIDTH - 22;
    const top = 115;
    const height = 360;
    this.minimapBase = scene.add.graphics();
    this.minimapBase.fillStyle(SURFACE, 0.68).fillRoundedRect(x - 5, top, 10, height, 5);
    this.minimapBase.lineStyle(1, INFO, 0.22).strokeRoundedRect(x - 5, top, 10, height, 5);
    this.lavaBar = scene.add.rectangle(x, top + height, 6, 0, ACCENT, 0.78).setOrigin(0.5, 1);
    this.playerDot = scene.add.circle(x, top + height, 5, 0xfacc15);
    this.minimapFlag = scene.add.graphics();
    this.minimapFlag.fillStyle(0xfbbf24, 1);
    this.minimapFlag.fillTriangle(x - 6, top - 3, x + 7, top + 2, x - 6, top + 8);
    this.minimapFlag.fillRect(x - 7, top - 3, 2, 13);
    this.add([this.minimapBase, this.lavaBar, this.playerDot, this.minimapFlag]);
  }

  private makeText(
    x: number,
    y: number,
    text: string,
    size: number,
    color: string,
    font = FONT_DISPLAY
  ): Phaser.GameObjects.Text {
    return createCrispText(this.scene, x, y, text, {
      fontFamily: `${font}, ${FONT_BODY}, Arial, sans-serif`,
      fontSize: `${size}px`,
      color,
    });
  }

  private addGlass(x: number, y: number, w: number, h: number, r: number): void {
    const g = this.scene.add.graphics();
    g.fillStyle(SURFACE, 0.58).fillRoundedRect(x, y, w, h, r);
    g.lineStyle(1, INFO, 0.18).strokeRoundedRect(x, y, w, h, r);
    this.addAt(g, 0);
  }

  private makePill(x: number, y: number, text: string, color: string): Phaser.GameObjects.Text {
    const bg = this.scene.add.graphics();
    bg.setVisible(false);
    this.addAt(bg, 1);
    const t = this.makeText(x + 9, y + 4, text, 12, color, FONT_BODY);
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
    this.addGlass(x - 4, y - 5, 32, 32, RADIUS_SM);
    const t = this.makeText(x + 5, y, label, 16, TEXT_CSS, FONT_BODY);
    const zone = this.scene.add
      .zone(x + 12, y + 11, 34, 34)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => t.setTint(INFO_TEXT));
    zone.on('pointerout', () => t.clearTint());
    zone.on('pointerdown', callback);
    this.add([t, zone]);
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

    this.armorText
      .setText(state.maxArmor > 0 ? `🛡 ${state.armor}/${state.maxArmor}` : '')
      .setColor(state.armorColor)
      .setVisible(state.maxArmor > 0);
    this.weaponText
      .setText(state.weaponName ? `⚔ ${state.weaponName} [F]` : '')
      .setColor(state.weaponColor)
      .setVisible(state.weaponName.length > 0);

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
    this.updateMinimap(state);
  }

  private setBadge(text: Phaser.GameObjects.Text, value: string): void {
    const bg = text.getData('bg') as Phaser.GameObjects.Graphics;
    const visible = value.length > 0;
    text.setText(value).setVisible(visible);
    bg.setVisible(visible);
    if (this.badgeLastValues.get(text) === value) return;
    this.badgeLastValues.set(text, value);
    if (!visible) {
      bg.clear();
      return;
    }
    const x = text.getData('pillX') as number;
    const y = text.getData('pillY') as number;
    const color = Phaser.Display.Color.HexStringToColor(text.getData('pillColor') as string).color;
    const width = Math.max(52, text.width + 18);
    bg.clear();
    bg.fillStyle(SURFACE, 0.72).fillRoundedRect(x, y, width, 24, RADIUS_MD);
    bg.lineStyle(1.4, color, 0.48).strokeRoundedRect(x, y, width, 24, RADIUS_MD);
  }

  private updateMinimap(state: HUDState): void {
    const x = GAME_WIDTH - 22;
    const top = 115;
    const height = 360;
    const bottom = top + height;
    const span = Math.max(1, state.startY - state.finishY);
    const ratio = Phaser.Math.Clamp((state.startY - state.playerY) / span, 0, 1);
    const lavaRatio = Phaser.Math.Clamp((state.startY - state.lavaY) / span, 0, 1);
    const lavaHeight = lavaRatio * height;
    this.lavaBar
      .setPosition(x, bottom)
      .setSize(6, Math.max(1, lavaHeight))
      .setFillStyle(state.lavaFrozen ? INFO_TEXT : ACCENT, 0.78);
    this.playerDot
      .setPosition(x, bottom - ratio * height)
      .setFillStyle(state.hasShield ? INFO_TEXT : 0xfacc15);
    this.minimapFlag.setVisible(!state.isEndless);
  }

  setAudioLabels(soundMuted: boolean, musicMuted: boolean): void {
    this.sfxText.setText(soundMuted ? '🔇' : '🔊');
    this.musicText.setText(musicMuted ? '✕' : '♪');
  }
}
