import Phaser from 'phaser';
import { DIFFICULTIES, GAME_WIDTH, SCENES } from '../config';
import { DifficultyLevel } from '../types';
import { createCrispButton, createCrispText } from '../ui';
import { getCoinBank, getPlayerName } from '../utils';

interface LobbySceneData {
  matchType?: 'RACE' | 'PVP';
  isTwoPlayer?: boolean;
  difficulty?: DifficultyLevel;
}

export class LobbyScene extends Phaser.Scene {
  private matchType: 'RACE' | 'PVP' = 'RACE';
  private isTwoPlayer = false;
  private difficulty = DifficultyLevel.NORMAL;
  private content?: Phaser.GameObjects.Container;
  private countdownText!: Phaser.GameObjects.Text;
  private rosterText!: Phaser.GameObjects.Text;
  private onlineText!: Phaser.GameObjects.Text;
  private countdownMs = 5000;
  private paused = false;
  private elapsedMs = 0;
  private onlineCount = Phaser.Math.Between(14, 28);

  constructor() {
    super({ key: SCENES.LOBBY });
  }

  init(data: LobbySceneData): void {
    this.matchType = data.matchType ?? 'RACE';
    this.isTwoPlayer = !!data.isTwoPlayer;
    this.difficulty = data.difficulty ?? DifficultyLevel.NORMAL;
    this.countdownMs = 5000;
    this.elapsedMs = 0;
    this.paused = false;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x090714);
    this.add.rectangle(480, 31, GAME_WIDTH, 62, 0x07111f, 0.95);
    this.add.existing(
      createCrispButton(this, {
        x: 62,
        y: 31,
        width: 96,
        height: 34,
        label: '← МЕНЮ',
        fontSize: 13,
        onClick: () => this.scene.start(SCENES.MENU),
      })
    );
    createCrispText(this, 480, 15, 'СЕРВЕР МАТЧЕЙ • ЛОББИ', {
      fontFamily: 'Russo One, Arial',
      fontSize: '25px',
      color: '#fff7ed',
    }).setOrigin(0.5, 0);
    createCrispText(this, 878, 20, `🪙 ${getCoinBank()}`, {
      fontSize: '18px',
      color: '#ffd166',
    }).setOrigin(0.5, 0);
    this.renderContent();
  }

  update(_time: number, delta: number): void {
    this.elapsedMs += delta;
    this.updateRoster();
    if (!this.paused && this.elapsedMs > 1500) {
      this.countdownMs -= delta;
      if (this.countdownMs <= 0) this.launchMatch();
    }
    this.countdownText.setText(`СТАРТ ЧЕРЕЗ: ${Math.max(1, Math.ceil(this.countdownMs / 1000))}`);
  }

  private renderContent(): void {
    this.content?.destroy(true);
    this.content = this.add.container(0, 0);
    this.panel(34, 76, 526, 486);
    this.panel(590, 76, 336, 486);
    this.text(72, 102, 'Режим матча', 14, '#94a3b8');
    this.choice(140, 145, 178, '🏁 ГОНКА', this.matchType === 'RACE', () =>
      this.setOptions('RACE')
    );
    this.choice(350, 145, 178, '⚔ PvP-БОЙ', this.matchType === 'PVP', () => this.setOptions('PVP'));
    this.text(72, 190, 'Игроки', 14, '#94a3b8');
    this.choice(145, 234, 188, '🤖 Против ботов', !this.isTwoPlayer, () =>
      this.setOptions(undefined, false)
    );
    this.choice(365, 234, 188, '👥 2 игрока (1 ПК)', this.isTwoPlayer, () =>
      this.setOptions(undefined, true)
    );
    if (this.isTwoPlayer)
      this.text(72, 265, 'Игрок 1: WASD + F/E  •  Игрок 2: Стрелки + Enter/Shift', 11, '#7dd3fc');
    this.text(72, 296, 'Сложность', 14, '#94a3b8');
    const difficulties: Array<[DifficultyLevel, string]> = [
      [DifficultyLevel.EASY, 'Лёгкий'],
      [DifficultyLevel.NORMAL, 'Нормальный'],
      [DifficultyLevel.HARD, 'Сложный'],
      [DifficultyLevel.HARDCORE, 'Хардкор'],
      [DifficultyLevel.EXTREME, 'Экстрим'],
    ];
    difficulties.forEach(([difficulty, label], index) => {
      this.choice(
        105 + index * 92,
        338,
        84,
        label,
        this.difficulty === difficulty,
        () => this.setOptions(undefined, undefined, difficulty),
        10
      );
    });
    this.card(72, 382, 448, 136);
    this.text(94, 402, 'Превью наград (Лут)', 15, '#ffd166');
    this.text(
      94,
      436,
      this.matchType === 'RACE'
        ? 'Победитель гонки: +40–65🪙 + броня (до Железной)\n+ ×1.5 шанс редкого боевого топора'
        : 'Победитель PvP: +90–130🪙 + броня до Обсидиановой\n+ ×2.5 шанс топора! Проигравшему — 0 лута!',
      12,
      '#bae6fd'
    );

    this.onlineText = this.text(618, 101, '', 12, '#86efac');
    this.rosterText = this.text(618, 150, '', 13, '#e0f2fe', 'JetBrains Mono');
    this.countdownText = createCrispText(this, 758, 318, 'СТАРТ ЧЕРЕЗ: 5', {
      fontFamily: 'Russo One, Arial',
      fontSize: '24px',
      color: '#ffd166',
    }).setOrigin(0.5);
    this.content.add(this.countdownText);
    this.content.add(
      createCrispButton(this, {
        x: 758,
        y: 402,
        width: 238,
        height: 52,
        label: 'СТАРТ СЕЙЧАС',
        fontSize: 18,
        fillColor: 0x7c2d12,
        borderColor: 0xffd166,
        onClick: () => this.launchMatch(),
      })
    );
    this.content.add(
      createCrispButton(this, {
        x: 758,
        y: 466,
        width: 190,
        height: 34,
        label: this.paused ? 'ПРОДОЛЖИТЬ' : 'ПАУЗА ТАЙМЕРА',
        fontSize: 12,
        onClick: () => {
          this.paused = !this.paused;
          this.renderContent();
        },
      })
    );
    this.updateRoster();
  }

  private setOptions(
    matchType?: 'RACE' | 'PVP',
    isTwoPlayer?: boolean,
    difficulty?: DifficultyLevel
  ): void {
    if (matchType) this.matchType = matchType;
    if (isTwoPlayer !== undefined) this.isTwoPlayer = isTwoPlayer;
    if (difficulty) this.difficulty = difficulty;
    this.countdownMs = 5000;
    this.elapsedMs = 0;
    this.renderContent();
  }

  private updateRoster(): void {
    const two = this.isTwoPlayer;
    const max = two ? 2 : this.matchType === 'RACE' ? 4 : 2;
    const names = [getPlayerName() || 'Вы'];
    if (two) names.push('Игрок 2 (Стрелки)');
    else {
      const bots = ['Steve_99', 'LavaKing', 'CreeperPro'].slice(0, max - 1);
      bots.forEach((name, index) => {
        if (this.elapsedMs > 450 + index * 450) names.push(`${name} 🤖`);
      });
    }
    this.rosterText?.setText(
      [
        `ИГРОКОВ В ЛОББИ: ${names.length} / ${max}`,
        '',
        ...names.map((name, index) => `${index + 1}. ${name}`),
      ].join('\n')
    );
    this.onlineText?.setText(
      `Онлайн на сервере: ${this.onlineCount}  •  ${DIFFICULTIES[this.difficulty].nameRu}`
    );
  }

  private launchMatch(): void {
    if (this.matchType === 'RACE')
      this.scene.start(SCENES.SLOPE, {
        mode: 'RACE',
        difficulty: this.difficulty,
        isTwoPlayer: this.isTwoPlayer,
        botCount: this.isTwoPlayer ? 0 : 3,
      });
    else
      this.scene.start(SCENES.ARENA, {
        difficulty: this.difficulty,
        isTwoPlayer: this.isTwoPlayer,
      });
  }

  private choice(
    x: number,
    y: number,
    width: number,
    label: string,
    active: boolean,
    onClick: () => void,
    fontSize = 11
  ): void {
    this.content?.add(
      createCrispButton(this, {
        x,
        y,
        width,
        height: 34,
        label,
        fontSize,
        fillColor: active ? 0x7c2d12 : 0x101a2c,
        borderColor: active ? 0xfb923c : 0x38bdf8,
        onClick,
      })
    );
  }
  private panel(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics();
    g.fillStyle(0x0b1220, 0.82).fillRoundedRect(x, y, w, h, 18);
    g.lineStyle(2, 0x38bdf8, 0.2).strokeRoundedRect(x, y, w, h, 18);
    this.content?.add(g);
  }
  private card(x: number, y: number, w: number, h: number): void {
    this.panel(x, y, w, h);
  }
  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    color: string,
    font = 'Rubik'
  ): Phaser.GameObjects.Text {
    const text = createCrispText(this, x, y, value, {
      fontFamily: `${font}, Arial`,
      fontSize: `${size}px`,
      color,
    });
    this.content?.add(text);
    return text;
  }
}
