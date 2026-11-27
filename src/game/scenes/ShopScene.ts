import Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH, SCENES, SKINS, ACHIEVEMENTS } from '../config';
import { soundEngine } from '../managers';
import { SkinId } from '../types';
import {
  addCoins,
  getAchievements,
  getCoinBank,
  getSelectedSkin,
  getUnlockedSkins,
  setSelectedSkin,
  spendCoins,
  unlockAchievement,
  unlockSkin,
} from '../utils';

type ShopTab = 'skins' | 'achievements';

export class ShopScene extends Phaser.Scene {
  private tab: ShopTab = 'skins';
  private content?: Phaser.GameObjects.Container;
  private bankText!: Phaser.GameObjects.Text;
  private skinTabText!: Phaser.GameObjects.Text;
  private achTabText!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: SCENES.SHOP });
  }

  create(): void {
    this.cameras.main.setBackgroundColor('#0b0612');
    this.addEmbers();
    this.add
      .text(18, 18, '← МЕНЮ', this.style(18, '#bae6fd'))
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.scene.start(SCENES.MENU));
    this.add
      .text(GAME_WIDTH / 2, 20, 'МАГАЗИН И ДОСТИЖЕНИЯ', this.style(24, '#fff7ed'))
      .setOrigin(0.5, 0);
    this.bankText = this.add
      .text(GAME_WIDTH - 22, 18, '', this.style(18, '#ffd166'))
      .setOrigin(1, 0);
    this.skinTabText = this.makeTab(GAME_WIDTH / 2 - 115, 64, 'СКИНЫ (6)', 'skins');
    this.achTabText = this.makeTab(GAME_WIDTH / 2 + 115, 64, 'ДОСТИЖЕНИЯ (7)', 'achievements');
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start(SCENES.MENU));
    this.refresh();
  }

  private style(
    size: number,
    color: string,
    font = 'Rubik'
  ): Phaser.Types.GameObjects.Text.TextStyle {
    return {
      fontFamily: `${font}, Arial, sans-serif`,
      fontSize: `${size}px`,
      color,
      fontStyle: '700',
      stroke: '#050814',
      strokeThickness: 3,
    };
  }

  private addEmbers(): void {
    this.add.particles(GAME_WIDTH / 2, GAME_HEIGHT + 20, 'particle_glow', {
      x: { min: -GAME_WIDTH / 2, max: GAME_WIDTH / 2 },
      speedY: { min: -45, max: -12 },
      speedX: { min: -8, max: 8 },
      scale: { start: 0.15, end: 0 },
      alpha: { start: 0.28, end: 0 },
      lifespan: 4200,
      frequency: 140,
      tint: 0xff7a29,
      blendMode: Phaser.BlendModes.ADD,
    });
  }

  private makeTab(x: number, y: number, label: string, tab: ShopTab): Phaser.GameObjects.Text {
    const text = this.add.text(x, y, label, this.style(16, '#e0f2fe', 'Russo One')).setOrigin(0.5);
    text.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      this.tab = tab;
      soundEngine.playUiClick();
      this.refresh();
    });
    return text;
  }

  private refresh(): void {
    this.content?.destroy(true);
    this.content = this.add.container(0, 0);
    this.bankText.setText(`🪙 ${getCoinBank()}`);
    this.skinTabText.setColor(this.tab === 'skins' ? '#ffd166' : '#94a3b8');
    this.achTabText.setColor(this.tab === 'achievements' ? '#ffd166' : '#94a3b8');
    if (this.tab === 'skins') this.renderSkins();
    else this.renderAchievements();
  }

  private renderSkins(): void {
    const unlocked = getUnlockedSkins();
    const selected = getSelectedSkin();
    SKINS.forEach((skin, index) => {
      const col = index % 3;
      const row = Math.floor(index / 3);
      const x = 170 + col * 310;
      const y = 185 + row * 220;
      const c = this.add.container(x, y);
      const g = this.add.graphics();
      g.fillStyle(0x0b1220, 0.82).fillRoundedRect(-138, -82, 276, 168, 18);
      g.lineStyle(2, skin.glowColor, selected === skin.id ? 0.95 : 0.35).strokeRoundedRect(
        -138,
        -82,
        276,
        168,
        18
      );
      const sprite = this.add.sprite(-88, -12, `skin_${skin.id}_idle_0`).setScale(1.35);
      sprite.play(`skin_${skin.id}_run`);
      c.add([
        g,
        sprite,
        this.add
          .text(0, -62, skin.nameRu, this.style(18, '#ffffff', 'Russo One'))
          .setOrigin(0.5, 0),
        this.add
          .text(10, -30, skin.descriptionRu, {
            ...this.style(11, '#cbd5e1'),
            wordWrap: { width: 118, useAdvancedWrap: true },
            align: 'center',
          })
          .setOrigin(0.5, 0),
      ]);
      const isUnlocked = unlocked.includes(skin.id);
      const label =
        selected === skin.id ? 'ВЫБРАН ✓' : isUnlocked ? 'ВЫБРАТЬ' : `КУПИТЬ • 🪙 ${skin.price}`;
      const color = selected === skin.id ? '#4ade80' : isUnlocked ? '#67e8f9' : '#fbbf24';
      const button = this.add
        .text(42, 30, label, this.style(14, color))
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      button.on('pointerdown', () => this.handleSkinButton(skin.id));
      c.add(button);
      this.content?.add(c);
    });
  }

  private handleSkinButton(id: SkinId): void {
    const skin = SKINS.find((item) => item.id === id);
    if (!skin) return;
    if (!getUnlockedSkins().includes(id)) {
      if (!spendCoins(skin.price)) {
        soundEngine.playUiClick();
        this.bankText.setColor('#fb7185');
        this.time.delayedCall(350, () => this.bankText.setColor('#ffd166'));
        return;
      }
      unlockSkin(id);
      if (unlockAchievement('skin_buyer')) addCoins(15);
      soundEngine.playBuy();
    } else {
      soundEngine.playUiClick();
    }
    setSelectedSkin(id);
    this.refresh();
  }

  private renderAchievements(): void {
    const unlocked = getAchievements();
    ACHIEVEMENTS.forEach((achievement, index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = 250 + col * 460;
      const y = 143 + row * 104;
      const done = unlocked.includes(achievement.id);
      const card = this.add.container(x, y);
      const g = this.add.graphics();
      g.fillStyle(done ? 0x153321 : 0x0b1220, 0.83).fillRoundedRect(-210, -42, 420, 86, 15);
      g.lineStyle(2, done ? 0x4ade80 : 0x475569, done ? 0.8 : 0.42).strokeRoundedRect(
        -210,
        -42,
        420,
        86,
        15
      );
      card.add([
        g,
        this.add.text(-182, -25, achievement.icon, this.style(27, done ? '#fde68a' : '#64748b')),
        this.add.text(
          -142,
          -27,
          achievement.nameRu,
          this.style(17, done ? '#ffffff' : '#94a3b8', 'Russo One')
        ),
        this.add.text(
          -142,
          -1,
          achievement.descriptionRu,
          this.style(12, done ? '#bbf7d0' : '#64748b')
        ),
        this.add
          .text(176, -12, `+${achievement.rewardCoins} 🪙`, this.style(14, '#ffd166'))
          .setOrigin(1, 0.5),
      ]);
      this.content?.add(card);
    });
  }
}
