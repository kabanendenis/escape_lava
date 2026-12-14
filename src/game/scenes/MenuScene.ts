import Phaser from 'phaser';
import { BOT_RANK_LEVEL, BOT_RANK_META } from '../ai';
import {
  DIFFICULTIES,
  GAME_HEIGHT,
  GAME_WIDTH,
  SCENES,
  getArmorById,
  getSkinById,
  getWeaponById,
} from '../config';
import { soundEngine } from '../managers';
import { CustomLevelData, DifficultyLevel, GameMode, MatchConfig } from '../types';
import { fetchLeaderboardWithSource, LeaderboardEntry } from '../../telemetry/leaderboard';
import {
  createCrispButton,
  createCrispText,
  openShareLevelModal,
  promptImportLevelModal,
} from '../ui';
import { cycleMenuLanguage, getMenuLanguage, menuText as t } from '../ui/menuLanguage';
import { isSubwayRunnerOpen, openSubwayRunner25D } from '../../runner25d';
import {
  BUILTIN_CUSTOM_LEVELS,
  buildShareUrl,
  decodeCustomLevel,
  encodeCustomLevel,
  formatTime,
  getCoinBank,
  getCustomLevels,
  getEndlessBestFloor,
  getHighScore,
  getSelectedArmor,
  getSelectedSkin,
  getSelectedWeapon,
  getSharedLevelFromUrl,
  saveCustomLevel,
  deleteCustomLevel,
} from '../utils';

let sharedLevelHandled = false;
let subwayDeepLinkHandled = false;

const englishSkinNames: Record<string, string> = {
  cyber: 'Cyber Runner',
  magma: 'Magma Knight',
  ninja: 'Neon Ninja',
  astro_cat: 'Astro Cat',
  skeleton: 'Retro Skeleton',
  phoenix: 'Phoenix',
};

const englishArmorNames: Record<string, string> = {
  none: 'No armor',
  paper: 'Paper armor',
  copper: 'Copper armor',
  iron: 'Iron armor',
  mithril: 'Mithril armor',
  obsidian: 'Obsidian armor',
};

const englishWeaponNames: Record<string, string> = {
  none: 'No weapon',
  copper: 'Copper sword',
  iron: 'Iron sword',
  mithril: 'Mithril sword',
  obsidian: 'Obsidian sword',
  axe_copper: 'Copper axe',
  axe_iron: 'Iron axe',
  axe_mithril: 'Mithril axe',
  axe_obsidian: 'Obsidian axe',
};

export class MenuScene extends Phaser.Scene {
  private mode: GameMode = 'CLASSIC';
  private difficulty = DifficultyLevel.NORMAL;
  private content?: Phaser.GameObjects.Container;
  private leaderboardText!: Phaser.GameObjects.Text;
  private leaderboardTitle!: Phaser.GameObjects.Text;
  private leaderboardRequest = 0;
  private bankText!: Phaser.GameObjects.Text;
  private sfxButton!: Phaser.GameObjects.Container;
  private musicButton!: Phaser.GameObjects.Container;
  private customPage = 0;
  private sharedLevel: CustomLevelData | null = null;
  private difficultyIndex = 2;

  constructor() {
    super({ key: SCENES.MENU });
  }

  create(): void {
    document.documentElement.lang = getMenuLanguage();
    this.cameras.main.setBackgroundColor(0x120811);
    this.createBackdrop();
    this.detectSharedLevel();
    this.createHeader();
    this.createTabs();
    this.createHeroAndCta();
    this.createLeaderboardPanel();
    this.refreshContent();
    this.setupKeyboard();
    this.detectSubwayDeepLink();
  }

  private detectSubwayDeepLink(): void {
    if (subwayDeepLinkHandled) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'subway25d') {
      subwayDeepLinkHandled = true;
      window.history.replaceState({}, '', window.location.pathname);
      this.launchSubway25D();
    }
  }

  private launchSubway25D(): void {
    soundEngine.stopMusic();
    openSubwayRunner25D(() => {
      if (this.scene.isActive()) {
        this.scene.restart();
      }
    });
  }

  private createBackdrop(): void {
    for (let i = 0; i < 24; i++) {
      const ember = this.add.circle(
        Phaser.Math.Between(0, GAME_WIDTH),
        Phaser.Math.Between(0, GAME_HEIGHT),
        Phaser.Math.Between(1, 3),
        0xff8a2a,
        0.25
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
    const shared = getSharedLevelFromUrl();
    if (!shared || sharedLevelHandled) return;
    sharedLevelHandled = true;
    window.history.replaceState({}, '', window.location.pathname);
    this.sharedLevel = shared;
    saveCustomLevel(shared);
    this.mode = 'CUSTOM';
  }

  private createHeader(): void {
    createCrispText(this, 42, 22, 'ESCAPE LAVA', {
      fontFamily: 'Russo One, Arial',
      fontSize: '38px',
      color: '#fff7ed',
    });
    createCrispText(this, 307, 27, '3.3', { fontSize: '17px', color: '#67e8f9' });
    const languageButton = createCrispButton(this, {
      x: 576,
      y: 34,
      width: 46,
      height: 34,
      label: getMenuLanguage().toUpperCase(),
      fontSize: 13,
      onClick: () => {
        cycleMenuLanguage();
        this.scene.restart();
      },
    });
    this.add.existing(languageButton);
    const bankButton = createCrispButton(this, {
      x: 704,
      y: 34,
      width: 166,
      height: 36,
      label: `🪙 ${getCoinBank()} • ${t('shop', 'Магазин')}`,
      fontSize: 14,
      onClick: () => this.scene.start(SCENES.SHOP),
    });
    this.add.existing(bankButton);
    this.bankText = bankButton.list.find(
      (child) => child instanceof Phaser.GameObjects.Text
    ) as Phaser.GameObjects.Text;
    this.sfxButton = createCrispButton(this, {
      x: 824,
      y: 34,
      width: 34,
      height: 34,
      label: soundEngine.isSoundMuted() ? '🔇' : '🔊',
      fontSize: 15,
      onClick: () => this.toggleSound(),
    });
    this.musicButton = createCrispButton(this, {
      x: 866,
      y: 34,
      width: 34,
      height: 34,
      label: soundEngine.isMusicMuted() ? '✕' : '♪',
      fontSize: 15,
      onClick: () => this.toggleMusic(),
    });
    this.add.existing(this.sfxButton);
    this.add.existing(this.musicButton);
  }

  private setButtonLabel(button: Phaser.GameObjects.Container, label: string): void {
    (
      button.list.find(
        (child) => child instanceof Phaser.GameObjects.Text
      ) as Phaser.GameObjects.Text
    ).setText(label);
  }

  private toggleSound(): void {
    soundEngine.setSoundMuted(!soundEngine.isSoundMuted());
    this.setButtonLabel(this.sfxButton, soundEngine.isSoundMuted() ? '🔇' : '🔊');
  }

  private toggleMusic(): void {
    soundEngine.setMusicMuted(!soundEngine.isMusicMuted());
    if (!soundEngine.isMusicMuted()) soundEngine.startMusic();
    this.setButtonLabel(this.musicButton, soundEngine.isMusicMuted() ? '✕' : '♪');
  }

  private createTabs(): void {
    const tabs: Array<[GameMode, string]> = [
      ['CLASSIC', t('tower', 'БАШНЯ')],
      ['SLOPE', t('slope', 'СКЛОН')],
      ['RACE', t('server', 'СЕРВЕР')],
      ['DAILY', t('dailyEndless', 'ДЕНЬ/БЕСК.')],
      ['CUSTOM', t('custom', 'СВОИ')],
    ];
    tabs.forEach(([mode, label], index) => {
      const button = createCrispButton(this, {
        x: 92 + index * 112,
        y: 86,
        width: 104,
        height: 34,
        label,
        fontSize: 12,
        fillColor: this.mode === mode ? 0x7c2d12 : 0x101a2c,
        borderColor: this.mode === mode ? 0xfb923c : 0x38bdf8,
        onClick: () => {
          this.mode = mode;
          this.scene.restart();
        },
      });
      this.add.existing(button);
    });
  }

  private refreshContent(): void {
    void this.loadLeaderboard();
    this.content?.destroy(true);
    this.content = this.add.container(0, 0);
    if (this.mode === 'CLASSIC') this.renderClassic();
    else if (this.mode === 'CUSTOM') this.renderCustomLevels();
    else if (this.mode === 'SLOPE') this.renderSlopeMode();
    else if (this.mode === 'RACE') this.renderServerMode();
    else this.renderModeSummary();
  }

  private renderClassic(): void {
    const levels = Object.values(DifficultyLevel);
    levels.forEach((difficulty, index) => {
      const cfg = DIFFICULTIES[difficulty];
      const col = index % 2,
        row = Math.floor(index / 2);
      const x = 172 + col * 274,
        y = 150 + row * 70;
      const selected = difficulty === this.difficulty;
      const extreme = difficulty === DifficultyLevel.EXTREME;
      const card = this.add.container(x, y);
      const bg = this.add.graphics();
      bg.fillStyle(selected ? 0x3b1720 : 0x101a2c, 0.9).fillRoundedRect(-131, -30, 262, 60, 13);
      bg.lineStyle(
        2,
        extreme ? 0xff1744 : selected ? 0xfb923c : 0x38bdf8,
        extreme ? 0.9 : selected ? 0.75 : 0.25
      ).strokeRoundedRect(-131, -30, 262, 60, 13);
      const title = createCrispText(
        this,
        -118,
        -21,
        getMenuLanguage() === 'en' ? cfg.name : cfg.nameRu,
        {
          fontSize: '16px',
          color: extreme ? '#fecdd3' : '#fff7ed',
        }
      );
      const best = getHighScore(difficulty);
      const stats = createCrispText(
        this,
        -118,
        4,
        `♥${cfg.hearts} • ${cfg.targetFloors} ${t('floors', 'эт.')} • 🧟${Math.round(cfg.zombie.spawnChance * 100)}%  ${best ? formatTime(best.time) : '—'}`,
        { fontSize: '11px', color: '#bae6fd', fontFamily: 'Rubik, Arial' }
      );
      const zone = this.add.zone(0, 0, 262, 60).setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => card.setScale(1.025));
      zone.on('pointerout', () => card.setScale(1));
      zone.on('pointerdown', () => {
        this.difficulty = difficulty;
        this.difficultyIndex = index;
        soundEngine.playUiClick();
        this.refreshContent();
      });
      card.add([bg, title, stats, zone]);
      this.content?.add(card);
    });
  }

  private renderModeSummary(): void {
    this.summaryCard(
      70,
      132,
      220,
      150,
      t('dailyRun', 'ЗАБЕГ ДНЯ'),
      t('dailyDescription', 'Одинаковая башня сегодня'),
      () => this.scene.start(SCENES.GAME, { difficulty: this.difficulty, mode: 'DAILY' })
    );
    this.summaryCard(
      340,
      132,
      220,
      150,
      t('endless', 'БЕСКОНЕЧНЫЙ'),
      `${t('bestFloor', 'Рекорд:')} ${getEndlessBestFloor()} ${t('floors', 'этаж')}`,
      () => this.scene.start(SCENES.GAME, { difficulty: this.difficulty, mode: 'ENDLESS' })
    );
  }

  private renderSlopeMode(): void {
    this.summaryCard(
      70,
      132,
      490,
      92,
      t('slopeTitle', 'ПОБЕГ ПО СКЛОНУ 2.5D'),
      t('slopeDescription', 'Волна лавы гонится слева • убегай вправо вниз!'),
      () => this.scene.start(SCENES.SLOPE, { difficulty: this.difficulty, mode: 'SLOPE' })
    );
    Object.values(DifficultyLevel).forEach((difficulty, index) => {
      const x = 108 + index * 76;
      const button = createCrispButton(this, {
        x,
        y: 270,
        width: 68,
        height: 30,
        label: (getMenuLanguage() === 'en'
          ? ['V. Easy', 'Easy', 'Normal', 'Hard', 'Hardcore', 'Extreme']
          : ['Оч.лёгк', 'Лёгкий', 'Норм', 'Сложный', 'Хардкор', 'Экстрим'])[index],
        fontSize: 9,
        fillColor: this.difficulty === difficulty ? 0x7c2d12 : 0x101a2c,
        onClick: () => {
          this.difficulty = difficulty;
          this.refreshContent();
        },
      });
      this.content?.add(button);
    });
    this.content?.add(
      createCrispText(
        this,
        84,
        308,
        `${t('distance', 'Дистанция:')} ${DIFFICULTIES[this.difficulty].targetFloors >= 100 ? t('epic', 'эпическая') : t('quick', 'быстрая')} • ${t('slopeWarning', 'лава и зомби ждут!')}`,
        { fontSize: '12px', color: '#bae6fd' }
      )
    );
    this.content?.add(
      createCrispButton(this, {
        x: 315,
        y: 365,
        width: 310,
        height: 40,
        label:
          getMenuLanguage() === 'en'
            ? '🔥 PLAY 2.5D SUBWAY MODE'
            : '🔥 ИГРАТЬ В 2.5D SUBWAY РЕЖИМ',
        fontSize: 13,
        fillColor: 0x0f2d4a,
        hoverFillColor: 0x164e63,
        borderColor: 0x67e8f9,
        onClick: () => this.launchSubway25D(),
      })
    );
  }

  private renderServerMode(): void {
    const openServerLobby = (): void => {
      this.scene.start(SCENES.LOBBY, {
        preset: 'SERVER',
        difficulty: this.difficulty,
        matchType: 'PVP',
      });
    };
    const openChampionshipLobby = (): void => {
      this.scene.start(SCENES.LOBBY, {
        preset: 'CHAMPIONSHIP',
        difficulty: this.difficulty,
        matchType: 'PVP',
      });
    };
    this.summaryCard(
      70,
      132,
      220,
      118,
      t('server', '🌐 СЕРВЕР'),
      '⚔ Арена 75–150 🪙 • 1v4: 900 🪙\n🏁 Гонка 45–100 🪙\n🤖 ИИ: 5 уровней — Нубы→Легенды',
      openServerLobby
    );
    this.summaryCard(
      340,
      132,
      220,
      118,
      t('championship', '🏆 ЧЕМПИОНАТ'),
      '⚔ Арена: 100–3000 🪙 + 🏆 Мифический топор\n🏁 Гонка: 200–1000 🪙 + 🏆 Мифический топор',
      openChampionshipLobby
    );
    this.content?.add(
      createCrispButton(this, {
        x: 180,
        y: 282,
        width: 220,
        height: 46,
        label: t('serverMatch', '🌐 СЕРВЕРНЫЙ МАТЧ'),
        fontSize: 14,
        fillColor: 0x0f2d4a,
        hoverFillColor: 0x164e63,
        borderColor: 0x38bdf8,
        onClick: openServerLobby,
      })
    );
    this.content?.add(
      createCrispButton(this, {
        x: 450,
        y: 282,
        width: 220,
        height: 46,
        label: t('championship', '🏆 ЧЕМПИОНАТ'),
        fontSize: 15,
        fillColor: 0x7c2d12,
        hoverFillColor: 0x9a3412,
        borderColor: 0xffd166,
        onClick: openChampionshipLobby,
      })
    );
    const arena1v4Config: MatchConfig = {
      matchKind: 'SERVER',
      gameType: 'ARENA',
      allyCount: 1,
      enemyCount: 4,
      opponentRank: 'PROS',
      aiLevel: BOT_RANK_LEVEL.PROS,
      round: 1,
      totalRounds: 1,
    };
    const championshipRaceConfig: MatchConfig = {
      matchKind: 'CHAMPIONSHIP',
      gameType: 'RACE',
      allyCount: 1,
      enemyCount: 3,
      opponentRank: 'NOOBS',
      aiLevel: BOT_RANK_LEVEL.NOOBS,
      championshipFormat: 'CUP',
      round: 1,
      totalRounds: 3,
    };
    const legendsConfig: MatchConfig = {
      matchKind: 'CHAMPIONSHIP',
      gameType: 'ARENA',
      allyCount: 1,
      enemyCount: 1,
      opponentRank: 'LEGENDS',
      aiLevel: BOT_RANK_LEVEL.LEGENDS,
      championshipFormat: 'CUSTOM',
      round: 1,
      totalRounds: 1,
    };
    this.content?.add(
      createCrispButton(this, {
        x: 180,
        y: 336,
        width: 220,
        height: 36,
        label: '⚔ 1 vs 4 АРЕНА',
        fontSize: 12,
        onClick: () =>
          this.scene.start(SCENES.LOBBY, {
            preset: 'SERVER',
            difficulty: DifficultyLevel.EXTREME,
            matchType: 'PVP',
            matchConfig: arena1v4Config,
          }),
      })
    );
    this.content?.add(
      createCrispButton(this, {
        x: 450,
        y: 336,
        width: 220,
        height: 36,
        label: '🏁 ГОНКА ЧЕМПИОНАТА',
        fontSize: 12,
        onClick: () =>
          this.scene.start(SCENES.LOBBY, {
            preset: 'CHAMPIONSHIP',
            difficulty: this.difficulty,
            matchType: 'RACE',
            matchConfig: championshipRaceConfig,
          }),
      })
    );
    this.content?.add(
      createCrispButton(this, {
        x: 315,
        y: 382,
        width: 490,
        height: 36,
        label: `🔥 БОЙ С ЛЕГЕНДАМИ • ИИ УР.${BOT_RANK_LEVEL.LEGENDS}`,
        fontSize: 13,
        fillColor: 0x450a0a,
        hoverFillColor: 0x7f1d1d,
        borderColor: BOT_RANK_META.LEGENDS.colorNum,
        onClick: () =>
          this.scene.start(SCENES.LOBBY, {
            preset: 'CHAMPIONSHIP',
            difficulty: this.difficulty,
            matchType: 'PVP',
            matchConfig: legendsConfig,
          }),
      })
    );
  }

  private summaryCard(
    x: number,
    y: number,
    width: number,
    height: number,
    title: string,
    subtitle: string,
    onClick: () => void
  ): void {
    const g = this.add.graphics();
    g.fillStyle(0x101a2c, 0.9).fillRoundedRect(x, y, width, height, 16);
    g.lineStyle(2, 0x38bdf8, 0.28).strokeRoundedRect(x, y, width, height, 16);
    this.content?.add(g);
    this.content?.add(
      createCrispText(this, x + 18, y + 18, title, { fontSize: '17px', color: '#fff7ed' })
    );
    this.content?.add(
      createCrispText(this, x + 18, y + 52, subtitle, {
        fontSize: '11px',
        color: '#bae6fd',
        wordWrap: { width: width - 34 },
      })
    );
    const zone = this.add
      .zone(x + width / 2, y + height / 2, width, height)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerdown', onClick);
    this.content?.add(zone);
  }

  private allCustomLevels(): CustomLevelData[] {
    return [...getCustomLevels(), ...BUILTIN_CUSTOM_LEVELS];
  }

  private renderCustomLevels(): void {
    const create = createCrispButton(this, {
      x: 145,
      y: 132,
      width: 190,
      height: 34,
      label: t('createLevel', '+ СОЗДАТЬ УРОВЕНЬ'),
      fontSize: 12,
      onClick: () => this.scene.start(SCENES.EDITOR),
    });
    const imp = createCrispButton(this, {
      x: 360,
      y: 132,
      width: 210,
      height: 34,
      label: t('importLevel', '📥 ВСТАВИТЬ КОД / ССЫЛКУ'),
      fontSize: 12,
      onClick: () => void this.importLevel(),
    });
    this.content?.add(create);
    this.content?.add(imp);
    if (this.sharedLevel)
      this.content?.add(
        createCrispText(this, 55, 160, t('sharedLevel', 'ПОЛУЧЕН УРОВЕНЬ ОТ ДРУГА!'), {
          fontSize: '13px',
          color: '#86efac',
        })
      );
    const levels = this.allCustomLevels();
    const pages = Math.max(1, Math.ceil(levels.length / 3));
    this.customPage = Phaser.Math.Clamp(this.customPage, 0, pages - 1);
    levels
      .slice(this.customPage * 3, this.customPage * 3 + 3)
      .forEach((level, index) => this.renderLevelCard(level, 56, 174 + index * 72));
    if (pages > 1) {
      this.content?.add(
        createCrispButton(this, {
          x: 460,
          y: 396,
          width: 36,
          height: 30,
          label: '◀',
          onClick: () => {
            this.customPage = (this.customPage + pages - 1) % pages;
            this.refreshContent();
          },
        })
      );
      this.content?.add(
        createCrispText(this, 494, 388, `${this.customPage + 1}/${pages}`, {
          fontSize: '14px',
          color: '#fff7ed',
        })
      );
      this.content?.add(
        createCrispButton(this, {
          x: 545,
          y: 396,
          width: 36,
          height: 30,
          label: '▶',
          onClick: () => {
            this.customPage = (this.customPage + 1) % pages;
            this.refreshContent();
          },
        })
      );
    }
  }

  private renderLevelCard(level: CustomLevelData, x: number, y: number): void {
    const box = this.add.graphics();
    const highlight = this.sharedLevel?.id === level.id;
    box.fillStyle(highlight ? 0x17351f : 0x101a2c, 0.9).fillRoundedRect(x, y, 532, 62, 13);
    box
      .lineStyle(2, highlight ? 0x4ade80 : 0x38bdf8, highlight ? 0.75 : 0.24)
      .strokeRoundedRect(x, y, 532, 62, 13);
    this.content?.add(box);
    this.content?.add(
      createCrispText(this, x + 14, y + 9, level.name, { fontSize: '16px', color: '#fff7ed' })
    );
    this.content?.add(
      createCrispText(
        this,
        x + 14,
        y + 35,
        `${t('by', 'от')} ${level.author} • ${level.targetFloors} ${t('floors', 'эт.')} • ♥${level.hearts} • ${t('lava', 'лава')} ${level.lavaSpeed}`,
        { fontSize: '11px', color: '#bae6fd', fontFamily: 'Rubik, Arial' }
      )
    );
    const actions: Array<[string, number, () => void]> = [
      ['▶', 424, () => this.startCustom(level)],
      ['✏️', 466, () => this.scene.start(SCENES.EDITOR, { level })],
      ['🔗', 508, () => void openShareLevelModal(buildShareUrl(level), encodeCustomLevel(level))],
    ];
    for (const [label, bx, fn] of actions)
      this.content?.add(
        createCrispButton(this, {
          x: bx,
          y: y + 33,
          width: 36,
          height: 32,
          label,
          fontSize: 14,
          onClick: fn,
        })
      );
    if (!level.builtin)
      this.content?.add(
        createCrispButton(this, {
          x: 550,
          y: y + 33,
          width: 34,
          height: 32,
          label: '🗑',
          fontSize: 13,
          fillColor: 0x3f1420,
          onClick: () => {
            deleteCustomLevel(level.id);
            this.refreshContent();
          },
        })
      );
  }

  private async importLevel(): Promise<void> {
    const code = await promptImportLevelModal();
    if (!code) return;
    const level = decodeCustomLevel(code);
    if (level) {
      saveCustomLevel(level);
      this.sharedLevel = level;
      this.refreshContent();
    }
  }

  private createHeroAndCta(): void {
    const skin = getSkinById(getSelectedSkin());
    const armor = getArmorById(getSelectedArmor());
    const weapon = getWeaponById(getSelectedWeapon());
    const card = this.add.container(174, 467);
    const bg = this.add.graphics();
    bg.fillStyle(0x101a2c, 0.9).fillRoundedRect(-130, -55, 260, 110, 18);
    bg.lineStyle(2, 0x38bdf8, 0.32).strokeRoundedRect(-130, -55, 260, 110, 18);
    const sprite = this.add
      .sprite(-86, 8, `skin_${skin.id}_idle_0`)
      .setScale(1.35)
      .play(`skin_${skin.id}_idle`);
    const isEnglish = getMenuLanguage() === 'en';
    const skinName = isEnglish ? (englishSkinNames[skin.id] ?? skin.nameRu) : skin.nameRu;
    const armorName = isEnglish
      ? (englishArmorNames[armor.id] ?? armor.nameRu)
      : armor.nameRu.replace(' броня', '');
    const weaponName = isEnglish
      ? (englishWeaponNames[weapon.id] ?? weapon.nameRu)
      : weapon.nameRu.replace(' меч', '').replace(' топор', '');
    const name = createCrispText(this, -44, -32, skinName.toUpperCase(), {
      fontSize: '14px',
      color: '#fff7ed',
    });
    const gearText =
      armor.id === 'none' && weapon.id === 'none'
        ? t('gearShop', 'Магазин брони и мечей →')
        : `🛡 ${armorName} • ${weapon.kind === 'axe' ? '🪓' : '⚔'} ${weaponName}`;
    const gear = createCrispText(this, -44, -4, gearText, {
      fontSize: '11px',
      color: '#bae6fd',
      fontFamily: 'Rubik, Arial',
    });
    const zone = this.add.zone(0, 0, 260, 110).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', () => this.scene.start(SCENES.SHOP));
    card.add([bg, sprite, name, gear, zone] as Phaser.GameObjects.GameObject[]);
    this.add.existing(card);
    const play = createCrispButton(this, {
      x: 442,
      y: 466,
      width: 190,
      height: 58,
      label: t('play', 'ИГРАТЬ'),
      fontSize: 25,
      fillColor: 0x9a3412,
      hoverFillColor: 0xc2410c,
      borderColor: 0xfb923c,
      onClick: () => this.startSelected(),
    });
    this.add.existing(play);
    this.add.existing(
      createCrispButton(this, {
        x: 442,
        y: 527,
        width: 190,
        height: 34,
        label: t('arena3d', '🔥 2.5D SUBWAY'),
        fontSize: 13,
        fillColor: 0x0f2d4a,
        hoverFillColor: 0x164e63,
        borderColor: 0x67e8f9,
        onClick: () => this.launchSubway25D(),
      })
    );
    createCrispText(
      this,
      42,
      574,
      t(
        'controls',
        '◀▶ / A D — бег • ▲ / W / Пробел — прыжок • F / Shift — удар мечом • P / Esc — пауза'
      ),
      { fontSize: '12px', color: '#94a3b8', fontFamily: 'Rubik, Arial' }
    );
  }

  private createLeaderboardPanel(): void {
    const panel = this.add.graphics();
    panel.fillStyle(0x0b1220, 0.78).fillRoundedRect(622, 86, 308, 444, 18);
    panel.lineStyle(1.5, 0x67e8f9, 0.22).strokeRoundedRect(622, 86, 308, 444, 18);
    this.leaderboardTitle = createCrispText(this, 646, 100, t('top', 'ТОП 10'), {
      fontSize: '20px',
      color: '#fff7ed',
    });
    this.leaderboardText = createCrispText(this, 646, 136, t('loading', 'Загрузка...'), {
      fontSize: '13px',
      color: '#bae6fd',
      fontFamily: 'Rubik, Arial',
    });
    void this.loadLeaderboard();
  }

  private async loadLeaderboard(): Promise<void> {
    const request = ++this.leaderboardRequest;
    if (this.mode !== 'CLASSIC') {
      this.leaderboardTitle.setText(t('records', 'РЕКОРДЫ'));
      this.leaderboardText.setText(
        this.mode === 'CUSTOM'
          ? t('customRecords', 'Выбери свой уровень\nи проверь свою башню!')
          : t('modeRecords', 'Рекорды показаны\nна карточке режима.')
      );
      return;
    }
    const result = await fetchLeaderboardWithSource(this.difficulty, 10);
    if (request !== this.leaderboardRequest || !this.scene.isActive()) return;
    this.leaderboardTitle.setText(
      result.source === 'remote' ? t('top', 'ТОП 10') : t('localTop', 'ТОП 10 • ЛОКАЛЬНО')
    );
    this.renderLeaderboardEntries(result.entries);
  }

  private renderLeaderboardEntries(entries: LeaderboardEntry[]): void {
    if (!entries.length) {
      this.leaderboardText.setText(t('noScores', 'Пока нет записей.\nПройди башню первым!'));
      return;
    }
    this.leaderboardText.setText(
      entries
        .map((entry, index) => `${index + 1}. ${entry.name} — ${formatTime(entry.timeMs)}`)
        .join('\n')
    );
  }

  private setupKeyboard(): void {
    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      if (isSubwayRunnerOpen()) return;
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      )
        return;
      if (this.mode === 'CLASSIC') {
        const levels = Object.values(DifficultyLevel);
        if (event.code === 'ArrowLeft')
          this.difficultyIndex = Math.max(0, this.difficultyIndex - 1);
        if (event.code === 'ArrowRight')
          this.difficultyIndex = Math.min(levels.length - 1, this.difficultyIndex + 1);
        if (event.code === 'ArrowUp') this.difficultyIndex = Math.max(0, this.difficultyIndex - 2);
        if (event.code === 'ArrowDown')
          this.difficultyIndex = Math.min(levels.length - 1, this.difficultyIndex + 2);
        this.difficulty = levels[this.difficultyIndex];
        if (event.code.startsWith('Arrow')) this.refreshContent();
      }
      if (event.code === 'Enter' || event.code === 'Space') this.startSelected();
    });
  }

  private startSelected(): void {
    if (this.mode === 'CUSTOM') {
      const level = this.allCustomLevels()[0];
      if (level) this.startCustom(level);
      return;
    }
    if (this.mode === 'SLOPE') {
      this.scene.start(SCENES.SLOPE, { difficulty: this.difficulty, mode: 'SLOPE' });
      return;
    }
    if (this.mode === 'RACE') {
      this.scene.start(SCENES.LOBBY, { preset: 'SERVER', difficulty: this.difficulty });
      return;
    }
    this.scene.start(SCENES.GAME, { difficulty: this.difficulty, mode: this.mode });
  }

  private startCustom(level: CustomLevelData): void {
    this.scene.start(SCENES.GAME, {
      difficulty: DifficultyLevel.NORMAL,
      mode: 'CUSTOM',
      customLevel: level,
    });
  }
}
