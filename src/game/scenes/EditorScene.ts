import Phaser from 'phaser';
import { BIOMES, GAME_WIDTH, SCENES, getArmorById } from '../config';
import {
  CustomLevelData,
  CustomLevelObject,
  CustomLevelObjectType,
  DifficultyLevel,
} from '../types';
import {
  addCoins,
  buildShareUrl,
  encodeCustomLevel,
  saveCustomLevel,
  unlockAchievement,
} from '../utils';
import {
  createCrispButton,
  createCrispText,
  openShareLevelModal,
  promptLevelMetaModal,
} from '../ui';

type Tool = CustomLevelObjectType | 'erase';
const CELL_W = 26;
const CELL_H = 24;
const VIEW_X = 160;
const VIEW_Y = 56;
const VIEW_W = 790;
const VIEW_H = 536;
const GROUND_SCREEN_Y = 560;

export class EditorScene extends Phaser.Scene {
  private level!: CustomLevelData;
  private tool: Tool = 'platform';
  private platformWidth = 3;
  private scrollRow = 0;
  private gridGraphics!: Phaser.GameObjects.Graphics;
  private objectLayer!: Phaser.GameObjects.Container;
  private ghost!: Phaser.GameObjects.Rectangle;
  private floorText!: Phaser.GameObjects.Text;
  private titleButton!: Phaser.GameObjects.Container;
  private toolButtons = new Map<Tool, Phaser.GameObjects.Container>();

  constructor() {
    super({ key: SCENES.EDITOR });
  }

  init(data?: { level?: CustomLevelData }): void {
    this.level = data?.level
      ? (JSON.parse(JSON.stringify(data.level)) as CustomLevelData)
      : {
          id: `level-${Date.now()}`,
          name: 'Мой уровень',
          author: 'Игрок',
          targetFloors: 10,
          biome: 'magma',
          lavaSpeed: 20,
          hearts: 5,
          createdAt: new Date().toISOString(),
          objects: [
            { type: 'platform', col: 9, row: 3, width: 4 },
            { type: 'platform', col: 18, row: 6, width: 4 },
            { type: 'coin', col: 18, row: 7 },
          ],
        };
    this.scrollRow = 0;
    this.tool = 'platform';
    this.platformWidth = 3;
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x090d18);
    this.input.mouse?.disableContextMenu();
    this.createTopBar();
    this.createPalette();
    this.createGrid();
    this.createScrollControls();
    this.setupInput();
    this.refreshGrid();
  }

  private createTopBar(): void {
    this.add.rectangle(GAME_WIDTH / 2, 26, GAME_WIDTH, 52, 0x07111f, 0.96).setDepth(-5);
    this.add.existing(
      createCrispButton(this, {
        x: 54,
        y: 26,
        width: 92,
        height: 34,
        label: '← МЕНЮ',
        fontSize: 13,
        onClick: () => this.scene.start(SCENES.MENU),
      })
    );
    this.titleButton = createCrispButton(this, {
      x: 204,
      y: 26,
      width: 204,
      height: 34,
      label: this.levelTitle(),
      fontSize: 13,
      onClick: () => void this.editMeta(),
    });
    this.add.existing(this.titleButton);
    const cycles: Array<[string, number[], key: 'targetFloors' | 'lavaSpeed' | 'hearts']> = [
      ['Этажи', [8, 10, 14, 20, 30], 'targetFloors'],
      ['Лава', [15, 22, 32, 48, 65], 'lavaSpeed'],
      ['♥', [3, 5, 8], 'hearts'],
    ];
    cycles.forEach(([label, values, key], index) => {
      const x = [350, 430, 498][index];
      const button = createCrispButton(this, {
        x,
        y: 26,
        width: [76, 74, 52][index],
        height: 34,
        label: `${label}: ${this.level[key]}`,
        fontSize: 12,
        onClick: () => {
          const current = values.indexOf(Number(this.level[key]));
          this.level[key] = values[(current + 1) % values.length] as never;
          const text = button.list.find(
            (child) => child instanceof Phaser.GameObjects.Text
          ) as Phaser.GameObjects.Text;
          text.setText(`${label}: ${this.level[key]}`);
          this.scrollRow = Phaser.Math.Clamp(this.scrollRow, 0, this.maxScrollRow());
          this.refreshGrid();
        },
      });
      this.add.existing(button);
    });
    const biomeIndex = () =>
      Math.max(
        0,
        BIOMES.findIndex((biome) => biome.id === this.level.biome)
      );
    const biomeButton = createCrispButton(this, {
      x: 598,
      y: 26,
      width: 136,
      height: 34,
      label: `Биом: ${this.shortBiomeName()}`,
      fontSize: 12,
      onClick: () => {
        const next = BIOMES[(biomeIndex() + 1) % BIOMES.length];
        this.level.biome = next.id;
        const text = biomeButton.list.find(
          (child) => child instanceof Phaser.GameObjects.Text
        ) as Phaser.GameObjects.Text;
        text.setText(`Биом: ${this.shortBiomeName()}`);
        this.refreshGrid();
      },
    });
    this.add.existing(biomeButton);
    const actions: Array<[number, string, () => void]> = [
      [726, '▶ ТЕСТ', () => this.testLevel()],
      [816, '💾', () => this.saveLevel()],
      [880, '🔗', () => void this.shareLevel()],
    ];
    for (const [x, label, onClick] of actions) {
      this.add.existing(
        createCrispButton(this, {
          x,
          y: 26,
          width: label.length > 2 ? 108 : label === '💾' ? 54 : 58,
          height: 34,
          label,
          fontSize: 13,
          onClick,
        })
      );
    }
  }

  private levelTitle(): string {
    return `${this.level.name} • ${this.level.author}`;
  }

  private shortBiomeName(): string {
    return (
      { magma: 'Магма', fortress: 'Крепость', crystal: 'Кристалл', sky: 'Космос' }[
        this.level.biome
      ] ?? 'Магма'
    );
  }

  private async editMeta(): Promise<void> {
    const meta = await promptLevelMetaModal({ name: this.level.name, author: this.level.author });
    if (!meta) return;
    this.level.name = meta.name;
    this.level.author = meta.author;
    const text = this.titleButton.list.find(
      (child) => child instanceof Phaser.GameObjects.Text
    ) as Phaser.GameObjects.Text;
    text.setText(this.levelTitle());
  }

  private createPalette(): void {
    this.add.rectangle(76, 326, 152, 544, 0x07111f, 0.9);
    const tools: Array<[Tool, string]> = [
      ['platform', 'Платформа'],
      ['crumbling', 'Хрупкая'],
      ['moving', 'Движущ.'],
      ['bouncy', 'Батут'],
      ['ladder', 'Лестница'],
      ['portal', 'Портал'],
      ['coin', 'Монета'],
      ['heart', 'Сердце'],
      ['powerup', 'Бонус'],
      ['zombie', 'Зомби'],
      ['zombie_armored', 'Зомби 🛡'],
      ['zombie_boss', 'Босс 🧟'],
      ['erase', 'Ластик'],
    ];
    tools.forEach(([tool, label], index) => {
      const button = createCrispButton(this, {
        x: 76,
        y: 78 + index * 34,
        width: 136,
        height: 28,
        label,
        fontSize: 12,
        fillColor: this.tool === tool ? 0x7c2d12 : 0x101a2c,
        borderColor: this.tool === tool ? 0xfb923c : 0x38bdf8,
        onClick: () => this.selectTool(tool),
      });
      this.toolButtons.set(tool, button);
      this.add.existing(button);
    });
    const widthButton = createCrispButton(this, {
      x: 76,
      y: 526,
      width: 136,
      height: 28,
      label: `Шир: ${this.platformWidth}`,
      fontSize: 12,
      onClick: () => {
        this.platformWidth = this.platformWidth >= 5 ? 2 : this.platformWidth + 1;
        const text = widthButton.list.find(
          (child) => child instanceof Phaser.GameObjects.Text
        ) as Phaser.GameObjects.Text;
        text.setText(`Шир: ${this.platformWidth}`);
      },
    });
    this.add.existing(widthButton);
    this.selectTool(this.tool);
    this.add.existing(
      createCrispButton(this, {
        x: 76,
        y: 564,
        width: 136,
        height: 28,
        label: 'Очистить',
        fontSize: 12,
        fillColor: 0x3f1420,
        onClick: () => {
          this.level.objects = [];
          this.refreshGrid();
        },
      })
    );
  }

  private selectTool(tool: Tool): void {
    this.tool = tool;
    for (const [id, button] of this.toolButtons) {
      button.setAlpha(id === tool ? 1 : 0.68);
      button.setScale(id === tool ? 1.04 : 1);
    }
  }

  private createGrid(): void {
    this.gridGraphics = this.add.graphics();
    this.objectLayer = this.add.container(0, 0);
    const shape = this.make.graphics({});
    shape.fillRect(VIEW_X, VIEW_Y, VIEW_W, VIEW_H);
    this.objectLayer.setMask(shape.createGeometryMask());
    this.gridGraphics.setMask(shape.createGeometryMask());
    this.ghost = this.add
      .rectangle(0, 0, CELL_W, CELL_H, 0x38bdf8, 0.18)
      .setStrokeStyle(1, 0x38bdf8, 0.8)
      .setVisible(false)
      .setDepth(30);
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => this.updateGhost(pointer));
    this.input.on(
      'pointerdown',
      (pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        if (over.length === 0) this.handleGridClick(pointer);
      }
    );
    this.input.on('wheel', (_p: unknown, _o: unknown, _x: number, y: number) =>
      this.scroll(Math.sign(y) * 2)
    );
  }

  private createScrollControls(): void {
    this.floorText = createCrispText(this, 806, 69, '', {
      fontSize: '12px',
      color: '#fdba74',
    }).setOrigin(0.5, 0);
    this.add.existing(
      createCrispButton(this, {
        x: 894,
        y: 92,
        width: 88,
        height: 28,
        label: '▲ ВВЕРХ',
        fontSize: 11,
        onClick: () => this.scroll(3),
      })
    );
    this.add.existing(
      createCrispButton(this, {
        x: 894,
        y: 558,
        width: 88,
        height: 28,
        label: '▼ ВНИЗ',
        fontSize: 11,
        onClick: () => this.scroll(-3),
      })
    );
  }

  private setupInput(): void {
    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      )
        return;
      if (event.code === 'ArrowUp' || event.code === 'KeyW') this.scroll(1);
      if (event.code === 'ArrowDown' || event.code === 'KeyS') this.scroll(-1);
      if (event.code === 'Escape') this.scene.start(SCENES.MENU);
    });
  }

  private scroll(rows: number): void {
    this.scrollRow = Phaser.Math.Clamp(this.scrollRow + rows, 0, this.maxScrollRow());
    this.refreshGrid();
  }

  private maxScrollRow(): number {
    return Math.max(0, this.level.targetFloors * 4 - 19);
  }

  private rowY(row: number): number {
    return GROUND_SCREEN_Y - (row - this.scrollRow) * CELL_H;
  }

  private colX(col: number): number {
    return VIEW_X + col * CELL_W - CELL_W / 2;
  }

  private pointerCell(pointer: Phaser.Input.Pointer): { col: number; row: number } {
    return {
      col: Phaser.Math.Clamp(Math.floor((pointer.x - VIEW_X) / CELL_W) + 1, 1, 28),
      row: Phaser.Math.Clamp(
        Math.round((GROUND_SCREEN_Y - pointer.y) / CELL_H) + this.scrollRow,
        1,
        this.level.targetFloors * 4
      ),
    };
  }

  private updateGhost(pointer: Phaser.Input.Pointer): void {
    if (
      pointer.x < VIEW_X ||
      pointer.x > VIEW_X + VIEW_W ||
      pointer.y < VIEW_Y ||
      pointer.y > VIEW_Y + VIEW_H
    ) {
      this.ghost.setVisible(false);
      return;
    }
    const cell = this.pointerCell(pointer);
    const platformTool = ['platform', 'crumbling', 'moving', 'bouncy'].includes(this.tool);
    this.ghost.setSize(platformTool ? this.platformWidth * CELL_W : CELL_W, CELL_H);
    this.ghost.setVisible(true).setPosition(this.colX(cell.col), this.rowY(cell.row));
  }

  private handleGridClick(pointer: Phaser.Input.Pointer): void {
    if (
      pointer.x < VIEW_X ||
      pointer.x > VIEW_X + VIEW_W ||
      pointer.y < VIEW_Y ||
      pointer.y > VIEW_Y + VIEW_H
    )
      return;
    const cell = this.pointerCell(pointer);
    this.level.objects = this.level.objects.filter(
      (object) => object.col !== cell.col || object.row !== cell.row
    );
    if (!pointer.rightButtonDown() && this.tool !== 'erase') {
      this.level.objects.push({
        type: this.tool,
        col: cell.col,
        row: cell.row,
        width: ['platform', 'crumbling', 'moving', 'bouncy'].includes(this.tool)
          ? this.platformWidth
          : undefined,
      });
    }
    this.refreshGrid();
  }

  private refreshGrid(): void {
    this.gridGraphics.clear();
    this.objectLayer.removeAll(true);
    const biome = BIOMES.find((item) => item.id === this.level.biome) ?? BIOMES[0];
    this.gridGraphics.fillStyle(0x090d18, 1).fillRect(VIEW_X, VIEW_Y, VIEW_W, VIEW_H);
    this.gridGraphics.fillStyle(biome.farColor, 0.12).fillRect(VIEW_X, VIEW_Y, VIEW_W, VIEW_H);
    for (let col = 0; col <= 28; col++) {
      this.gridGraphics.lineStyle(1, 0x7dd3fc, col % 4 === 0 ? 0.16 : 0.07);
      this.gridGraphics.lineBetween(
        VIEW_X + col * CELL_W,
        VIEW_Y,
        VIEW_X + col * CELL_W,
        VIEW_Y + VIEW_H
      );
    }
    for (let row = 0; row <= this.level.targetFloors * 4; row++) {
      const y = this.rowY(row);
      if (y < VIEW_Y - 30 || y > VIEW_Y + VIEW_H + 30) continue;
      this.gridGraphics.lineStyle(1, 0x7dd3fc, row % 4 === 0 ? 0.22 : 0.07);
      this.gridGraphics.lineBetween(VIEW_X, y, VIEW_X + VIEW_W, y);
      if (row % 4 === 0 && row > 0)
        this.objectLayer.add(
          createCrispText(this, VIEW_X + 4, y - 10, `Эт. ${row / 4}`, {
            fontSize: '10px',
            color: '#fdba74',
          })
        );
    }
    this.gridGraphics.fillStyle(0x22c55e, 0.42).fillRect(VIEW_X, this.rowY(0), VIEW_W, 12);
    const finishY = this.rowY(this.level.targetFloors * 4);
    this.gridGraphics
      .lineStyle(4, 0xfbbf24, 0.86)
      .lineBetween(VIEW_X, finishY, VIEW_X + VIEW_W, finishY);
    for (const object of this.level.objects) this.renderObject(object);
    const first = Math.max(1, Math.floor(this.scrollRow / 4) + 1);
    this.floorText.setText(
      `Этаж ${first}–${Math.min(this.level.targetFloors, first + 4)} / ${this.level.targetFloors}`
    );
  }

  private renderObject(object: CustomLevelObject): void {
    const x = this.colX(object.col),
      y = this.rowY(object.row);
    let key = 'coin_0',
      scale = 0.75;
    if (object.type === 'platform') {
      key = `plat_${this.level.biome}_w${Math.min(6, object.width ?? 3)}`;
      scale = CELL_W / 32;
    } else if (object.type === 'crumbling') {
      key = `plat_crumble_w${Math.min(4, object.width ?? 3)}`;
      scale = CELL_W / 32;
    } else if (object.type === 'moving') {
      key = `plat_moving_w${Math.min(4, object.width ?? 3)}`;
      scale = CELL_W / 32;
    } else if (object.type === 'bouncy') {
      key = `plat_bouncy_w${Math.min(4, object.width ?? 3)}`;
      scale = CELL_W / 32;
    } else if (object.type === 'ladder') key = 'ladder';
    else if (object.type === 'portal') key = 'portal_in';
    else if (object.type === 'heart') key = 'heart_pickup';
    else if (object.type === 'powerup') key = 'powerup_shield';
    else if (object.type.startsWith('zombie')) {
      key = 'zombie_walk_0';
      scale = 0.58;
    }
    this.objectLayer.add(this.add.image(x, y, key).setScale(scale));
    if (object.type === 'zombie_armored' || object.type === 'zombie_boss') {
      const tier = object.type === 'zombie_boss' ? 'obsidian' : 'iron';
      this.objectLayer.add(
        this.add
          .image(x, y - 12, `armor_helmet_${tier}`)
          .setScale(0.72)
          .setTint(getArmorById(tier).colorNum)
      );
    }
  }

  private testLevel(): void {
    this.scene.start(SCENES.GAME, {
      mode: 'CUSTOM',
      difficulty: DifficultyLevel.NORMAL,
      customLevel: this.level,
      returnToEditor: true,
    });
  }

  private saveLevel(): void {
    saveCustomLevel(this.level);
    if (unlockAchievement('level_creator')) addCoins(20);
    const toast = createCrispText(this, GAME_WIDTH / 2, 78, 'СОХРАНЕНО!', {
      fontSize: '22px',
      color: '#86efac',
    })
      .setOrigin(0.5)
      .setDepth(50);
    this.tweens.add({
      targets: toast,
      y: 58,
      alpha: 0,
      duration: 1100,
      onComplete: () => toast.destroy(),
    });
  }

  private async shareLevel(): Promise<void> {
    saveCustomLevel(this.level);
    if (unlockAchievement('level_creator')) addCoins(20);
    await openShareLevelModal(buildShareUrl(this.level), encodeCustomLevel(this.level));
  }
}
