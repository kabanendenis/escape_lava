import { launchMode } from '../../app/launcher';
import { back, currentScreen, navigate, registerScreen } from '../../app/router';
import type { ScreenInstance, ScreenParams } from '../../app/router';
import { formatNumber, t } from '../../core/i18n';
import { getPersonalBest } from '../../core/profile';
import { formatTime } from '../../game/utils/storage';
import { getModesByCategory } from '../../modes/registry';
import { MODE_CATEGORIES } from '../../modes/types';
import type { ModeCategory, ModeDescriptor } from '../../modes/types';
import { btn } from '../components/button';
import { card } from '../components/card';
import { clear, h } from '../dom';
import { FocusScope } from '../focus';

function isCategory(value: unknown): value is ModeCategory {
  return typeof value === 'string' && MODE_CATEGORIES.some((c) => c.id === value);
}

function formatBest(mode: ModeDescriptor): string | null {
  if (mode.recordFormat === 'none') return null;
  let best: ReturnType<typeof getPersonalBest>;
  try {
    best = getPersonalBest(mode.recordsKey);
  } catch {
    return null;
  }
  if (!best) return null;
  switch (mode.recordFormat) {
    case 'time':
      return formatTime(best.value, true);
    case 'distance':
      return `${formatNumber(best.value)} ${t('common.meters')}`;
    case 'floor':
      return `${formatNumber(best.value)} ${t('common.floors')}`;
    case 'placement':
      return `#${formatNumber(best.value)}`;
    default:
      return null;
  }
}

function createPlayScreen(params: ScreenParams): ScreenInstance {
  let active: ModeCategory = isCategory(params.category) ? params.category : 'solo';

  const grid = h('div', { class: 'el-grid', 'aria-label': t('play.modes') });
  const descEl = h('p', { class: 'el-caption' });
  const tabButtons = new Map<ModeCategory, HTMLButtonElement>();

  function selectMode(mode: ModeDescriptor): void {
    if (mode.setup.length > 0) {
      navigate('setup', { modeId: mode.id, category: mode.category });
    } else {
      launchMode(mode.id, {});
    }
  }

  function renderCards(): void {
    clear(grid);
    for (const mode of getModesByCategory(active)) {
      const best = formatBest(mode);
      const meta: Array<string | Node> = best
        ? [h('span', null, `${t('play.best')}: ${best}`)]
        : [];
      grid.append(
        card({
          title: t(mode.titleKey),
          desc: t(mode.descriptionKey),
          media: mode.icon,
          meta,
          onSelect: () => selectMode(mode),
        }),
      );
    }
    const activeCategory = MODE_CATEGORIES.find((c) => c.id === active);
    descEl.textContent = activeCategory ? t(activeCategory.descriptionKey) : '';
  }

  function setCategory(category: ModeCategory): void {
    active = category;
    for (const [id, button] of tabButtons) {
      const selected = id === active;
      button.setAttribute('aria-selected', selected ? 'true' : 'false');
      if (selected) button.setAttribute('data-primary', '');
      else button.removeAttribute('data-primary');
    }
    renderCards();
  }

  const tabs = h(
    'div',
    { class: 'el-tabs', role: 'tablist', 'aria-label': t('play.category') },
    ...MODE_CATEGORIES.map((category) => {
      const selected = category.id === active;
      const tab = h(
        'button',
        {
          type: 'button',
          class: 'el-tab',
          role: 'tab',
          'aria-selected': selected ? 'true' : 'false',
          dataset: selected ? { primary: '' } : undefined,
          onClick: () => setCategory(category.id),
        },
        t(category.titleKey),
      );
      tabButtons.set(category.id, tab);
      return tab;
    }),
  );

  function goHome(): void {
    back();
    if (currentScreen() === 'play') navigate('home');
  }

  const backButton = btn({
    variant: 'ghost',
    iconName: 'arrow-left',
    iconOnly: false,
    label: t('nav.back'),
    onClick: () => goHome(),
  });

  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t('play.title') },
    h(
      'header',
      { class: 'el-screen__header' },
      backButton,
      h(
        'div',
        { class: 'el-stack el-stack--sm' },
        h('h1', { class: 'el-title' }, t('play.title')),
        descEl,
      ),
    ),
    h(
      'div',
      { class: 'el-screen__body' },
      h('div', { class: 'el-screen__inner el-stack' }, tabs, grid),
    ),
  );

  renderCards();

  const scope = new FocusScope(el, {
    onBack: () => goHome(),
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
  registerScreen('play', (params) => createPlayScreen(params));
}
