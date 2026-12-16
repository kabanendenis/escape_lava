import { getProfileSummary } from '../../core/profile';
import { t } from '../../core/i18n';
import { continueLast } from '../../app/launcher';
import { MODES } from '../../modes/registry';
import { navigate, registerScreen, back } from '../../app/router';
import type { ScreenInstance } from '../../app/router';
import { h, icon } from '../dom';
import { FocusScope } from '../focus';

// App-shell owns this file. Wave1 ships the Home placeholder below (static, inline);
// detailed screens land in wave2 (screens-hub / screens-meta / screens-arsenal).
// Expected wave2 modules next to this file, each exporting register() that calls
// registerScreen(id, factory):
//   ./play.ts (ids: play, setup) · ./arsenal.ts (arsenal)
//   ./records.ts (records) · ./profile.ts (profile) · ./settings.ts (settings)
//   ./home.ts (home — replaces this placeholder when screens-hub lands it)
// The glob is eager but pattern-based: missing files simply match nothing, so the
// build never breaks on a screen that has not landed yet.
const wave2Modules = import.meta.glob(['./*.ts', '!./index.ts', '!./*.test.ts'], {
  eager: true,
}) as Record<string, { register?: () => void }>;

let registered = false;

function canContinue(): boolean {
  try {
    const last = getProfileSummary().lastModeId;
    return last !== null && MODES.some((m) => m.id === last);
  } catch {
    return false;
  }
}

/** Minimal wave1 Home: app title + Continue/Play + nav to the meta screens. */
function createHomeScreen(): ScreenInstance {
  const playButton = h(
    'button',
    {
      class: 'el-btn el-btn--primary el-btn--lg el-btn--block',
      onClick: () => navigate('play'),
    },
    icon('play'),
    h('span', null, t('nav.play')),
  );

  const navButton = (
    labelKey: string,
    iconName: string,
    onClick: () => void,
    disabled = false,
  ) =>
    h(
      'button',
      {
        class: 'el-btn el-btn--secondary el-btn--block',
        disabled,
        onClick,
      },
      icon(iconName),
      h('span', null, t(labelKey)),
    );

  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t('app.title') },
    h(
      'header',
      { class: 'el-screen__header' },
      h('p', { class: 'el-overline' }, t('app.title')),
      h('h1', { class: 'el-display-lg' }, t('app.title')),
    ),
    h(
      'div',
      { class: 'el-screen__body' },
      h(
        'div',
        { class: 'el-stack' },
        navButton('nav.continue', 'history', () => void continueLast(), !canContinue()),
        playButton,
        navButton('nav.arsenal', 'swords', () => navigate('arsenal')),
        navButton('nav.records', 'trophy', () => navigate('records')),
        navButton('nav.profile', 'user', () => navigate('profile')),
        navButton('nav.settings', 'settings', () => navigate('settings')),
      ),
    ),
  );

  // FocusScope (design-system): primary button focused on open, arrows/D-pad
  // move focus, Enter/A activates, Esc/B goes back.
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

/** Register every screen. Idempotent; called by initHub()/showHub() before first navigation. */
export function registerScreens(): void {
  if (registered) return;
  registered = true;
  registerScreen('home', () => createHomeScreen());
  // Wave2 screens (when present) register themselves after this placeholder,
  // so a real home.ts from screens-hub would replace the placeholder above.
  for (const mod of Object.values(wave2Modules)) {
    try {
      mod?.register?.();
    } catch {
      // A broken wave2 module must not take the whole hub down.
    }
  }
}
