import Phaser from 'phaser';
import { BOT_RANK_META } from '../ai';
import {
  ACHIEVEMENTS,
  DIFFICULTIES,
  GAME_HEIGHT,
  GAME_WIDTH,
  SCENES,
  getArmorById,
  getWeaponById,
  getWeaponTextureKey,
} from '../config';
import { soundEngine } from '../managers';
import { BotRank, DifficultyLevel, GameData, GameMode } from '../types';
import {
  fetchLeaderboardWithSource,
  LeaderboardEntry,
  submitScore,
} from '../../telemetry/leaderboard';
import {
  createCrispButton,
  createCrispText,
  openShareLevelModal,
  promptPlayerNameModal,
} from '../ui';
import { getMenuLanguage, menuText as t } from '../ui/menuLanguage';
import {
  formatTime,
  getCoinBank,
  getDailyBestTime,
  getDailyDateKey,
  getEndlessBestFloor,
  getPlayerName,
  setPlayerName,
  buildShareUrl,
  encodeCustomLevel,
} from '../utils';

export class ResultScene extends Phaser.Scene {
  private resultData!: GameData;
  private leaderboardText!: Phaser.GameObjects.Text;
  private leaderboardTitle!: Phaser.GameObjects.Text;
  private promptedForScore = false;
  private modalOpen = false;

  constructor() {
    super({ key: SCENES.RESULT });
  }

  init(data: GameData): void {
    this.resultData = data;
    this.resultData.difficulty ??= DifficultyLevel.NORMAL;
    this.resultData.mode ??= 'CLASSIC';
    this.resultData.finalTime ??= 0;
    this.resultData.won ??= false;
    this.modalOpen = false;
    this.promptedForScore = false;
  }

  create(): void {
    this.createBackground();
    this.createSummary();
    this.createActions();
    this.createRightPanel();
    this.playResultSound();
    void this.loadLeaderboard();
    this.input.keyboard?.on('keydown-ENTER', () => {
      if (this.resultData.canAdvanceRound && this.resultData.matchConfig) this.advanceRound();
      else this.retry();
    });
    this.input.keyboard?.on('keydown-R', () => this.retry());
  }

  private playResultSound(): void {
    const mode = this.resultData.mode;
    const isMatchOutcome =
      mode === 'PVP' || mode === 'RACE' || mode === 'SLOPE' || !!this.resultData.matchConfig;
    if (!isMatchOutcome) return;
    // Win/lose jingles already play in ArenaScene/SlopeScene at match end;
    // only the loot-chest fanfare for weapon/trophy unlocks plays here.
    if (this.resultData.lootReward?.unlockedWeapon || this.resultData.droppedAxe) {
      this.time.delayedCall(480, () => soundEngine.playLootChest());
    }
  }

  private allyTeamWon(): boolean | undefined {
    const label = this.resultData.teamResultLabel?.toUpperCase();
    if (!label) return undefined;
    const allyPhrase = label.includes('КОМАНДА ИГРОКА') || label.includes('ALLY TEAM');
    const enemyPhrase =
      label.includes('КОМАНДА ПРОТИВНИК') ||
      label.includes('КОМАНДА СОПЕРНИК') ||
      label.includes('ENEMY TEAM');
    const wonPhrase = label.includes('ПОБЕДИЛА') || label.includes('WON');
    if (!wonPhrase) return undefined;
    if (allyPhrase) return true;
    if (enemyPhrase) return false;
    return undefined;
  }

  private player2Won(): boolean {
    if (!this.resultData.isTwoPlayer) return false;
    const winner = this.resultData.winnerLabel?.toLowerCase() ?? '';
    return winner.includes('игрок 2') || winner.includes('player 2');
  }

  private isWinningResult(): boolean {
    const teamWon = this.allyTeamWon();
    if (teamWon !== undefined) return teamWon;
    return !!this.resultData.won || this.player2Won();
  }

  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    color = '#ffffff',
    font = 'Rubik'
  ): Phaser.GameObjects.Text {
    return createCrispText(this, x, y, value, {
      fontFamily: `${font}, Arial, sans-serif`,
      fontSize: `${size}px`,
      color,
      fontStyle: '700',
    });
  }

  private glass(x: number, y: number, width: number, height: number): Phaser.GameObjects.Graphics {
    const g = this.add.graphics();
    g.fillStyle(0x0b1220, 0.76).fillRoundedRect(x, y, width, height, 22);
    g.lineStyle(2, this.isWinningResult() ? 0x67e8f9 : 0xff5e1a, 0.3).strokeRoundedRect(
      x,
      y,
      width,
      height,
      22
    );
    return g;
  }

  private createBackground(): void {
    const g = this.add.graphics();
    g.fillGradientStyle(0x26101f, 0x180b19, 0x0b0612, 0x0b0612, 1).fillRect(
      0,
      0,
      GAME_WIDTH,
      GAME_HEIGHT
    );
    const celebratory = this.isWinningResult() || this.resultData.isNewRecord;
    this.add.particles(GAME_WIDTH / 2, celebratory ? 80 : GAME_HEIGHT + 20, 'particle_spark', {
      x: { min: -GAME_WIDTH / 2, max: GAME_WIDTH / 2 },
      y: celebratory ? { min: -50, max: 150 } : { min: -20, max: 30 },
      speedY: celebratory ? { min: 35, max: 130 } : { min: -45, max: -12 },
      speedX: { min: -35, max: 35 },
      scale: { start: celebratory ? 0.8 : 0.22, end: 0 },
      alpha: { start: 0.75, end: 0 },
      lifespan: celebratory ? 1900 : 4300,
      frequency: celebratory ? 90 : 150,
      tint: celebratory ? [0xffd166, 0x67e8f9] : 0xff7a29,
      blendMode: Phaser.BlendModes.ADD,
    });
  }

  private modeName(): string {
    if (this.resultData.mode === 'DAILY') return 'Забег дня';
    if (this.resultData.mode === 'ENDLESS') return 'Бесконечный';
    if (this.resultData.mode === 'SLOPE') return 'Побег по склону';
    if (this.resultData.mode === 'RACE') return 'Гонка по склону';
    if (this.resultData.mode === 'PVP')
      return this.resultData.arenaRobots
        ? `${t('robotArena', 'Арена роботов')} • 1 vs ${this.resultData.arenaRobots}`
        : 'PvP-арена';
    return DIFFICULTIES[this.resultData.difficulty].nameRu;
  }

  private matchKindBadge(): string {
    const config = this.resultData.matchConfig;
    if (!config) return '';
    if (config.matchKind === 'CHAMPIONSHIP') {
      return `🏆 ЧЕМПИОНАТ • РАУНД ${config.round ?? 1}/${config.totalRounds ?? 1}`;
    }
    return '🌐 СЕРВЕРНЫЙ МАТЧ';
  }

  private matchRankBadge(): { label: string; color: string } | null {
    const config = this.resultData.matchConfig;
    if (!config) return null;
    // Championship CUP stores the round-1 rank in opponentRank and derives
    // the fought rank from the round (Slope/Arena getEffectiveOpponentRank):
    // R1 NOOBS, R2 PROS, R3 CHAMPIONS — show the rank actually fought.
    let rank: BotRank | undefined = config.opponentRank;
    if (config.matchKind === 'CHAMPIONSHIP' && config.championshipFormat === 'CUP') {
      const round = config.round ?? 1;
      rank = round <= 1 ? 'NOOBS' : round === 2 ? 'PROS' : 'CHAMPIONS';
    }
    if (!rank) return null;
    const meta = BOT_RANK_META[rank];
    const isEnglish = getMenuLanguage() === 'en';
    return {
      label: `${meta.badge} ${isEnglish ? 'Lv.' : 'Ур.'}${meta.level} ${
        isEnglish ? meta.nameEn : meta.nameRu
      }`,
      color: meta.colorHex,
    };
  }

  private createSummary(): void {
    this.glass(34, 42, 548, 482);
    const winning = this.isWinningResult();
    let title = this.resultData.mode === 'PVP' ? 'ПОРАЖЕНИЕ • БЕЗ ЛУТА' : 'ПОРАЖЕНИЕ';
    let color = '#fb7185';
    if (this.resultData.mode === 'ENDLESS') {
      title = 'БЕСКОНЕЧНЫЙ ЗАБЕГ';
      color = '#d8b4fe';
    }
    if (winning) {
      title = 'ПОБЕДА!';
      color = '#4ade80';
    }
    if (this.resultData.isNewRecord) {
      title = 'НОВЫЙ РЕКОРД!';
      color = '#ffd166';
    }
    const heading = this.text(
      308,
      68,
      title,
      title.length > 14 ? 25 : 39,
      color,
      'Russo One'
    ).setOrigin(0.5, 0);
    this.tweens.add({ targets: heading, scale: 1.04, duration: 650, yoyo: true, repeat: -1 });
    this.text(
      308,
      126,
      this.resultData.mode === 'CUSTOM' && this.resultData.customLevel
        ? `${this.resultData.customLevel.name} • от ${this.resultData.customLevel.author}`
        : `${this.modeName()}${this.resultData.mode === 'CLASSIC' ? ' • Классика' : ''}`,
      15,
      '#94a3b8',
      'Russo One'
    ).setOrigin(0.5, 0);

    let detailsY = 148;
    const badge = this.matchKindBadge();
    if (badge) {
      this.text(308, detailsY, badge, 13, '#ffd166', 'Russo One').setOrigin(0.5, 0);
      detailsY += 20;
    }
    const aiBadge = this.matchRankBadge();
    if (aiBadge) {
      this.text(308, detailsY, aiBadge.label, 13, aiBadge.color, 'Russo One').setOrigin(0.5, 0);
      detailsY += 20;
    }
    if (this.resultData.teamResultLabel) {
      this.text(308, detailsY, this.resultData.teamResultLabel, 16, winning ? '#4ade80' : '#fb7185', 'Russo One').setOrigin(
        0.5,
        0
      );
      detailsY += 24;
    }
    const hasMatchDetails = detailsY > 148;
    const rowsStartY = hasMatchDetails ? detailsY + 6 : 168;
    const rowGap = aiBadge ? 33 : hasMatchDetails ? 36 : 44;

    const rows: Array<[string, string, string]> = [
      ['Время', formatTime(this.resultData.finalTime ?? 0, true), '#67e8f9'],
      ['Этаж', `${this.resultData.maxFloor ?? 1}`, '#fff7ed'],
      [
        'Монеты',
        `+${this.resultData.coinsCollected ?? 0}  бонус +${this.resultData.comboBonusCoins ?? 0}`,
        '#ffd166',
      ],
      ['Макс. комбо', `x${this.resultData.maxCombo ?? 0}`, '#f0abfc'],
      ['Зомби побеждено', `${this.resultData.zombiesDefeated ?? 0}`, '#86efac'],
      ['Банк', `🪙 ${getCoinBank()}`, '#ffd166'],
    ];
    rows.forEach(([label, value, rowColor], index) => {
      const y = rowsStartY + index * rowGap;
      this.text(78, y, label, 15, '#94a3b8');
      this.text(520, y - 4, value, 20, rowColor, 'JetBrains Mono').setOrigin(1, 0);
    });

    const unlocked = this.resultData.newlyUnlockedAchievements ?? [];
    if (unlocked.length) {
      this.text(78, 417, 'ДОСТИЖЕНИЯ:', 13, '#4ade80', 'Russo One');
      unlocked.forEach((id, index) => {
        const achievement = ACHIEVEMENTS.find((item) => item.id === id);
        if (!achievement) return;
        const badge = this.text(
          78 + index * 190,
          445,
          `${achievement.icon} ${achievement.nameRu}  +${achievement.rewardCoins}🪙`,
          12,
          '#fde68a'
        );
        this.tweens.add({ targets: badge, alpha: 0.55, duration: 520, yoyo: true, repeat: -1 });
      });
    }
  }

  private createActions(): void {
    const editor =
      this.resultData.mode === 'CUSTOM' &&
      this.resultData.returnToEditor &&
      this.resultData.customLevel;
    const goToLobby =
      !editor &&
      (this.resultData.mode === 'RACE' || this.resultData.mode === 'PVP' || !!this.resultData.matchConfig);
    const secondaryLabel = editor ? 'В РЕДАКТОР' : goToLobby ? 'В ЛОББИ' : 'МАГАЗИН';
    const secondaryAction = (): void => {
      if (editor) {
        this.scene.start(SCENES.EDITOR, { level: this.resultData.customLevel });
      } else if (goToLobby) {
        this.scene.start(SCENES.LOBBY, {
          preset: this.resultData.matchConfig?.matchKind ?? 'SERVER',
          matchType: this.resultData.mode === 'PVP' ? 'PVP' : 'RACE',
          difficulty: this.resultData.difficulty,
          isTwoPlayer: this.resultData.isTwoPlayer,
          matchConfig: this.resultData.matchConfig
            ? { ...this.resultData.matchConfig, round: 1 }
            : undefined,
        });
      } else {
        this.scene.start(SCENES.SHOP);
      }
    };
    const canAdvance = !!(this.resultData.canAdvanceRound && this.resultData.matchConfig);
    const actions: Array<{
      label: string;
      x: number;
      width: number;
      fontSize: number;
      fillColor?: number;
      hoverFillColor?: number;
      borderColor?: number;
      textColor?: string;
      onClick: () => void;
    }> = canAdvance
      ? [
          {
            label: t('nextRound', 'СЛЕДУЮЩИЙ РАУНД →'),
            x: 144,
            width: 168,
            fontSize: 11,
            fillColor: 0x166534,
            hoverFillColor: 0x15803d,
            borderColor: 0xffd166,
            textColor: '#fef9c3',
            onClick: () => this.advanceRound(),
          },
          { label: 'ЗАНОВО', x: 289, width: 106, fontSize: 13, onClick: () => this.retry() },
          { label: secondaryLabel, x: 403, width: 106, fontSize: 13, onClick: secondaryAction },
          { label: 'МЕНЮ', x: 517, width: 106, fontSize: 13, onClick: () => this.scene.start(SCENES.MENU) },
        ]
      : [
          { label: 'ЗАНОВО', x: 132, width: 136, fontSize: 15, onClick: () => this.retry() },
          {
            label: secondaryLabel,
            x: 308,
            width: secondaryLabel === 'В РЕДАКТОР' ? 158 : 136,
            fontSize: 15,
            onClick: secondaryAction,
          },
          { label: 'МЕНЮ', x: 484, width: 136, fontSize: 15, onClick: () => this.scene.start(SCENES.MENU) },
        ];
    actions.forEach((action) => {
      this.add.existing(
        createCrispButton(this, {
          x: action.x,
          y: 485,
          width: action.width,
          height: 42,
          label: action.label,
          fontSize: action.fontSize,
          fillColor: action.fillColor,
          hoverFillColor: action.hoverFillColor,
          borderColor: action.borderColor,
          textColor: action.textColor,
          onClick: action.onClick,
        })
      );
    });
  }

  private createRightPanel(): void {
    this.glass(610, 92, 314, 420);
    const title = this.resultData.mode === 'CLASSIC' ? 'ТОП 10' : 'РЕКОРДЫ';
    this.leaderboardTitle = this.text(767, 116, title, 23, '#ffd166', 'Russo One').setOrigin(
      0.5,
      0
    );
    this.leaderboardText = this.text(634, 164, 'Загрузка...', 14, '#cbd5e1', 'JetBrains Mono');
  }

  private async loadLeaderboard(): Promise<void> {
    if (this.resultData.mode === 'DAILY') {
      const best = getDailyBestTime(getDailyDateKey());
      this.leaderboardText.setText(
        `Забег дня\n\nЛучшее время сегодня:\n${best ? formatTime(best, true) : '--:--'}`
      );
      return;
    }
    if (this.resultData.mode === 'ENDLESS') {
      this.leaderboardText.setText(
        `Бесконечный режим\n\nЛучший этаж:\n${getEndlessBestFloor()}\n\nТекущий этаж:\n${this.resultData.maxFloor ?? 1}`
      );
      return;
    }
    if (this.resultData.mode === 'CUSTOM') {
      const level = this.resultData.customLevel;
      this.leaderboardTitle.setText('СВОЙ УРОВЕНЬ');
      this.leaderboardText.setText(
        level
          ? `${level.name}
от ${level.author}

${level.targetFloors} этажей • ♥${level.hearts}
Лава ${level.lavaSpeed}`
          : 'Пользовательский уровень'
      );
      if (level)
        this.add.existing(
          createCrispButton(this, {
            x: 767,
            y: 454,
            width: 150,
            height: 34,
            label: '🔗 ПОДЕЛИТЬСЯ',
            fontSize: 11,
            onClick: () => void openShareLevelModal(buildShareUrl(level), encodeCustomLevel(level)),
          })
        );
      return;
    }
    if (
      this.resultData.mode === 'SLOPE' ||
      this.resultData.mode === 'RACE' ||
      this.resultData.mode === 'PVP'
    ) {
      this.leaderboardTitle.setText(
        this.resultData.mode === 'RACE'
          ? 'ИТОГИ ГОНКИ'
          : this.resultData.mode === 'PVP'
            ? 'СУНДУК ЛУТА'
            : 'СКЛОН'
      );
      const reward = this.resultData.lootReward;
      this.leaderboardText.setText(
        [
          `Победитель: ${this.resultData.winnerLabel ?? '—'}`,
          ...(this.resultData.arenaRobots && !this.resultData.matchConfig
            ? [`${t('robotArena', 'Арена роботов')}: 1 vs ${this.resultData.arenaRobots}`]
            : [`Место: ${this.resultData.matchPlacement ?? 1}/${this.resultData.matchPlayers ?? 1}`]),
          reward
            ? `
${reward.headlineRu}
+${reward.coins} 🪙`
            : '',
          reward?.unlockedArmor ? `Броня: ${getArmorById(reward.unlockedArmor).nameRu}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      );
      let nextY = 164 + this.leaderboardText.height + 14;
      nextY = this.renderLootWeapon(nextY);
      this.renderSeriesStandings(nextY + 4);
      return;
    }
    const result = await fetchLeaderboardWithSource(this.resultData.difficulty, 10);
    if (!this.scene.isActive()) return;
    this.leaderboardTitle.setText(result.source === 'remote' ? 'ТОП 10' : 'ТОП 10 • ЛОКАЛЬНО');
    this.renderLeaderboard(result.entries);
    const finalTime = this.resultData.finalTime ?? 0;
    const qualifies =
      this.resultData.won &&
      this.resultData.mode === 'CLASSIC' &&
      finalTime > 0 &&
      (result.entries.length < 10 || finalTime < result.entries[result.entries.length - 1].timeMs);
    if (qualifies && !this.promptedForScore) {
      this.promptedForScore = true;
      void this.promptAndSubmit();
    }
  }

  private renderLootWeapon(startY: number): number {
    const weaponId = this.resultData.lootReward?.unlockedWeapon ?? this.resultData.droppedAxe;
    if (!weaponId || weaponId === 'none') return startY;
    const weapon = getWeaponById(weaponId);
    // getWeaponById falls back to 'none' for unknown ids: render nothing
    // rather than a bogus name and a missing-texture image.
    if (weapon.id === 'none') return startY;
    const isTrophy = !!weapon.trophyOnly;
    if (isTrophy) {
      const highlight = this.add.graphics();
      highlight.fillStyle(0x3b0764, 0.55).fillRoundedRect(626, startY - 4, 286, 46, 12);
      highlight.lineStyle(2, 0xe9d5ff, 0.85).strokeRoundedRect(626, startY - 4, 286, 46, 12);
    }
    const textureKey = getWeaponTextureKey(weaponId);
    if (textureKey && this.textures.exists(textureKey))
      this.add.image(650, startY + 19, textureKey).setScale(1.5);
    const nameColor = isTrophy ? '#e9d5ff' : '#c084fc';
    this.text(682, startY, `${isTrophy ? '🏆 ' : ''}${weapon.nameRu}`, 15, nameColor, 'Russo One');
    const detail = isTrophy
      ? `МИФИЧЕСКИЙ ТРОФЕЙ${weapon.rarityRu ? ` • ${weapon.rarityRu}` : ''}${
          weapon.knockbackLevel ? ` • Отбрасывание ${weapon.knockbackLevel}` : ''
        }`
      : weaponId === this.resultData.droppedAxe
        ? 'РЕДКИЙ ДРОП!'
        : (weapon.rarityRu ?? '');
    if (detail) this.text(682, startY + 22, detail, 11, isTrophy ? '#fbbf24' : '#94a3b8');
    return startY + 52;
  }

  private renderSeriesStandings(startY: number): void {
    const standings = this.resultData.seriesStandings;
    if (!standings?.length) return;
    const sorted = [...standings].sort((a, b) => b.points - a.points);
    this.text(634, startY, '🏆 ОБЩИЙ ЗАЧЁТ СЕРИИ', 15, '#ffd166', 'Russo One');
    const firstRowY = startY + 26;
    const maxRows = Math.max(0, Math.floor((500 - firstRowY) / 18));
    const medals = ['🥇', '🥈', '🥉'];
    sorted.slice(0, Math.min(sorted.length, maxRows)).forEach((standing, index) => {
      const isAlly = standing.team === 'ALLY';
      const prefix = medals[index] ?? `${index + 1}.`;
      this.text(
        634,
        firstRowY + index * 18,
        `${isAlly ? '🟢' : '🔴'} ${prefix} ${standing.isPlayer ? '⭐ ' : ''}${standing.name} — ${standing.points} оч.`,
        12,
        isAlly ? '#7dd3fc' : '#fb923c',
        'JetBrains Mono'
      );
    });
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

  private async promptAndSubmit(): Promise<void> {
    this.modalOpen = true;
    const name = await promptPlayerNameModal(getPlayerName());
    this.modalOpen = false;
    if (!name || !this.scene.isActive()) return;
    setPlayerName(name);
    const submitted = await submitScore(
      name,
      this.resultData.finalTime ?? 0,
      this.resultData.difficulty
    );
    if (submitted) {
      soundEngine.playUiClick();
      void this.loadLeaderboard();
    }
  }

  private advanceRound(): void {
    if (this.modalOpen) return;
    const config = this.resultData.matchConfig;
    if (!config) return;
    const nextConfig = { ...config, round: (config.round ?? 1) + 1 };
    if (config.gameType === 'ARENA' || (!config.gameType && this.resultData.mode === 'PVP')) {
      this.scene.start(SCENES.ARENA, {
        difficulty: this.resultData.difficulty,
        isTwoPlayer: this.resultData.isTwoPlayer,
        matchConfig: nextConfig,
        seriesStandings: this.resultData.seriesStandings,
      });
      return;
    }
    this.scene.start(SCENES.SLOPE, {
      mode: 'RACE',
      difficulty: this.resultData.difficulty,
      isTwoPlayer: this.resultData.isTwoPlayer,
      botCount: nextConfig.enemyCount,
      matchConfig: nextConfig,
      seriesStandings: this.resultData.seriesStandings,
    });
  }

  private retry(): void {
    if (this.modalOpen) return;
    const resetConfig = this.resultData.matchConfig
      ? { ...this.resultData.matchConfig, round: 1 }
      : undefined;
    if (this.resultData.mode === 'PVP') {
      this.scene.start(SCENES.ARENA, {
        difficulty: this.resultData.difficulty,
        isTwoPlayer: this.resultData.isTwoPlayer,
        ...(resetConfig ? { matchConfig: resetConfig } : { arenaRobots: this.resultData.arenaRobots }),
      });
      return;
    }
    if (this.resultData.mode === 'SLOPE' || this.resultData.mode === 'RACE') {
      this.scene.start(SCENES.SLOPE, {
        difficulty: this.resultData.difficulty,
        mode: this.resultData.mode,
        isTwoPlayer: this.resultData.isTwoPlayer,
        botCount: resetConfig
          ? resetConfig.enemyCount
          : Math.max(
              0,
              (this.resultData.matchPlayers ?? 1) - 1 - (this.resultData.isTwoPlayer ? 1 : 0)
            ),
        matchConfig: resetConfig,
      });
      return;
    }
    this.scene.start(SCENES.GAME, {
      difficulty: this.resultData.difficulty,
      mode: this.resultData.mode as GameMode,
      customLevel: this.resultData.customLevel,
      returnToEditor: this.resultData.returnToEditor,
    });
  }
}
