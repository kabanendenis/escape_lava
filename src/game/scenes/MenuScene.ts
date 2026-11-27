import Phaser from 'phaser';
import { DIFFICULTIES, GAME_HEIGHT, GAME_WIDTH, SCENES, getSkinById } from '../config';
import { soundEngine } from '../managers';
import { DifficultyLevel, GameMode } from '../types';
import { fetchLeaderboardWithSource, LeaderboardEntry } from '../../telemetry/leaderboard';
import {
  formatTime,
  getCoinBank,
  getDailyBestTime,
  getDailyDateKey,
  getEndlessBestFloor,
  getHighScore,
  getSelectedSkin,
} from '../utils';

export class MenuScene extends Phaser.Scene {
  private mode: GameMode = 'CLASSIC';
  private difficulty = DifficultyLevel.NORMAL;
  private modeTexts: Partial<Record<GameMode, Phaser.GameObjects.Text>> = {};
  private difficultyCards: Phaser.GameObjects.Container[] = [];
  private content?: Phaser.GameObjects.Container;
  private leaderboardText!: Phaser.GameObjects.Text;
  private leaderboardTitle!: Phaser.GameObjects.Text;
  private leaderboardRequest = 0;
  private bankText!: Phaser.GameObjects.Text;
  private sfxText!: Phaser.GameObjects.Text;
  private musicText!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: SCENES.MENU });
  }

  create(): void {
    this.createBackground();
    this.createHeader();
    this.createModeTabs();
    this.createLeaderboardPanel();
    this.createModeContent();
    this.createHeroAndPlay();
    this.createFooter();
    this.input.keyboard?.once('keydown', () => soundEngine.unlock());
    this.input.keyboard?.on('keydown-ENTER', () => this.startGame());
    this.input.keyboard?.on('keydown-SPACE', () => this.startGame());
  }

  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    color = '#ffffff',
    font = 'Rubik'
  ): Phaser.GameObjects.Text {
    return this.add.text(x, y, value, {
      fontFamily: `${font}, Arial, sans-serif`,
      fontSize: `${size}px`,
      color,
      fontStyle: '700',
      stroke: '#050814',
      strokeThickness: 3,
    });
  }

  private glass(
    x: number,
    y: number,
    width: number,
    height: number,
    radius = 16,
    alpha = 0.68
  ): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(0x0b1220, alpha).fillRoundedRect(x, y, width, height, radius);
    g.lineStyle(1.5, 0x7dd3fc, 0.18).strokeRoundedRect(x, y, width, height, radius);
    return g;
  }

  private createBackground(): void {
    const g = this.add.graphics();
    g.fillGradientStyle(0x26101f, 0x26101f, 0x0b0612, 0x180b19, 1);
    g.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.add.particles(GAME_WIDTH / 2, GAME_HEIGHT + 30, 'particle_glow', {
      x: { min: -GAME_WIDTH / 2, max: GAME_WIDTH / 2 },
      speedY: { min: -45, max: -14 },
      speedX: { min: -10, max: 10 },
      scale: { start: 0.14, end: 0 },
      alpha: { start: 0.28, end: 0 },
      lifespan: 4600,
      frequency: 120,
      tint: 0xff7a29,
      blendMode: Phaser.BlendModes.ADD,
    });
    const lava = this.add.graphics();
    lava.fillGradientStyle(0xff3d00, 0xff3d00, 0xff9a3d, 0xff9a3d, 0.7);
    lava.fillRect(0, GAME_HEIGHT - 18, GAME_WIDTH, 18);
    this.tweens.add({ targets: lava, alpha: 0.45, duration: 1200, yoyo: true, repeat: -1 });
  }

  private createHeader(): void {
    this.text(38, 28, 'ESCAPE LAVA', 42, '#ff8a2a', 'Russo One');
    this.text(368, 38, '2.0', 19, '#67e8f9', 'Russo One');
    this.text(40, 79, 'ПОБЕГ ОТ ЛАВЫ', 14, '#fdba74', 'Russo One');

    this.bankText = this.text(GAME_WIDTH - 235, 24, `🪙 ${getCoinBank()} → Магазин`, 15, '#ffd166');
    this.bankText
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.scene.start(SCENES.SHOP));
    this.sfxText = this.text(
      GAME_WIDTH - 102,
      24,
      soundEngine.isSoundMuted() ? '🔇' : '🔊',
      18,
      '#e0f2fe'
    );
    this.musicText = this.text(
      GAME_WIDTH - 62,
      24,
      soundEngine.isMusicMuted() ? '✕' : '♪',
      18,
      '#e0f2fe'
    );
    this.sfxText.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      soundEngine.unlock();
      soundEngine.setSoundMuted(!soundEngine.isSoundMuted());
      this.sfxText.setText(soundEngine.isSoundMuted() ? '🔇' : '🔊');
    });
    this.musicText.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
      soundEngine.unlock();
      soundEngine.setMusicMuted(!soundEngine.isMusicMuted());
      if (!soundEngine.isMusicMuted()) soundEngine.startMusic();
      else soundEngine.stopMusic();
      this.musicText.setText(soundEngine.isMusicMuted() ? '✕' : '♪');
    });
  }

  private createModeTabs(): void {
    const modes: Array<[GameMode, string]> = [
      ['CLASSIC', 'КЛАССИКА'],
      ['DAILY', 'ЗАБЕГ ДНЯ'],
      ['ENDLESS', 'БЕСКОНЕЧНЫЙ'],
    ];
    modes.forEach(([mode, label], index) => {
      const x = 116 + index * 142;
      this.glass(x - 64, 111, 128, 38, 16, 0.55);
      const text = this.text(x, 120, label, 13, '#94a3b8', 'Russo One').setOrigin(0.5, 0);
      text.setInteractive({ useHandCursor: true }).on('pointerdown', () => {
        this.mode = mode;
        soundEngine.unlock();
        soundEngine.playUiClick();
        this.refreshMode();
      });
      this.modeTexts[mode] = text;
    });
  }

  private createModeContent(): void {
    this.refreshMode();
  }

  private refreshMode(): void {
    (Object.keys(this.modeTexts) as GameMode[]).forEach((mode) => {
      this.modeTexts[mode]?.setColor(mode === this.mode ? '#ffd166' : '#94a3b8');
    });
    this.content?.destroy(true);
    this.difficultyCards = [];
    this.content = this.add.container(0, 0);
    if (this.mode === 'CLASSIC') this.renderClassic();
    else if (this.mode === 'DAILY') this.renderDaily();
    else this.renderEndless();
    void this.loadLeaderboard();
  }

  private renderClassic(): void {
    const levels = [
      DifficultyLevel.VERY_EASY,
      DifficultyLevel.EASY,
      DifficultyLevel.NORMAL,
      DifficultyLevel.HARD,
      DifficultyLevel.HARDCORE,
    ];
    levels.forEach((level, index) => {
      const settings = DIFFICULTIES[level];
      const x = index % 2 === 0 ? 44 : 320;
      const y = 166 + Math.floor(index / 2) * 74;
      const width = 260;
      const selected = level === this.difficulty;
      const c = this.add.container(x, y);
      const g = this.add.graphics();
      g.fillStyle(selected ? 0x2b1720 : 0x0b1220, 0.82).fillRoundedRect(0, 0, width, 62, 14);
      g.lineStyle(2, selected ? 0xff8a2a : 0x38bdf8, selected ? 0.95 : 0.22).strokeRoundedRect(
        0,
        0,
        width,
        62,
        14
      );
      const best = getHighScore(level);
      c.add([
        g,
        this.text(14, 8, settings.nameRu, 16, selected ? '#ffd166' : '#e2e8f0', 'Russo One'),
        this.text(
          14,
          34,
          `♥${settings.hearts} • ${settings.targetFloors} эт. • лава ${settings.lavaSpeed}`,
          11,
          '#94a3b8'
        ),
        this.text(
          width - 12,
          34,
          best ? formatTime(best.time, true) : '--:--',
          11,
          '#67e8f9'
        ).setOrigin(1, 0),
      ]);
      c.setSize(width, 62)
        .setInteractive({ useHandCursor: true })
        .on('pointerdown', () => {
          this.difficulty = level;
          soundEngine.playUiClick();
          this.refreshMode();
        });
      this.difficultyCards.push(c);
      this.content?.add(c);
    });
  }

  private renderDaily(): void {
    const x = 44;
    const y = 170;
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x0b1220, 0.84).fillRoundedRect(0, 0, 536, 150, 20);
    g.lineStyle(2, 0x67e8f9, 0.48).strokeRoundedRect(0, 0, 536, 150, 20);
    const best = getDailyBestTime(getDailyDateKey());
    c.add([
      g,
      this.text(268, 22, 'ЗАБЕГ ДНЯ', 25, '#67e8f9', 'Russo One').setOrigin(0.5, 0),
      this.text(268, 65, getDailyDateKey(), 18, '#fff7ed', 'JetBrains Mono').setOrigin(0.5, 0),
      this.text(268, 96, '40 этажей • Одинаковая башня для всех', 14, '#cbd5e1').setOrigin(0.5, 0),
      this.text(
        268,
        122,
        `Лучшее время сегодня: ${best ? formatTime(best, true) : '--:--'}`,
        13,
        '#ffd166'
      ).setOrigin(0.5, 0),
    ]);
    this.content?.add(c);
  }

  private renderEndless(): void {
    const x = 44;
    const y = 170;
    const c = this.add.container(x, y);
    const g = this.add.graphics();
    g.fillStyle(0x0b1220, 0.84).fillRoundedRect(0, 0, 536, 150, 20);
    g.lineStyle(2, 0xa855f7, 0.5).strokeRoundedRect(0, 0, 536, 150, 20);
    c.add([
      g,
      this.text(268, 22, 'БЕСКОНЕЧНЫЙ', 25, '#d8b4fe', 'Russo One').setOrigin(0.5, 0),
      this.text(268, 68, 'Бесконечный подъём • Лава ускоряется!', 15, '#cbd5e1').setOrigin(0.5, 0),
      this.text(268, 104, `Лучший этаж: ${getEndlessBestFloor()}`, 16, '#ffd166').setOrigin(0.5, 0),
    ]);
    this.content?.add(c);
  }

  private createHeroAndPlay(): void {
    const skin = getSelectedSkin();
    this.glass(46, 403, 240, 116, 18, 0.62);
    const hero = this.add.sprite(96, 463, `skin_${skin}_idle_0`).setScale(1.35);
    hero.play(`skin_${skin}_idle`);
    this.text(130, 423, getSkinById(skin).nameRu.toUpperCase(), 12, '#94a3b8', 'Russo One');
    const shop = this.text(130, 448, 'СКИНЫ И АЧИВКИ →', 14, '#67e8f9', 'Russo One');
    shop
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.scene.start(SCENES.SHOP));
    const cta = this.add.container(410, 460);
    const g = this.add.graphics();
    g.fillGradientStyle(0xffb347, 0xffb347, 0xf43f05, 0xf43f05, 1).fillRoundedRect(
      -85,
      -31,
      170,
      62,
      22
    );
    g.lineStyle(2, 0xfff7ed, 0.5).strokeRoundedRect(-85, -31, 170, 62, 22);
    const label = this.text(0, -16, 'ИГРАТЬ', 27, '#ffffff', 'Russo One').setOrigin(0.5, 0);
    cta.add([g, label]);
    cta
      .setSize(170, 62)
      .setInteractive({ useHandCursor: true })
      .on('pointerdown', () => this.startGame());
    this.tweens.add({ targets: cta, scale: 1.04, duration: 650, yoyo: true, repeat: -1 });
  }

  private createLeaderboardPanel(): void {
    this.glass(634, 116, 300, 420, 20, 0.66);
    this.leaderboardTitle = this.text(784, 136, 'ТОП 10', 22, '#ffd166', 'Russo One').setOrigin(
      0.5,
      0
    );
    this.leaderboardText = this.text(656, 178, 'Загрузка...', 14, '#cbd5e1', 'JetBrains Mono');
  }

  private async loadLeaderboard(): Promise<void> {
    const id = ++this.leaderboardRequest;
    if (!this.leaderboardText) return;
    if (this.mode !== 'CLASSIC') {
      this.leaderboardTitle.setText('РЕКОРДЫ');
      this.leaderboardText.setText(
        this.mode === 'DAILY'
          ? 'Единая башня дня.\nГлобальный топ появится\nв следующем обновлении.'
          : `Лучший этаж:\n${getEndlessBestFloor()}`
      );
      return;
    }
    this.leaderboardTitle.setText('ТОП 10');
    this.leaderboardText.setText('Загрузка...');
    const result = await fetchLeaderboardWithSource(this.difficulty, 10);
    if (id !== this.leaderboardRequest || !this.scene.isActive()) return;
    this.leaderboardTitle.setText(result.source === 'remote' ? 'ТОП 10' : 'ТОП 10 • ЛОКАЛЬНО');
    this.renderLeaderboard(result.entries);
  }

  private renderLeaderboard(rows: LeaderboardEntry[]): void {
    if (!rows.length) {
      this.leaderboardText.setText('Пока нет записей\nили таблица недоступна.');
      return;
    }
    const medals = ['🥇', '🥈', '🥉'];
    this.leaderboardText.setText(
      rows
        .map(
          (row, index) =>
            `${medals[index] ?? `${index + 1}.`} ${row.name.padEnd(12, ' ')} ${formatTime(row.timeMs, true)}`
        )
        .join('\n')
    );
  }

  private createFooter(): void {
    this.text(
      42,
      GAME_HEIGHT - 36,
      'A/D или ◀▶ — бег • W/▲/Пробел — прыжок и двойной • Стены — отскок • P/Esc — пауза',
      12,
      '#94a3b8'
    );
  }

  private startGame(): void {
    soundEngine.unlock();
    soundEngine.playUiClick();
    this.scene.start(SCENES.GAME, { difficulty: this.difficulty, mode: this.mode });
  }
}
