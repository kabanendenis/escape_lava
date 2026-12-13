import Phaser from 'phaser';
import {
  ACHIEVEMENTS,
  ARMORS,
  AXES,
  GAME_WIDTH,
  SCENES,
  SKINS,
  SWORDS,
  TROPHY_AXES,
} from '../config';
import { soundEngine } from '../managers';
import { ArmorTier, SkinId, WeaponTier } from '../types';
import { createCrispButton, createCrispText } from '../ui';
import { menuText as t } from '../ui/menuLanguage';
import {
  buyArmorSlot,
  getArmorSlotPrice,
  getAchievements,
  getArmorPlates,
  getCoinBank,
  getSelectedArmor,
  getSelectedSkin,
  getSelectedWeapon,
  getUnlockedArmors,
  getUnlockedSkins,
  getUnlockedWeapons,
  setSelectedArmor,
  setSelectedWeapon,
  purchaseArmor,
  purchaseSkin,
  purchaseWeapon,
  toggleArmorPlate,
} from '../utils';

type ShopTab = 'skins' | 'armor' | 'weapons' | 'axes' | 'achievements';

const PAGE_SIZE = 4;

export class ShopScene extends Phaser.Scene {
  private tab: ShopTab = 'skins';
  private armorPlatePage = 0;
  private axesSubTab: 'SHOP' | 'TROPHY' = 'SHOP';
  private content?: Phaser.GameObjects.Container;
  private tabBar?: Phaser.GameObjects.Container;
  private bankText!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: SCENES.SHOP });
  }

  create(): void {
    this.cameras.main.setBackgroundColor(0x0b0612);
    this.add.rectangle(GAME_WIDTH / 2, 30, GAME_WIDTH, 60, 0x07111f, 0.94);
    this.add.existing(
      createCrispButton(this, {
        x: 62,
        y: 30,
        width: 96,
        height: 34,
        label: '← МЕНЮ',
        fontSize: 13,
        onClick: () => this.scene.start(SCENES.MENU),
      })
    );
    createCrispText(this, GAME_WIDTH / 2, 15, 'МАГАЗИН', {
      fontFamily: 'Russo One, Arial',
      fontSize: '28px',
      color: '#fff7ed',
    }).setOrigin(0.5, 0);
    this.bankText = createCrispText(this, 880, 19, `🪙 ${getCoinBank()}`, {
      fontSize: '19px',
      color: '#ffd166',
    }).setOrigin(0.5, 0);
    this.renderTabBar();
    this.input.keyboard?.on('keydown-ESC', () => this.scene.start(SCENES.MENU));
    this.renderContent();
  }

  private renderTabBar(): void {
    this.tabBar?.destroy(true);
    this.tabBar = this.add.container(0, 0);
    const tabs: Array<[ShopTab, string]> = [
      ['skins', 'СКИНЫ (6)'],
      ['armor', 'БРОНЯ (5)'],
      ['weapons', 'МЕЧИ (4)'],
      ['axes', 'ТОПОРЫ (7)'],
      ['achievements', 'АЧИВКИ (13)'],
    ];
    tabs.forEach(([tab, label], index) => {
      const button = createCrispButton(this, {
        x: 112 + index * 185,
        y: 76,
        width: [140, 140, 140, 145, 160][index],
        height: 34,
        label,
        fontSize: 12,
        fillColor: this.tab === tab ? 0x7c2d12 : 0x101a2c,
        borderColor: this.tab === tab ? 0xfb923c : 0x38bdf8,
        onClick: () => {
          this.tab = tab;
          this.renderTabBar();
          this.renderContent();
        },
      });
      this.tabBar?.add(button);
    });
  }

  private renderContent(): void {
    this.content?.destroy(true);
    this.content = this.add.container(0, 0);
    if (this.tab === 'skins') this.renderSkins();
    else if (this.tab === 'armor') this.renderArmor();
    else if (this.tab === 'weapons') this.renderWeapons();
    else if (this.tab === 'axes') this.renderAxes();
    else this.renderAchievements();
  }

  private refreshBank(): void {
    this.bankText.setText(`🪙 ${getCoinBank()}`);
  }

  private actionButton(
    x: number,
    y: number,
    label: string,
    enabled: boolean,
    onClick: () => void
  ): Phaser.GameObjects.Container {
    const button = createCrispButton(this, {
      x,
      y,
      width: 132,
      height: 30,
      label,
      fontSize: 11,
      fillColor: enabled ? 0x7c2d12 : 0x17243a,
      borderColor: enabled ? 0xfb923c : 0x38bdf8,
      onClick: () => {
        if (enabled) onClick();
        else this.flashBank();
      },
    });
    this.content?.add(button);
    return button;
  }

  private flashBank(): void {
    this.bankText.setColor('#f87171');
    this.tweens.add({
      targets: this.bankText,
      scale: 1.18,
      duration: 90,
      yoyo: true,
      onComplete: () => this.bankText.setColor('#ffd166'),
    });
  }

  private renderSkins(): void {
    const unlocked = getUnlockedSkins();
    const selected = getSelectedSkin();
    SKINS.forEach((skin, index) => {
      const x = 185 + (index % 3) * 295,
        y = 195 + Math.floor(index / 3) * 190;
      this.card(x, y, 270, 164);
      this.content?.add(
        this.add
          .sprite(x - 88, y - 4, `skin_${skin.id}_idle_0`)
          .setScale(1.45)
          .play(`skin_${skin.id}_idle`)
      );
      this.content?.add(
        createCrispText(this, x - 48, y - 62, skin.nameRu, { fontSize: '17px', color: '#fff7ed' })
      );
      this.content?.add(
        createCrispText(this, x - 48, y - 34, skin.descriptionRu, {
          fontSize: '11px',
          color: '#bae6fd',
          fontFamily: 'Rubik, Arial',
          wordWrap: { width: 155 },
        })
      );
      const owned = unlocked.includes(skin.id as SkinId);
      const label =
        selected === skin.id ? 'ВЫБРАН ✓' : owned ? 'ВЫБРАТЬ' : `КУПИТЬ • 🪙 ${skin.price}`;
      this.actionButton(x + 55, y + 54, label, selected !== skin.id, () => {
        const result = purchaseSkin(skin.id as SkinId, skin.price);
        if (!result.ok) return this.flashBank();
        soundEngine.playBuy();
        this.refreshBank();
        this.renderContent();
      });
    });
  }

  private renderArmor(): void {
    const owned = getUnlockedArmors();
    const selected = getSelectedArmor();
    if (selected !== 'none')
      this.content?.add(
        createCrispButton(this, {
          x: 824,
          y: 108,
          width: 118,
          height: 24,
          label: 'Снять броню',
          fontSize: 11,
          onClick: () => {
            setSelectedArmor('none');
            this.renderContent();
          },
        })
      );
    ARMORS.filter((armor) => armor.id !== 'none').forEach((armor, index) => {
      const x = 190 + (index % 3) * 290,
        y = index < 3 ? 216 : 412;
      this.card(x, y, 260, 170);
      this.content?.add(this.add.image(x - 86, y - 10, `armor_icon_${armor.id}`).setScale(1.7));
      this.content?.add(
        createCrispText(this, x - 42, y - 68, armor.nameRu, {
          fontSize: '15px',
          color: armor.colorHex,
        })
      );
      this.content?.add(
        createCrispText(this, x - 42, y - 40, `🛡 +${armor.defense} ударов`, {
          fontSize: '12px',
          color: '#ffd166',
        })
      );
      this.content?.add(
        createCrispText(this, x - 42, y - 14, armor.descriptionRu, {
          fontSize: '10px',
          color: '#bae6fd',
          fontFamily: 'Rubik, Arial',
          wordWrap: { width: 165 },
        })
      );
      const isOwned = owned.includes(armor.id as ArmorTier);
      const label =
        selected === armor.id ? 'НАДЕТО ✓' : isOwned ? 'НАДЕТЬ' : `КУПИТЬ • 🪙 ${armor.price}`;
      this.actionButton(x + 52, y + 58, label, selected !== armor.id, () => {
        const result = purchaseArmor(armor.id as ArmorTier, armor.price);
        if (!result.ok) return this.flashBank();
        soundEngine.playBuy();
        this.refreshBank();
        this.renderContent();
      });
    });
    this.renderArmorSlots();
  }

  private renderArmorSlots(): void {
    const plates = getArmorPlates();
    const nextPrice = getArmorSlotPrice(plates.length);
    const activeCount = plates.filter(Boolean).length;
    const pageCount = Math.max(1, Math.ceil(plates.length / PAGE_SIZE));
    this.armorPlatePage = Math.min(Math.max(0, this.armorPlatePage), pageCount - 1);
    const pageStart = this.armorPlatePage * PAGE_SIZE;
    const pagePlates = plates.slice(pageStart, pageStart + PAGE_SIZE);
    this.content?.add(
      createCrispText(this, 64, 508, t('armorSlots', 'УСИЛЕНИЕ БРОНИ'), {
        fontSize: '14px',
        color: '#fff7ed',
      })
    );
    this.content?.add(
      createCrispText(this, 238, 511, `+${activeCount} защиты`, {
        fontSize: '12px',
        color: '#ffd166',
      })
    );
    this.content?.add(
      createCrispText(
        this,
        64,
        530,
        t('armorSlotsHelp', 'Каждая пластина блокирует ещё один удар, если надета броня.'),
        { fontSize: '11px', color: '#bae6fd' }
      )
    );
    const failureText = createCrispText(this, 896, 530, '', {
      fontSize: '11px',
      color: '#f87171',
    })
      .setOrigin(1, 0)
      .setVisible(false);
    this.content?.add(failureText);
    pagePlates.forEach((installed, pageIndex) => {
      const index = pageStart + pageIndex;
      const button = createCrispButton(this, {
        x: 118 + pageIndex * 136,
        y: 569,
        width: 124,
        height: 32,
        label: `${index + 1} • ${installed ? t('plateOn', 'ПЛАСТИНА ✓') : t('plateOff', 'ПУСТО')}`,
        fontSize: 11,
        onClick: () => {
          toggleArmorPlate(index);
          this.renderContent();
        },
      });
      this.content?.add(button);
    });
    this.content?.add(
      createCrispButton(this, {
        x: 614,
        y: 569,
        width: 34,
        height: 32,
        label: '◀',
        fontSize: 12,
        fillColor: this.armorPlatePage > 0 ? 0x101a2c : 0x0a1220,
        borderColor: 0x38bdf8,
        onClick: () => {
          if (this.armorPlatePage <= 0) return;
          this.armorPlatePage -= 1;
          this.renderContent();
        },
      })
    );
    this.content?.add(
      createCrispText(
        this,
        668,
        562,
        `Стр. ${this.armorPlatePage + 1}/${pageCount}`,
        { fontSize: '12px', color: '#bae6fd' }
      ).setOrigin(0.5, 0)
    );
    this.content?.add(
      createCrispButton(this, {
        x: 722,
        y: 569,
        width: 34,
        height: 32,
        label: '▶',
        fontSize: 12,
        fillColor: this.armorPlatePage < pageCount - 1 ? 0x101a2c : 0x0a1220,
        borderColor: 0x38bdf8,
        onClick: () => {
          if (this.armorPlatePage >= pageCount - 1) return;
          this.armorPlatePage += 1;
          this.renderContent();
        },
      })
    );
    this.actionButton(812, 569, `+ ПЛАСТИНА • 🪙 ${nextPrice}`, true, () => {
      const res = buyArmorSlot();
      if (!res.ok) {
        this.flashBank();
        failureText.setText(
          `Не хватает ${res.missingCoins} 🪙 — заработай в Гонке или Чемпионате!`
        );
        failureText.setVisible(true);
        return;
      }
      soundEngine.playBuy();
      this.refreshBank();
      const updatedPlates = getArmorPlates();
      this.armorPlatePage = Math.max(0, Math.ceil(updatedPlates.length / PAGE_SIZE) - 1);
      this.renderContent();
    });
  }

  private renderWeapons(): void {
    this.content?.add(
      createCrispText(
        this,
        64,
        104,
        'Бумажного оружия нет — только медь, железо, мифрил и обсидиан! Удар: F или Shift',
        { fontSize: '12px', color: '#fdba74', fontFamily: 'Rubik, Arial' }
      )
    );
    const owned = getUnlockedWeapons();
    const selected = getSelectedWeapon();
    if (selected !== 'none')
      this.content?.add(
        createCrispButton(this, {
          x: 845,
          y: 108,
          width: 112,
          height: 24,
          label: 'Снять меч',
          fontSize: 11,
          onClick: () => {
            setSelectedWeapon('none');
            this.renderContent();
          },
        })
      );
    SWORDS.forEach((weapon, index) => {
      const x = 260 + (index % 2) * 440,
        y = 235 + Math.floor(index / 2) * 205;
      this.card(x, y, 390, 176);
      this.content?.add(this.add.image(x - 135, y - 8, `sword_${weapon.id}`).setScale(1.5));
      this.content?.add(
        createCrispText(this, x - 82, y - 68, weapon.nameRu, {
          fontSize: '18px',
          color: weapon.colorHex,
        })
      );
      this.content?.add(
        createCrispText(
          this,
          x - 82,
          y - 38,
          `⚔ Урон: ${weapon.damage} • Радиус: ${weapon.range}`,
          { fontSize: '13px', color: '#ffd166' }
        )
      );
      this.content?.add(
        createCrispText(
          this,
          x - 82,
          y - 10,
          `${weapon.descriptionRu}${weapon.canDeflectFireball && !weapon.descriptionRu.includes('отбивает') ? ' ✨ Отбивает файерболы!' : ''}`,
          {
            fontSize: '11px',
            color: '#bae6fd',
            fontFamily: 'Rubik, Arial',
            wordWrap: { width: 210 },
          }
        )
      );
      const isOwned = owned.includes(weapon.id as WeaponTier);
      const label =
        selected === weapon.id ? 'В РУКАХ ✓' : isOwned ? 'ВЗЯТЬ' : `КУПИТЬ • 🪙 ${weapon.price}`;
      this.actionButton(x + 88, y + 58, label, selected !== weapon.id, () => {
        const result = purchaseWeapon(weapon.id as WeaponTier, weapon.price);
        if (!result.ok) return this.flashBank();
        soundEngine.playBuy();
        this.refreshBank();
        this.renderContent();
      });
    });
  }

  private renderAxes(): void {
    this.content?.add(
      createCrispText(
        this,
        64,
        104,
        'Тяжёлые боевые топоры: больше урона и отбрасывание. Иногда падают за победу!',
        { fontSize: '12px', color: '#fdba74', fontFamily: 'Rubik, Arial' }
      )
    );
    const owned = getUnlockedWeapons();
    const selected = getSelectedWeapon();
    if (selected !== 'none')
      this.content?.add(
        createCrispButton(this, {
          x: 845,
          y: 108,
          width: 112,
          height: 24,
          label: 'Снять оружие',
          fontSize: 11,
          onClick: () => {
            setSelectedWeapon('none');
            this.renderContent();
          },
        })
      );
    const subTabs: Array<['SHOP' | 'TROPHY', string]> = [
      ['SHOP', t('shopAxes', 'ОБЫЧНЫЕ ТОПОРЫ (4)')],
      ['TROPHY', t('trophyAxes', '🏆 ТРОФЕИ ЧЕМПИОНАТА (3)')],
    ];
    subTabs.forEach(([subTab, label], index) => {
      this.content?.add(
        createCrispButton(this, {
          x: 200 + index * 280,
          y: 140,
          width: 260,
          height: 30,
          label,
          fontSize: 11,
          fillColor:
            this.axesSubTab === subTab
              ? subTab === 'TROPHY'
                ? 0x581c87
                : 0x7c2d12
              : 0x101a2c,
          borderColor: this.axesSubTab === subTab ? 0xe879f9 : 0x38bdf8,
          onClick: () => {
            this.axesSubTab = subTab;
            this.renderContent();
          },
        })
      );
    });
    if (this.axesSubTab === 'TROPHY') {
      const knockbackRoman: Record<number, string> = { 1: 'I', 2: 'II', 3: 'III' };
      TROPHY_AXES.forEach((weapon, index) => {
        const x = 260 + (index % 2) * 440,
          y = 252 + Math.floor(index / 2) * 205;
        this.card(x, y, 390, 176, 0x2a1546);
        this.content?.add(this.add.image(x - 135, y - 8, weapon.id).setScale(1.35));
        this.content?.add(
          createCrispText(this, x - 82, y - 68, weapon.nameRu, {
            fontSize: '15px',
            color: weapon.colorHex,
          })
        );
        this.content?.add(
          createCrispText(
            this,
            x - 82,
            y - 40,
            `⚔ Урон: ${weapon.damage} • Радиус: ${weapon.range} • Отбрасывание ${knockbackRoman[weapon.knockbackLevel ?? 1]}: ${weapon.knockback}`,
            { fontSize: '10px', color: '#ffd166' }
          )
        );
        this.content?.add(
          createCrispText(
            this,
            x - 82,
            y - 13,
            `${weapon.rarityRu} • ТРОФЕЙ • Шанс в Чемпионате: ${Number(((weapon.dropChance ?? 0) * 100).toFixed(1))}%`,
            { fontSize: '10px', color: '#f0abfc' }
          )
        );
        this.content?.add(
          createCrispText(this, x - 82, y + 7, weapon.descriptionRu, {
            fontSize: '10px',
            color: '#bae6fd',
            fontFamily: 'Rubik, Arial',
            wordWrap: { width: 210 },
          })
        );
        const isOwned = owned.includes(weapon.id as WeaponTier);
        if (!isOwned) {
          this.content?.add(
            createCrispText(this, x, y + 48, '🏆 ТОЛЬКО ЗА ЧЕМПИОНАТ • НЕЛЬЗЯ КУПИТЬ', {
              fontSize: '10px',
              color: '#e879f9',
            }).setOrigin(0.5, 0)
          );
        } else {
          const label = selected === weapon.id ? 'В РУКАХ ✓' : 'ВЗЯТЬ';
          this.actionButton(x + 88, y + 58, label, selected !== weapon.id, () => {
            const result = purchaseWeapon(weapon.id as WeaponTier, weapon.price);
            if (!result.ok) return this.flashBank();
            soundEngine.playBuy();
            this.refreshBank();
            this.renderContent();
          });
        }
      });
      return;
    }
    AXES.forEach((weapon, index) => {
      const x = 260 + (index % 2) * 440,
        y = 252 + Math.floor(index / 2) * 205;
      this.card(x, y, 390, 176);
      this.content?.add(this.add.image(x - 135, y - 8, weapon.id).setScale(1.35));
      this.content?.add(
        createCrispText(this, x - 82, y - 68, weapon.nameRu, {
          fontSize: '17px',
          color: weapon.colorHex,
        })
      );
      this.content?.add(
        createCrispText(
          this,
          x - 82,
          y - 40,
          `⚔ Урон: ${weapon.damage} • Радиус: ${weapon.range} • Отброс: ${weapon.knockback}`,
          { fontSize: '11px', color: '#ffd166' }
        )
      );
      this.content?.add(
        createCrispText(
          this,
          x - 82,
          y - 13,
          `${weapon.rarityRu} • Дроп за победу: ${Number(((weapon.dropChance ?? 0) * 100).toFixed(1))}%`,
          { fontSize: '10px', color: '#f0abfc' }
        )
      );
      this.content?.add(
        createCrispText(this, x - 82, y + 7, weapon.descriptionRu, {
          fontSize: '10px',
          color: '#bae6fd',
          fontFamily: 'Rubik, Arial',
          wordWrap: { width: 210 },
        })
      );
      const isOwned = owned.includes(weapon.id as WeaponTier);
      const label =
        selected === weapon.id ? 'В РУКАХ ✓' : isOwned ? 'ВЗЯТЬ' : `КУПИТЬ • 🪙 ${weapon.price}`;
      this.actionButton(x + 88, y + 58, label, selected !== weapon.id, () => {
        const result = purchaseWeapon(weapon.id as WeaponTier, weapon.price);
        if (!result.ok) return this.flashBank();
        soundEngine.playBuy();
        this.refreshBank();
        this.renderContent();
      });
    });
  }

  private renderAchievements(): void {
    const unlocked = getAchievements();
    ACHIEVEMENTS.forEach((achievement, index) => {
      const x = 250 + (index % 2) * 420,
        y = 132 + Math.floor(index / 2) * 64;
      const done = unlocked.includes(achievement.id);
      this.card(x, y, 390, 54, done ? 0x17351f : 0x101a2c);
      this.content?.add(
        createCrispText(this, x - 176, y - 24, achievement.icon, { fontSize: '20px' })
      );
      this.content?.add(
        createCrispText(this, x - 136, y - 20, achievement.nameRu, {
          fontSize: '13px',
          color: done ? '#86efac' : '#fff7ed',
        })
      );
      this.content?.add(
        createCrispText(
          this,
          x - 136,
          y + 1,
          `${achievement.descriptionRu} • +${achievement.rewardCoins}🪙`,
          {
            fontSize: '9.5px',
            color: '#bae6fd',
            fontFamily: 'Rubik, Arial',
            wordWrap: { width: 300 },
          }
        )
      );
      if (done)
        this.content?.add(
          createCrispText(this, x + 154, y - 11, '✓', { fontSize: '22px', color: '#4ade80' })
        );
    });
  }

  private card(x: number, y: number, w: number, h: number, fill = 0x101a2c): void {
    const g = this.add.graphics();
    g.fillStyle(fill, 0.9).fillRoundedRect(x - w / 2, y - h / 2, w, h, 15);
    g.lineStyle(2, 0x38bdf8, 0.22).strokeRoundedRect(x - w / 2, y - h / 2, w, h, 15);
    this.content?.add(g);
  }
}
