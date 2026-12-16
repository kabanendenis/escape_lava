import { back, registerScreen } from '../../app/router';
import type { ScreenInstance, ScreenParams } from '../../app/router';
import { formatNumber, t } from '../../core/i18n';
import { SKINS } from '../../game/config/SkinsConfig';
import { getDecorationsBySeason, isSeasonActive } from '../../game/config/DecorationsConfig';
import type { DecorationSeason } from '../../game/config/DecorationsConfig';
import { ARMORS, TROPHY_AXES, WEAPONS } from '../../game/config/GearConfig';
import type {
  ArmorDefinition,
  DecorationDefinition,
  SkinDefinition,
  WeaponDefinition,
} from '../../game/types';
import {
  buyArmorSlot,
  equipDecoration,
  getArmorPlateBonus,
  getArmorPlates,
  getArmorSlotPrice,
  getCoinBank,
  getEquippedDecorations,
  getSelectedArmor,
  getSelectedSkin,
  getSelectedWeapon,
  getUnlockedArmors,
  getUnlockedDecorations,
  getUnlockedSkins,
  getUnlockedWeapons,
  purchaseArmor,
  purchaseDecoration,
  purchaseSkin,
  purchaseWeapon,
  setSelectedArmor,
  setSelectedSkin,
  setSelectedWeapon,
  toggleArmorPlate,
  unequipDecoration,
} from '../../game/utils/storage';
import { btn, card, cardBadge, toast } from '../components';
import type { CardBadge } from '../components';
import { clear, h, icon } from '../dom';
import { FocusScope } from '../focus';

type TabId = 'skins' | 'decorations' | 'gear' | 'trophies';

const SEASONS: DecorationSeason[] = ['evergreen', 'winter', 'halloween', 'summer'];

/** RU fallbacks mirror the legacy `nameRu` pattern until i18n keys land (see report). */
const SEASON_FALLBACK: Record<DecorationSeason, string> = {
  evergreen: '',
  winter: 'Зима',
  halloween: 'Хэллоуин',
  summer: 'Лето',
};
const KIND_FALLBACK: Record<DecorationDefinition['kind'], string> = {
  hat: 'Шапка',
  trail: 'След',
  garland: 'Гирлянда',
  aura: 'Аура',
};

/** Resolve t(key) with a fallback when the key is absent from both locales. */
function loc(key: string, fallback: string): string {
  const value = t(key);
  return value === key ? fallback : value;
}

function seasonTitle(season: DecorationSeason): string {
  const fallback = season === 'evergreen' ? t('arsenal.evergreen') : SEASON_FALLBACK[season];
  return loc(`arsenal.season.${season}`, fallback);
}

function unequipLabel(): string {
  return loc('arsenal.unequip', 'Снять');
}

function activeSeasonLabel(): string {
  return loc('arsenal.activeSeason', 'Активен сейчас');
}

function trophiesLabel(): string {
  return loc('arsenal.trophies', t('menu.trophyAxes'));
}

function notEnoughHint(): HTMLParagraphElement {
  return h('p', { class: 'el-caption' }, t('menu.notEnoughCoinsEarn'));
}

/** Gradient media built from an item's primary/secondary/accent colors. */
function swatchMedia(
  primary: string,
  secondary: string,
  accent: string,
  iconName?: string,
): HTMLDivElement {
  return h(
    'div',
    {
      'aria-hidden': 'true',
      style: `height:3.5rem;border-radius:var(--el-radius-md);display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg, ${primary} 0%, ${secondary} 58%, ${accent} 100%);`,
    },
    iconName ? icon(iconName, 28) : null,
  );
}

function priceMeta(price: number): Array<Node | string> {
  return [
    h('span', { class: 'el-num' }, formatNumber(price)),
    h('span', { class: 'el-muted' }, t('common.coins')),
  ];
}

function cardFooter(button: HTMLButtonElement, showHint: boolean): HTMLDivElement {
  return h('div', { class: 'el-stack el-stack--sm' }, button, showHint ? notEnoughHint() : null);
}

/** Secondary action button tagged for focus restore after a panel re-render. */
function actionButton(options: {
  label: string;
  iconName?: string;
  disabled?: boolean;
  actionId: string;
  onClick: () => void;
}): HTMLButtonElement {
  const button = btn({
    variant: 'secondary',
    size: 'sm',
    label: options.label,
    iconName: options.iconName,
    disabled: options.disabled,
    onClick: options.onClick,
  });
  button.dataset.arsenalId = options.actionId;
  return button;
}

function equippedBadge(): CardBadge {
  return { text: t('common.equipped'), variant: 'success' };
}
function ownedBadge(): CardBadge {
  return { text: t('arsenal.owned'), variant: 'success' };
}

const TAB_DEFS: Array<{ id: TabId; iconName: string }> = [
  { id: 'skins', iconName: 'shirt' },
  { id: 'decorations', iconName: 'sparkles' },
  { id: 'gear', iconName: 'swords' },
  { id: 'trophies', iconName: 'trophy' },
];

function tabLabel(id: TabId): string {
  switch (id) {
    case 'skins':
      return t('arsenal.skins');
    case 'decorations':
      return t('arsenal.decorations');
    case 'gear':
      return t('arsenal.gear');
    case 'trophies':
      return trophiesLabel();
  }
}

function isTabId(value: string | undefined): value is TabId {
  return value === 'skins' || value === 'decorations' || value === 'gear' || value === 'trophies';
}

function createArsenalScreen(params: ScreenParams): ScreenInstance {
  let activeTab: TabId = isTabId(params.tab) ? params.tab : 'skins';
  let pendingFocusId: string | null = null;

  const coinsValue = h('span', { class: 'el-num' }, formatNumber(getCoinBank()));
  const panel = h('div', { id: 'arsenal-panel', role: 'tabpanel' });
  const tabButtons = new Map<TabId, HTMLButtonElement>();

  function renderCoins(): void {
    coinsValue.textContent = formatNumber(getCoinBank());
  }

  function renderTabs(): void {
    panel.setAttribute('aria-label', tabLabel(activeTab));
    for (const [id, button] of tabButtons) {
      button.setAttribute('aria-selected', id === activeTab ? 'true' : 'false');
      button.tabIndex = id === activeTab ? 0 : -1;
    }
  }

  function refresh(focusActionId?: string): void {
    if (focusActionId !== undefined) pendingFocusId = focusActionId;
    renderCoins();
    renderTabs();
    clear(panel);
    panel.append(buildPanel());
    restoreFocus();
  }

  function restoreFocus(): void {
    if (!pendingFocusId) return;
    const targetId = pendingFocusId;
    pendingFocusId = null;
    const candidates = panel.querySelectorAll<HTMLButtonElement>(
      `[data-arsenal-id="${targetId}"]`,
    );
    for (const candidate of candidates) {
      if (!candidate.disabled) {
        candidate.focus();
        return;
      }
    }
    tabButtons.get(activeTab)?.focus();
  }

  function failPurchase(): void {
    toast(t('menu.notEnoughCoinsEarn'), { variant: 'danger' });
    renderCoins();
  }

  // ---------- Skins ----------

  function skinCard(skin: SkinDefinition, coins: number): HTMLElement {
    const owned = getUnlockedSkins().includes(skin.id);
    const equipped = getSelectedSkin() === skin.id;
    const badge: CardBadge = equipped
      ? equippedBadge()
      : skin.price >= 3000
        ? { text: t('arsenal.premium'), variant: 'accent' }
        : owned
          ? ownedBadge()
          : { text: t('common.free'), variant: 'neutral' };
    const cantAfford = !owned && coins < skin.price;
    const button = equipped
      ? actionButton({
          label: t('common.equipped'),
          iconName: 'check',
          disabled: true,
          actionId: skin.id,
          onClick: () => undefined,
        })
      : owned
        ? actionButton({
            label: t('common.equip'),
            iconName: 'shirt',
            actionId: skin.id,
            onClick: () => {
              setSelectedSkin(skin.id);
              refresh(skin.id);
            },
          })
        : actionButton({
            label: `${t('common.buy')} · ${formatNumber(skin.price)}`,
            iconName: 'coins',
            disabled: cantAfford,
            actionId: skin.id,
            onClick: () => {
              const result = purchaseSkin(skin.id, skin.price);
              if (!result.ok) return failPurchase();
              toast(t('common.equipped'), { variant: 'success' });
              refresh(skin.id);
            },
          });
    return card({
      title: loc(skin.nameKey ?? `skin.${skin.id}.title`, skin.nameRu),
      desc: loc(skin.descriptionKey ?? `skin.${skin.id}.desc`, skin.descriptionRu),
      media: swatchMedia(skin.primaryColor, skin.secondaryColor, skin.accentColor),
      meta: priceMeta(skin.price),
      badge,
      footer: cardFooter(button, cantAfford),
      selected: equipped,
    });
  }

  function buildSkinsPanel(): HTMLElement {
    const coins = getCoinBank();
    return h(
      'div',
      { class: 'el-stack' },
      h(
        'div',
        { class: 'el-row' },
        h('h2', { class: 'el-overline' }, t('arsenal.skins')),
        h('span', { class: 'el-num el-muted' }, formatNumber(SKINS.length)),
      ),
      h('div', { class: 'el-grid' }, ...SKINS.map((skin) => skinCard(skin, coins))),
    );
  }

  // ---------- Decorations ----------

  function decorCard(decor: DecorationDefinition, coins: number): HTMLElement {
    const owned = getUnlockedDecorations().includes(decor.id);
    const equipped = getEquippedDecorations().includes(decor.id);
    const badge: CardBadge = equipped
      ? equippedBadge()
      : owned
        ? ownedBadge()
        : decor.season !== 'evergreen'
          ? { text: t('arsenal.seasonal'), variant: 'info' }
          : { text: t('arsenal.evergreen'), variant: 'neutral' };
    const cantAfford = !owned && coins < decor.price;
    // equipDecoration enforces one-per-kind; unequipDecoration removes this one.
    const button = equipped
      ? actionButton({
          label: unequipLabel(),
          iconName: 'x',
          actionId: decor.id,
          onClick: () => {
            unequipDecoration(decor.id);
            refresh(decor.id);
          },
        })
      : owned
        ? actionButton({
            label: t('common.equip'),
            iconName: 'shirt',
            actionId: decor.id,
            onClick: () => {
              if (equipDecoration(decor.id)) refresh(decor.id);
            },
          })
        : actionButton({
            label: `${t('common.buy')} · ${formatNumber(decor.price)}`,
            iconName: 'coins',
            disabled: cantAfford,
            actionId: decor.id,
            onClick: () => {
              const result = purchaseDecoration(decor.id, decor.price);
              if (!result.ok) return failPurchase();
              refresh(decor.id);
            },
          });
    return card({
      title: loc(decor.nameKey, decor.nameRu),
      desc: loc(decor.descriptionKey, decor.descriptionRu),
      media: swatchMedia(decor.primaryColor, decor.secondaryColor, decor.accentColor, 'sparkles'),
      meta: [
        ...priceMeta(decor.price),
        h(
          'span',
          { class: 'el-muted' },
          loc(`arsenal.decorKind.${decor.kind}`, KIND_FALLBACK[decor.kind]),
        ),
      ],
      badge,
      footer: cardFooter(button, cantAfford),
      selected: equipped,
    });
  }

  function buildDecorationsPanel(): HTMLElement {
    const coins = getCoinBank();
    const groups = SEASONS.map((season) => {
      const badge =
        season === 'evergreen'
          ? cardBadge({ text: t('arsenal.evergreen'), variant: 'neutral' })
          : isSeasonActive(season)
            ? cardBadge({ text: activeSeasonLabel(), variant: 'success' })
            : cardBadge({ text: t('arsenal.seasonal'), variant: 'info' });
      return h(
        'section',
        { class: 'el-stack el-stack--sm', 'aria-label': seasonTitle(season) },
        h(
          'div',
          { class: 'el-row' },
          h('h3', { class: 'el-subtitle' }, seasonTitle(season)),
          badge,
        ),
        h(
          'div',
          { class: 'el-grid' },
          ...getDecorationsBySeason(season).map((decor) => decorCard(decor, coins)),
        ),
      );
    });
    return h(
      'div',
      { class: 'el-stack el-stack--lg' },
      h(
        'div',
        { class: 'el-row' },
        h('h2', { class: 'el-overline' }, t('arsenal.decorations')),
      ),
      ...groups,
    );
  }

  // ---------- Gear (armor, armor plates, weapons) ----------

  function armorCard(armor: ArmorDefinition, coins: number): HTMLElement {
    const owned = getUnlockedArmors().includes(armor.id);
    const equipped = getSelectedArmor() === armor.id;
    const cantAfford = !owned && coins < armor.price;
    const button = equipped
      ? actionButton({
          label: t('common.equipped'),
          iconName: 'check',
          disabled: true,
          actionId: armor.id,
          onClick: () => undefined,
        })
      : owned
        ? actionButton({
            label: t('common.equip'),
            iconName: 'shield',
            actionId: armor.id,
            onClick: () => {
              setSelectedArmor(armor.id);
              refresh(armor.id);
            },
          })
        : actionButton({
            label: `${t('common.buy')} · ${formatNumber(armor.price)}`,
            iconName: 'coins',
            disabled: cantAfford,
            actionId: armor.id,
            onClick: () => {
              const result = purchaseArmor(armor.id, armor.price);
              if (!result.ok) return failPurchase();
              refresh(armor.id);
            },
          });
    return card({
      title: loc(`armor.${armor.id}.title`, armor.nameRu),
      desc: loc(`armor.${armor.id}.desc`, armor.descriptionRu),
      media: swatchMedia(armor.colorHex, armor.trimColor, armor.colorHex, 'shield'),
      meta: [
        ...priceMeta(armor.price),
        h('span', { class: 'el-num' }, `+${formatNumber(armor.defense)}`),
      ],
      badge: equipped ? equippedBadge() : owned ? ownedBadge() : undefined,
      footer: cardFooter(button, cantAfford),
      selected: equipped,
    });
  }

  function weaponCard(weapon: WeaponDefinition, coins: number): HTMLElement {
    const owned = getUnlockedWeapons().includes(weapon.id);
    const equipped = getSelectedWeapon() === weapon.id;
    const cantAfford = !owned && coins < weapon.price;
    const button = equipped
      ? actionButton({
          label: t('common.equipped'),
          iconName: 'check',
          disabled: true,
          actionId: weapon.id,
          onClick: () => undefined,
        })
      : owned
        ? actionButton({
            label: t('common.equip'),
            iconName: weapon.kind === 'axe' ? 'axe' : 'sword',
            actionId: weapon.id,
            onClick: () => {
              setSelectedWeapon(weapon.id);
              refresh(weapon.id);
            },
          })
        : actionButton({
            label: `${t('common.buy')} · ${formatNumber(weapon.price)}`,
            iconName: 'coins',
            disabled: cantAfford,
            actionId: weapon.id,
            onClick: () => {
              const result = purchaseWeapon(weapon.id, weapon.price);
              if (!result.ok) return failPurchase();
              refresh(weapon.id);
            },
          });
    return card({
      title: loc(`weapon.${weapon.id}.title`, weapon.nameRu),
      desc: loc(`weapon.${weapon.id}.desc`, weapon.descriptionRu),
      media: swatchMedia(weapon.colorHex, weapon.colorHex, weapon.colorHex, weapon.kind === 'axe' ? 'axe' : 'sword'),
      meta: [
        ...priceMeta(weapon.price),
        h('span', { class: 'el-num' }, formatNumber(weapon.damage)),
      ],
      badge: equipped ? equippedBadge() : owned ? ownedBadge() : undefined,
      footer: cardFooter(button, cantAfford),
      selected: equipped,
    });
  }

  function buildArmorPlatesSection(coins: number): HTMLElement {
    const plates = getArmorPlates();
    const nextPrice = getArmorSlotPrice(plates.length);
    const cantAfford = coins < nextPrice;
    const rows = plates.map((installed, index) => {
      const actionId = `plate-${index}`;
      const toggle = actionButton({
        label: installed ? unequipLabel() : t('common.equip'),
        iconName: installed ? 'x' : 'shield',
        actionId,
        onClick: () => {
          toggleArmorPlate(index);
          refresh(actionId);
        },
      });
      return h(
        'div',
        { class: 'el-list__row' },
        h('span', { class: 'el-list__rank el-num' }, String(index + 1)),
        h(
          'span',
          { class: 'el-list__name' },
          installed ? t('menu.plateOn') : t('menu.plateOff'),
        ),
        toggle,
      );
    });
    const buyButton = actionButton({
      label: `${loc('arsenal.addArmorPlate', '+ Пластина')} · ${formatNumber(nextPrice)}`,
      iconName: 'coins',
      disabled: cantAfford,
      actionId: 'buy-armor-slot',
      onClick: () => {
        const result = buyArmorSlot();
        if (!result.ok) return failPurchase();
        refresh(`plate-${getArmorPlates().length - 1}`);
      },
    });
    return h(
      'section',
      {
        class: 'el-stack el-stack--sm',
        'aria-label': loc('arsenal.armorPlates', t('menu.armorSlots')),
      },
      h(
        'div',
        { class: 'el-row' },
        h(
          'h3',
          { class: 'el-subtitle' },
          loc('arsenal.armorPlates', t('menu.armorSlots')),
        ),
        h('span', { class: 'el-muted' }, loc('arsenal.armorPlatesActive', 'Активных пластин')),
        h('span', { class: 'el-num' }, formatNumber(getArmorPlateBonus())),
      ),
      h('p', { class: 'el-caption' }, t('menu.armorSlotsHelp')),
      h('div', { class: 'el-list' }, ...rows),
      h(
        'div',
        { class: 'el-stack el-stack--sm' },
        buyButton,
        cantAfford ? notEnoughHint() : null,
      ),
    );
  }

  function buildGearPanel(): HTMLElement {
    const coins = getCoinBank();
    const weapons = WEAPONS.filter((weapon) => !weapon.trophyOnly);
    return h(
      'div',
      { class: 'el-stack el-stack--lg' },
      h(
        'div',
        { class: 'el-row' },
        h('h2', { class: 'el-overline' }, t('arsenal.gear')),
      ),
      h(
        'section',
        { class: 'el-stack el-stack--sm', 'aria-label': t('arsenal.armor') },
        h('h3', { class: 'el-subtitle' }, t('arsenal.armor')),
        h('div', { class: 'el-grid' }, ...ARMORS.map((armor) => armorCard(armor, coins))),
      ),
      buildArmorPlatesSection(coins),
      h(
        'section',
        { class: 'el-stack el-stack--sm', 'aria-label': t('arsenal.weapons') },
        h('h3', { class: 'el-subtitle' }, t('arsenal.weapons')),
        h('div', { class: 'el-grid' }, ...weapons.map((weapon) => weaponCard(weapon, coins))),
      ),
    );
  }

  // ---------- Trophies (mythic championship axes, cannot buy) ----------

  function trophyCard(weapon: WeaponDefinition): HTMLElement {
    const owned = getUnlockedWeapons().includes(weapon.id);
    const equipped = getSelectedWeapon() === weapon.id;
    const roman = weapon.knockbackLevel ? ['I', 'II', 'III'][weapon.knockbackLevel - 1] : '';
    const button = equipped
      ? actionButton({
          label: t('common.equipped'),
          iconName: 'check',
          disabled: true,
          actionId: weapon.id,
          onClick: () => undefined,
        })
      : owned
        ? actionButton({
            label: t('common.equip'),
            iconName: 'axe',
            actionId: weapon.id,
            onClick: () => {
              setSelectedWeapon(weapon.id);
              refresh(weapon.id);
            },
          })
        : actionButton({
            label: t('menu.cannotBuy'),
            iconName: 'lock',
            disabled: true,
            actionId: weapon.id,
            onClick: () => undefined,
          });
    const hint = owned
      ? null
      : h('p', { class: 'el-caption' }, t('menu.championshipOnly'));
    return card({
      title: loc(`weapon.${weapon.id}.title`, weapon.nameRu),
      desc: loc(`weapon.${weapon.id}.desc`, weapon.descriptionRu),
      media: swatchMedia(weapon.colorHex, weapon.colorHex, weapon.colorHex, 'trophy'),
      meta: roman ? [h('span', { class: 'el-num' }, roman)] : [],
      badge: equipped
        ? equippedBadge()
        : owned
          ? ownedBadge()
          : { text: t('common.locked'), variant: 'danger' },
      footer: h('div', { class: 'el-stack el-stack--sm' }, button, hint),
      selected: equipped,
      locked: !owned,
    });
  }

  function buildTrophiesPanel(): HTMLElement {
    return h(
      'div',
      { class: 'el-stack' },
      h(
        'div',
        { class: 'el-row' },
        h('h2', { class: 'el-overline' }, trophiesLabel()),
      ),
      h('p', { class: 'el-caption' }, t('menu.championshipOnly')),
      h('div', { class: 'el-grid' }, ...TROPHY_AXES.map((weapon) => trophyCard(weapon))),
    );
  }

  function buildPanel(): HTMLElement {
    switch (activeTab) {
      case 'skins':
        return buildSkinsPanel();
      case 'decorations':
        return buildDecorationsPanel();
      case 'gear':
        return buildGearPanel();
      case 'trophies':
        return buildTrophiesPanel();
    }
  }

  // ---------- Screen shell ----------

  // Sole primary-focus target is Back (ghost, data-primary); no buy/equip
  // button uses primary styling, per the one-primary-per-screen rule.
  const backButton = btn({
    variant: 'ghost',
    primary: true,
    iconName: 'arrow-left',
    label: t('nav.back'),
    onClick: () => back(),
  });

  const tabsNav = h(
    'nav',
    { class: 'el-tabs', role: 'tablist', 'aria-label': t('arsenal.title') },
    ...TAB_DEFS.map((def) => {
      const button = h(
        'button',
        {
          type: 'button',
          class: 'el-tab',
          role: 'tab',
          'aria-selected': def.id === activeTab ? 'true' : 'false',
          'aria-controls': 'arsenal-panel',
          tabIndex: def.id === activeTab ? 0 : -1,
          onClick: () => {
            activeTab = def.id;
            renderTabs();
            clear(panel);
            panel.append(buildPanel());
          },
        },
        icon(def.iconName, 18),
        h('span', null, tabLabel(def.id)),
      );
      tabButtons.set(def.id, button);
      return button;
    }),
  );

  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t('arsenal.title') },
    h(
      'header',
      { class: 'el-screen__header' },
      backButton,
      h(
        'div',
        { class: 'el-stack el-stack--sm' },
        h('h1', { class: 'el-title' }, t('arsenal.title')),
        h('p', { class: 'el-caption' }, t('arsenal.subtitle')),
      ),
      h(
        'div',
        { class: 'el-row', style: 'margin-left:auto' },
        icon('coins', 20),
        coinsValue,
        h('span', { class: 'el-muted' }, t('common.coins')),
      ),
    ),
    h(
      'div',
      { class: 'el-screen__body' },
      h(
        'div',
        { class: 'el-screen__inner' },
        h('div', { class: 'el-stack' }, tabsNav, panel),
      ),
    ),
  );

  renderTabs();
  panel.append(buildPanel());

  const scope = new FocusScope(el, {
    initialFocus: backButton,
    onBack: () => back(),
  });

  return {
    el,
    mount(): void {
      scope.attach();
    },
    unmount(): void {
      scope.detach();
    },
  };
}

export function register(): void {
  registerScreen('arsenal', createArsenalScreen);
}
