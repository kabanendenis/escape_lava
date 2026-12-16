import { continueLast } from '../../app/launcher';
import { back, navigate, registerScreen } from '../../app/router';
import type { ScreenInstance } from '../../app/router';
import { formatNumber, t } from '../../core/i18n';
import { getProfileSummary } from '../../core/profile';
import type { ProfileSummary } from '../../core/profile';
import { MODES } from '../../modes/registry';
import { btn } from '../components/button';
import { progressBar } from '../components/controls';
import { h, icon } from '../dom';
import { FocusScope } from '../focus';

function safeSummary(): ProfileSummary | null {
  try {
    return getProfileSummary();
  } catch {
    return null;
  }
}

function lastModeTitle(summary: ProfileSummary | null): string | null {
  if (!summary?.lastModeId) return null;
  const mode = MODES.find((m) => m.id === summary.lastModeId);
  return mode ? t(mode.titleKey) : null;
}

function createHomeScreen(): ScreenInstance {
  const summary = safeSummary();
  const lastTitle = lastModeTitle(summary);
  const canContinue = lastTitle !== null;

  const playButton = btn({
    variant: 'primary',
    size: 'lg',
    block: true,
    primary: true,
    iconName: 'play',
    label: t('nav.play'),
    onClick: () => navigate('play'),
  });

  const continueButton = btn({
    variant: 'secondary',
    size: 'lg',
    block: true,
    iconName: 'history',
    label: t('nav.continue'),
    disabled: !canContinue,
    onClick: () => {
      void continueLast();
    },
  });

  const navButton = (labelKey: string, iconName: string, screen: Parameters<typeof navigate>[0]) =>
    btn({
      variant: 'secondary',
      block: true,
      iconName,
      label: t(labelKey),
      onClick: () => navigate(screen),
    });

  const summaryParts: Array<Node | string> = [];
  if (summary) {
    const chips = h(
      'div',
      { class: 'el-row' },
      h(
        'span',
        { class: 'el-badge el-badge--accent' },
        icon('coins', 16),
        h('span', null, `${formatNumber(summary.coins)} ${t('common.coins')}`),
      ),
      h(
        'span',
        { class: 'el-badge' },
        icon('star', 16),
        h('span', null, `${t('profile.level')} ${formatNumber(summary.level)}`),
      ),
    );
    summaryParts.push(chips);
    if (summary.xpToNext > 0) {
      summaryParts.push(
        progressBar(summary.xp / summary.xpToNext).el,
        h(
          'p',
          { class: 'el-caption' },
          `${t('profile.xp')} ${formatNumber(summary.xp)} / ${formatNumber(summary.xpToNext)}`,
        ),
      );
    }
  }

  const headerParts: Array<Node | string> = [
    h('p', { class: 'el-overline' }, t('app.title')),
    h('h1', { class: 'el-display-lg' }, t('home.title')),
    h('p', { class: 'el-subtitle' }, t('home.tagline')),
  ];
  const playerName = summary?.name.trim();
  if (playerName) {
    headerParts.push(h('p', { class: 'el-body' }, `${t('home.greeting')}, ${playerName}`));
  }

  const actions: Array<Node | string> = [continueButton];
  if (lastTitle) {
    actions.push(
      h('p', { class: 'el-caption' }, `${t('home.lastMode')}: ${lastTitle}`),
    );
  }
  actions.push(playButton, h('hr', { class: 'el-divider' }));

  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t('app.title') },
    h('header', { class: 'el-screen__header' }, h('div', { class: 'el-stack el-stack--sm' }, ...headerParts)),
    h(
      'div',
      { class: 'el-screen__body' },
      h(
        'div',
        { class: 'el-screen__inner el-stack el-stack--lg' },
        h('div', { class: 'el-stack el-stack--sm' }, ...summaryParts),
        h('div', { class: 'el-stack' }, ...actions),
        h(
          'div',
          { class: 'el-grid' },
          navButton('nav.arsenal', 'swords', 'arsenal'),
          navButton('nav.records', 'trophy', 'records'),
          navButton('nav.profile', 'user', 'profile'),
          navButton('nav.settings', 'settings', 'settings'),
        ),
      ),
    ),
  );

  const scope = new FocusScope(el, {
    initialFocus: playButton,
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
  registerScreen('home', () => createHomeScreen());
}
