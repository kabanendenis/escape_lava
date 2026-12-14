import Phaser from 'phaser';
import { BOT_RANK_LEVEL, BOT_RANK_META } from '../ai';
import { DIFFICULTIES, GAME_WIDTH, SCENES } from '../config';
import {
  BotRank,
  ChampionshipFormat,
  DifficultyLevel,
  MatchConfig,
  MatchGameType,
  MatchKind,
} from '../types';
import { createCrispButton, createCrispText } from '../ui';
import { getMenuLanguage, menuText as t } from '../ui/menuLanguage';
import { getCoinBank, getPlayerName } from '../utils';

interface LobbySceneData {
  preset?: MatchKind;
  matchType?: 'RACE' | 'PVP';
  isTwoPlayer?: boolean;
  difficulty?: DifficultyLevel;
  matchConfig?: MatchConfig;
}

const ALLY_BOT_NAMES = ['Steve_99', 'LavaKing', 'CreeperPro'];
const ENEMY_BOT_NAMES: Record<BotRank, string[]> = {
  NOOBS: ['NoobSlayer', 'BabbleBot', 'CoolDude99', 'TinyTimmy'],
  FIGHTERS: ['🥊 BrawlerBee', '🥊 PunchyPete', '🥊 KidCombo', '🥊 RockyRoad'],
  PROS: ['Steve_99', 'CreeperPro', 'LavaKing', 'ShadowFox'],
  CHAMPIONS: ['👑 LavaKing', '👑 CreeperPro', '👑 SteveX', '👑 GoldCrusher'],
  LEGENDS: ['🔥 LavaLegend', '🔥 PhoenixFury', '🔥 DoomBringer', '🔥 AshTitan'],
};

export class LobbyScene extends Phaser.Scene {
  private matchKind: MatchKind = 'SERVER';
  private gameType: MatchGameType = 'ARENA';
  private championshipFormat: ChampionshipFormat = 'CUP';
  private allyCount = 1;
  private enemyCount = 1;
  private enemyCountTouched = false;
  private opponentRank: BotRank = 'PROS';
  private isTwoPlayer = false;
  private difficulty = DifficultyLevel.NORMAL;
  private content?: Phaser.GameObjects.Container;
  private onlineCount = Phaser.Math.Between(14, 28);

  constructor() {
    super({ key: SCENES.LOBBY });
  }

  init(data: LobbySceneData = {}): void {
    this.onlineCount = Phaser.Math.Between(14, 28);
    this.difficulty = data.difficulty ?? DifficultyLevel.NORMAL;
    this.isTwoPlayer = !!data.isTwoPlayer;
    const config = data.matchConfig;
    if (config) {
      this.matchKind = config.matchKind;
      this.gameType = config.gameType;
      this.championshipFormat = config.championshipFormat ?? 'CUP';
      this.allyCount = Phaser.Math.Clamp(Math.round(config.allyCount), 1, 4);
      this.enemyCount = Phaser.Math.Clamp(Math.round(config.enemyCount), 1, 4);
      this.enemyCountTouched = true;
      this.opponentRank = config.opponentRank;
    } else {
      this.matchKind = data.preset ?? 'SERVER';
      this.gameType = data.matchType === 'RACE' ? 'RACE' : 'ARENA';
      this.championshipFormat = 'CUP';
      this.allyCount = 1;
      this.enemyCount = this.gameType === 'RACE' ? 3 : 1;
      this.enemyCountTouched = false;
      this.opponentRank = 'PROS';
    }
    if (data.preset) this.matchKind = data.preset;
    if (this.isTwoPlayer) this.allyCount = Math.max(2, this.allyCount);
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
    this.input.keyboard?.on('keydown-ENTER', () => this.launchMatch());
    this.input.keyboard?.on('keydown-SPACE', () => this.launchMatch());
    this.renderContent();
  }

  private get isChampionshipCup(): boolean {
    return this.matchKind === 'CHAMPIONSHIP' && this.championshipFormat === 'CUP';
  }

  private effectiveRank(): BotRank {
    return this.isChampionshipCup ? 'NOOBS' : this.opponentRank;
  }

  private rankLabel(rank: BotRank): string {
    const meta = BOT_RANK_META[rank];
    const name = getMenuLanguage() === 'en' ? meta.nameEn : meta.nameRu;
    return `${meta.badge} ${meta.level}: ${name}`;
  }

  private aiTipText(): string {
    if (this.isChampionshipCup) {
      return 'Кубок: Р1 Нубы → Р2 Про → Р3 Чемпионы (нажми уровень для Своего матча)';
    }
    const tips: Record<BotRank, string> = {
      NOOBS: t('aiTipNoobs', 'Ур.1: медленная реакция, простые атаки'),
      FIGHTERS: t('aiTipFighters', 'Ур.2: лестницы, уход от лавы, уверенный бой'),
      PROS: t('aiTipPros', 'Ур.3: ловит бонусы, прыжки сверху, ждёт i-frames'),
      CHAMPIONS: t('aiTipChampions', 'Ур.4: кайт, перепрыг за спину, сброс в лаву!'),
      LEGENDS: t('aiTipLegends', 'Ур.5 БОСС-ИИ: командный фокус, фланги, роли!'),
    };
    return tips[this.opponentRank];
  }

  private kindLabel(): string {
    if (getMenuLanguage() === 'en') {
      return this.matchKind === 'CHAMPIONSHIP' ? 'CHAMPIONSHIP' : 'SERVER MATCH';
    }
    return this.matchKind === 'CHAMPIONSHIP' ? 'ЧЕМПИОНАТ' : 'СЕРВЕРНЫЙ МАТЧ';
  }

  private renderContent(): void {
    this.content?.destroy(true);
    this.content = this.add.container(0, 0);
    this.panel(34, 76, 526, 486);
    this.panel(590, 76, 336, 486);

    // --- Left panel: match configuration ---
    this.text(54, 88, 'Режим', 14, '#94a3b8', 'Russo One');
    this.choice(172, 118, 236, t('serverMatch', '🌐 СЕРВЕРНЫЙ МАТЧ'), this.matchKind === 'SERVER', () =>
      this.setMatchKind('SERVER')
    );
    this.choice(
      424,
      118,
      236,
      t('championship', '🏆 ЧЕМПИОНАТ'),
      this.matchKind === 'CHAMPIONSHIP',
      () => this.setMatchKind('CHAMPIONSHIP')
    );

    this.text(54, 142, 'Тип игры', 14, '#94a3b8', 'Russo One');
    this.choice(172, 172, 236, t('gameTypeArena', '⚔ АРЕНА'), this.gameType === 'ARENA', () =>
      this.setGameType('ARENA')
    );
    this.choice(424, 172, 236, t('gameTypeRace', '🏁 ГОНКА ПО СКЛОНУ'), this.gameType === 'RACE', () =>
      this.setGameType('RACE')
    );

    this.text(54, 196, 'Формат чемпионата', 14, '#94a3b8', 'Russo One');
    const formatMuted = this.matchKind !== 'CHAMPIONSHIP';
    this.choice(
      172,
      226,
      236,
      t('championshipCup', '🏆 КУБОК (3 РАУНДА)'),
      !formatMuted && this.championshipFormat === 'CUP',
      () => this.setChampionshipFormat('CUP'),
      11,
      32,
      formatMuted
    );
    this.choice(
      424,
      226,
      236,
      t('championshipCustom', '⚔ СВОЙ МАТЧ'),
      !formatMuted && this.championshipFormat === 'CUSTOM',
      () => this.setChampionshipFormat('CUSTOM'),
      11,
      32,
      formatMuted
    );
    if (this.isChampionshipCup)
      this.text(54, 247, 'Раунд 1: Нубы → Раунд 2: Про → Раунд 3: Чемпионы', 11, '#fbbf24');

    this.text(54, 264, t('allyTeam', 'Команда игрока (Союзники)'), 14, '#94a3b8', 'Russo One');
    this.renderCountRow(294, this.allyCount, (count) => this.setAllyCount(count));

    this.choice(
      184,
      330,
      260,
      '👥 2 ИГРОКА (1 ПК)',
      this.isTwoPlayer,
      () => this.toggleTwoPlayer(),
      11,
      28
    );
    this.text(
      324,
      323,
      this.isTwoPlayer ? 'P1: WASD + F/E • P2: Стрелки + Shift' : 'Соло: P1 + боты-союзники',
      10,
      this.isTwoPlayer ? '#7dd3fc' : '#64748b'
    );

    this.text(54, 350, t('enemyTeam', 'Команда соперников (Враги)'), 14, '#94a3b8', 'Russo One');
    this.renderCountRow(380, this.enemyCount, (count) => this.setEnemyCount(count));

    this.text(54, 401, t('aiLevel', 'Уровень ИИ соперников'), 14, '#94a3b8', 'Russo One');
    const ranks: BotRank[] = ['NOOBS', 'FIGHTERS', 'PROS', 'CHAMPIONS', 'LEGENDS'];
    ranks.forEach((rank, index) => {
      this.choice(
        101 + index * 98,
        431,
        94,
        this.rankLabel(rank),
        rank === this.opponentRank,
        () => this.setOpponentRank(rank),
        10,
        30,
        this.isChampionshipCup
      );
    });
    this.text(
      54,
      451,
      this.aiTipText(),
      11,
      this.isChampionshipCup ? '#fbbf24' : BOT_RANK_META[this.opponentRank].colorHex
    );

    this.text(54, 468, 'Сложность', 14, '#94a3b8', 'Russo One');
    const difficulties: Array<[DifficultyLevel, string]> = [
      [DifficultyLevel.EASY, 'Лёгкая'],
      [DifficultyLevel.NORMAL, 'Обычная'],
      [DifficultyLevel.HARD, 'Сложная'],
      [DifficultyLevel.EXTREME, 'Экстрим'],
    ];
    difficulties.forEach(([difficulty, label], index) => {
      this.choice(
        112 + index * 126,
        498,
        116,
        label,
        this.difficulty === difficulty,
        () => this.setDifficulty(difficulty),
        11,
        30
      );
    });

    this.text(
      54,
      526,
      `${this.matchKind === 'CHAMPIONSHIP' ? '🏆' : '🌐'} ${this.kindLabel()} • ${this.gameType === 'ARENA' ? '⚔ АРЕНА' : '🏁 ГОНКА'} • ${this.allyCount} vs ${this.enemyCount} • ${this.rankLabel(this.effectiveRank())}`,
      12,
      '#94a3b8',
      'Russo One'
    );

    // --- Right panel: roster preview and rewards ---
    this.text(
      618,
      92,
      `Онлайн на сервере: ${this.onlineCount}  •  ${DIFFICULTIES[this.difficulty].nameRu}`,
      12,
      '#86efac'
    );
    const kindIcon = this.matchKind === 'CHAMPIONSHIP' ? '🏆' : '🌐';
    createCrispText(this, 758, 114, `${kindIcon} ${this.allyCount} vs ${this.enemyCount}`, {
      fontFamily: 'Russo One, Arial',
      fontSize: '24px',
      color: this.matchKind === 'CHAMPIONSHIP' ? '#ffd166' : '#7dd3fc',
    }).setOrigin(0.5, 0);
    this.content.add(this.text(618, 150, this.rosterText(), 12, '#e0f2fe', 'JetBrains Mono'));
    this.text(618, 352, 'НАГРАДА ЗА ПОБЕДУ', 12, '#ffd166', 'Russo One');
    const rewardText = this.text(618, 374, this.rewardText(), 13, '#bae6fd');
    rewardText.setWordWrapWidth(296);
    this.content?.add(
      createCrispButton(this, {
        x: 758,
        y: 476,
        width: 272,
        height: 52,
        label: t('startMatch', '▶ НАЧАТЬ МАТЧ'),
        fontSize: 18,
        fillColor: 0x7c2d12,
        hoverFillColor: 0x9a3412,
        borderColor: 0xffd166,
        onClick: () => this.launchMatch(),
      })
    );
    this.content?.add(
      createCrispButton(this, {
        x: 758,
        y: 532,
        width: 210,
        height: 34,
        label: '← НАЗАД В МЕНЮ',
        fontSize: 13,
        onClick: () => this.scene.start(SCENES.MENU),
      })
    );
  }

  private renderCountRow(y: number, selected: number, onSelect: (count: number) => void): void {
    ([1, 2, 3, 4] as const).forEach((count, index) => {
      this.choice(112 + index * 126, y, 116, `${count}`, count === selected, () => onSelect(count), 13, 30);
    });
  }

  private rosterText(): string {
    const playerName = getPlayerName();
    const allies: string[] = [`${playerName || 'Вы'}${playerName ? ' (Вы)' : ''}`];
    if (this.isTwoPlayer) allies.push('Игрок 2 (Стрелки)');
    for (let botIndex = 0; allies.length < this.allyCount; botIndex++) {
      allies.push(`${ALLY_BOT_NAMES[botIndex] ?? `Бот ${botIndex + 1}`} 🤖`);
    }
    const rank = this.effectiveRank();
    const enemies = ENEMY_BOT_NAMES[rank]
      .slice(0, this.enemyCount)
      .map((name) => `${name} 🤖`);
    return [
      `🟢 КОМАНДА ИГРОКА (${this.allyCount})`,
      ...allies.map((name, index) => `  ${index + 1}. ${name}`),
      '',
      `🔴 СОПЕРНИКИ (${this.enemyCount}) • ${this.rankLabel(rank)}`,
      ...enemies.map((name, index) => `  ${index + 1}. ${name}`),
    ].join('\n');
  }

  private rewardText(): string {
    const isLegends = this.effectiveRank() === 'LEGENDS';
    if (this.matchKind === 'CHAMPIONSHIP') {
      if (this.gameType === 'ARENA') {
        return isLegends
          ? '1200–3000 🪙 + 🏆 Мифический топор\n(Отбрасывание I–III) • 🔥 Легенды'
          : '100–3000 🪙 + 🏆 Мифический топор\n(Отбрасывание I–III)';
      }
      return isLegends
        ? '740–1000 🪙 + 🏆 Мифический топор • 🔥 Легенды'
        : '200–1000 🪙 + 🏆 Мифический топор';
    }
    if (this.gameType === 'ARENA') {
      const lines = [isLegends ? '75–150 🪙 • 🔥 Легенды' : '75–150 🪙'];
      if (this.allyCount === 1 && this.enemyCount === 4)
        lines.push('🔥 Джекпот 1 vs 4: до 900 🪙!');
      return lines.join('\n');
    }
    return isLegends ? '45–100 🪙 • 🔥 Легенды' : '45–100 🪙';
  }

  private setMatchKind(matchKind: MatchKind): void {
    this.matchKind = matchKind;
    this.renderContent();
  }

  private setGameType(gameType: MatchGameType): void {
    if (gameType === this.gameType) return;
    this.gameType = gameType;
    if (!this.enemyCountTouched) this.enemyCount = gameType === 'RACE' ? 3 : 1;
    this.renderContent();
  }

  private setChampionshipFormat(format: ChampionshipFormat): void {
    this.championshipFormat = format;
    this.matchKind = 'CHAMPIONSHIP';
    this.renderContent();
  }

  private setAllyCount(count: number): void {
    this.allyCount = count;
    if (count < 2) this.isTwoPlayer = false;
    this.renderContent();
  }

  private setEnemyCount(count: number): void {
    this.enemyCount = count;
    this.enemyCountTouched = true;
    this.renderContent();
  }

  private setOpponentRank(rank: BotRank): void {
    this.opponentRank = rank;
    if (this.isChampionshipCup) this.championshipFormat = 'CUSTOM';
    this.renderContent();
  }

  private setDifficulty(difficulty: DifficultyLevel): void {
    this.difficulty = difficulty;
    this.renderContent();
  }

  private toggleTwoPlayer(): void {
    this.isTwoPlayer = !this.isTwoPlayer;
    if (this.isTwoPlayer && this.allyCount < 2) this.allyCount = 2;
    this.renderContent();
  }

  private launchMatch(): void {
    const rank = this.effectiveRank();
    const matchConfig: MatchConfig = {
      matchKind: this.matchKind,
      gameType: this.gameType,
      allyCount: this.allyCount,
      enemyCount: this.enemyCount,
      opponentRank: rank,
      aiLevel: BOT_RANK_LEVEL[rank],
      ...(this.matchKind === 'CHAMPIONSHIP'
        ? { championshipFormat: this.championshipFormat }
        : {}),
      round: 1,
      totalRounds:
        this.matchKind === 'CHAMPIONSHIP' && this.championshipFormat === 'CUP' ? 3 : 1,
    };
    if (this.gameType === 'ARENA') {
      this.scene.start(SCENES.ARENA, {
        difficulty: this.difficulty,
        isTwoPlayer: this.isTwoPlayer,
        matchConfig,
      });
    } else {
      this.scene.start(SCENES.SLOPE, {
        mode: 'RACE',
        difficulty: this.difficulty,
        isTwoPlayer: this.isTwoPlayer,
        botCount: matchConfig.enemyCount,
        matchConfig,
      });
    }
  }

  private choice(
    x: number,
    y: number,
    width: number,
    label: string,
    active: boolean,
    onClick: () => void,
    fontSize = 11,
    height = 32,
    muted = false
  ): void {
    this.content?.add(
      createCrispButton(this, {
        x,
        y,
        width,
        height,
        label,
        fontSize,
        fillColor: muted ? 0x0f172a : active ? 0x7c2d12 : 0x101a2c,
        borderColor: muted ? 0x475569 : active ? 0xfb923c : 0x38bdf8,
        textColor: muted ? '#94a3b8' : '#ffffff',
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
