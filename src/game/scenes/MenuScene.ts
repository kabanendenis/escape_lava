import Phaser from 'phaser';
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
import { CustomLevelData, DifficultyLevel, GameMode } from '../types';
import { fetchLeaderboardWithSource, LeaderboardEntry } from '../../telemetry/leaderboard';
import {
  createCrispButton,
  createCrispText,
  openShareLevelModal,
  promptImportLevelModal,
} from '../ui';
import {
  BUILTIN_CUSTOM_LEVELS,
  buildShareUrl,
  decodeCustomLevel,
  encodeCustomLevel,
  formatTime,
  getCoinBank,
  getCustomLevels,
  getDailyBestTime,
  getDailyDateKey,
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
    this.cameras.main.setBackgroundColor(0x120811);
    this.createBackdrop();
    this.detectSharedLevel();
    this.createHeader();
    this.createTabs();
    this.createHeroAndCta();
    this.createLeaderboardPanel();
    this.refreshContent();
    this.setupKeyboard();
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
    createCrispText(this, 307, 27, '3.0', { fontSize: '17px', color: '#67e8f9' });
    const bankButton = createCrispButton(this, {
      x: 704,
      y: 34,
      width: 166,
      height: 36,
      label: `🪙 ${getCoinBank()} • Магазин`,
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
      ['CLASSIC', 'КЛАССИКА'],
      ['DAILY', 'ЗАБЕГ ДНЯ'],
      ['ENDLESS', 'БЕСКОНЕЧНЫЙ'],
      ['CUSTOM', 'СВОИ УРОВНИ'],
    ];
    tabs.forEach(([mode, label], index) => {
      const button = createCrispButton(this, {
        x: 108 + index * 137,
        y: 86,
        width: index === 3 ? 142 : 126,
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
      const title = createCrispText(this, -118, -21, cfg.nameRu, {
        fontSize: '16px',
        color: extreme ? '#fecdd3' : '#fff7ed',
      });
      const best = getHighScore(difficulty);
      const stats = createCrispText(
        this,
        -118,
        4,
        `♥${cfg.hearts} • ${cfg.targetFloors} эт. • 🧟${Math.round(cfg.zombie.spawnChance * 100)}%  ${best ? formatTime(best.time) : '—'}`,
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
    const daily = this.mode === 'DAILY';
    const title = daily ? 'ЗАБЕГ ДНЯ' : 'БЕСКОНЕЧНАЯ БАШНЯ';
    const best = daily
      ? formatTime(getDailyBestTime(getDailyDateKey()) ?? 0)
      : `${getEndlessBestFloor()} этаж`;
    const box = this.add.graphics();
    box.fillStyle(0x101a2c, 0.88).fillRoundedRect(60, 126, 500, 190, 18);
    box.lineStyle(2, 0x38bdf8, 0.3).strokeRoundedRect(60, 126, 500, 190, 18);
    this.content?.add(box);
    this.content?.add(
      createCrispText(this, 86, 152, title, { fontSize: '26px', color: '#fff7ed' })
    );
    this.content?.add(
      createCrispText(
        this,
        86,
        198,
        daily
          ? 'Одинаковая башня для всех игроков сегодня.'
          : 'Лава ускоряется. Как высоко заберёшься?',
        { fontSize: '15px', color: '#bae6fd' }
      )
    );
    this.content?.add(
      createCrispText(this, 86, 238, `Рекорд: ${best}`, { fontSize: '17px', color: '#ffd166' })
    );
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
      label: '+ СОЗДАТЬ УРОВЕНЬ',
      fontSize: 12,
      onClick: () => this.scene.start(SCENES.EDITOR),
    });
    const imp = createCrispButton(this, {
      x: 360,
      y: 132,
      width: 210,
      height: 34,
      label: '📥 ВСТАВИТЬ КОД / ССЫЛКУ',
      fontSize: 12,
      onClick: () => void this.importLevel(),
    });
    this.content?.add(create);
    this.content?.add(imp);
    if (this.sharedLevel)
      this.content?.add(
        createCrispText(this, 55, 160, 'ПОЛУЧЕН УРОВЕНЬ ОТ ДРУГА!', {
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
        `от ${level.author} • ${level.targetFloors} эт. • ♥${level.hearts} • лава ${level.lavaSpeed}`,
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
    const name = createCrispText(this, -44, -32, skin.nameRu.toUpperCase(), {
      fontSize: '14px',
      color: '#fff7ed',
    });
    const gearText =
      armor.id === 'none' && weapon.id === 'none'
        ? 'Магазин брони и мечей →'
        : `🛡 ${armor.nameRu.replace(' броня', '')} • ⚔ ${weapon.nameRu.replace(' меч', '')}`;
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
      label: 'ИГРАТЬ',
      fontSize: 25,
      fillColor: 0x9a3412,
      hoverFillColor: 0xc2410c,
      borderColor: 0xfb923c,
      onClick: () => this.startSelected(),
    });
    this.add.existing(play);
    createCrispText(
      this,
      42,
      574,
      '◀▶ / A D — бег • ▲ / W / Пробел — прыжок • F / Shift — удар мечом • P / Esc — пауза',
      { fontSize: '12px', color: '#94a3b8', fontFamily: 'Rubik, Arial' }
    );
  }

  private createLeaderboardPanel(): void {
    const panel = this.add.graphics();
    panel.fillStyle(0x0b1220, 0.78).fillRoundedRect(622, 86, 308, 444, 18);
    panel.lineStyle(1.5, 0x67e8f9, 0.22).strokeRoundedRect(622, 86, 308, 444, 18);
    this.leaderboardTitle = createCrispText(this, 646, 100, 'ТОП 10', {
      fontSize: '20px',
      color: '#fff7ed',
    });
    this.leaderboardText = createCrispText(this, 646, 136, 'Загрузка...', {
      fontSize: '13px',
      color: '#bae6fd',
      fontFamily: 'Rubik, Arial',
    });
    void this.loadLeaderboard();
  }

  private async loadLeaderboard(): Promise<void> {
    const request = ++this.leaderboardRequest;
    if (this.mode !== 'CLASSIC') {
      this.leaderboardTitle.setText('РЕКОРДЫ');
      this.leaderboardText.setText(
        this.mode === 'CUSTOM'
          ? 'Выбери свой уровень\nи проверь свою башню!'
          : 'Рекорды показаны\nна карточке режима.'
      );
      return;
    }
    const result = await fetchLeaderboardWithSource(this.difficulty, 10);
    if (request !== this.leaderboardRequest || !this.scene.isActive()) return;
    this.leaderboardTitle.setText(result.source === 'remote' ? 'ТОП 10' : 'ТОП 10 • ЛОКАЛЬНО');
    this.renderLeaderboardEntries(result.entries);
  }

  private renderLeaderboardEntries(entries: LeaderboardEntry[]): void {
    if (!entries.length) {
      this.leaderboardText.setText('Пока нет записей.\nПройди башню первым!');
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
