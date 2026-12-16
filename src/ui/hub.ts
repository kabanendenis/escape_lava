import { currentScreen, hideAll, navigate, refresh, setUiRoot } from '../app/router';
import type { ScreenId } from '../app/router';
import { getSettings } from '../core/profile';
import { onLangChange } from '../core/i18n';
import { registerScreens } from './screens/index';

// DOM hub host. Owns the #ui-root element that sits above the Phaser canvas
// (see index.html) and the show/hide lifecycle used by MenuScene and main.ts.

let rootEl: HTMLElement | null = null;
let initialized = false;

function ensureUiRoot(): HTMLElement {
  if (rootEl && document.body.contains(rootEl)) return rootEl;
  let el = document.getElementById('ui-root');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ui-root';
    document.body.append(el);
  }
  rootEl = el;
  setUiRoot(el);
  return el;
}

function applyTheme(): void {
  try {
    document.documentElement.dataset.theme = getSettings().theme;
  } catch {
    document.documentElement.dataset.theme = 'obsidian';
  }
}

/** Wire the hub once at startup: ui root, screen registry, theme, language refresh. */
export function initHub(): void {
  if (initialized) return;
  initialized = true;
  ensureUiRoot();
  registerScreens();
  applyTheme();
  onLangChange(() => {
    // Re-render the visible screen so every string switches language (Erik addendum §4).
    if (rootEl && !rootEl.hidden && currentScreen()) refresh();
  });
}

/** Show the hub on `screen` (default Home). Called by MenuScene.create() as a thin backdrop host. */
export function showHub(screen: ScreenId = 'home'): void {
  const root = ensureUiRoot();
  registerScreens();
  applyTheme();
  root.hidden = false;
  if (currentScreen()) {
    refresh();
  } else {
    navigate(screen);
  }
}

/** Hide the hub (a game mode is starting). History is kept by the router. */
export function hideHub(): void {
  hideAll();
  if (rootEl) rootEl.hidden = true;
}
