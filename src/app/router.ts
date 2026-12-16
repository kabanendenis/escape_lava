// Screen router for the DOM hub. Shared contract — implementation may be refined by the "app-shell" owner
// but these exports and their signatures must stay.

export type ScreenId = 'home' | 'play' | 'setup' | 'arsenal' | 'records' | 'profile' | 'settings';

export interface ScreenParams {
  category?: string;
  modeId?: string;
  tab?: string;
  [key: string]: unknown;
}

export interface ScreenInstance {
  el: HTMLElement;
  /** Called after the element is attached. Put initial focus here. */
  mount?: () => void;
  /** Called before removal. Remove listeners here. */
  unmount?: () => void;
}

export type ScreenFactory = (params: ScreenParams) => ScreenInstance;

const factories = new Map<ScreenId, ScreenFactory>();
const history: Array<{ id: ScreenId; params: ScreenParams }> = [];
let current: { id: ScreenId; instance: ScreenInstance } | null = null;
let rootEl: HTMLElement | null = null;
const listeners = new Set<(id: ScreenId | null) => void>();

export function registerScreen(id: ScreenId, factory: ScreenFactory): void {
  factories.set(id, factory);
}

export function setUiRoot(el: HTMLElement): void {
  rootEl = el;
}

function render(id: ScreenId, params: ScreenParams): void {
  const factory = factories.get(id);
  if (!factory || !rootEl) return;
  current?.instance.unmount?.();
  current?.instance.el.remove();
  const instance = factory(params);
  rootEl.append(instance.el);
  current = { id, instance };
  instance.mount?.();
  listeners.forEach((fn) => fn(id));
}

export function navigate(id: ScreenId, params: ScreenParams = {}): void {
  // Wave1: some screens land in wave2. Navigating to an unregistered id is a
  // no-op (history untouched) instead of pushing an entry that renders nothing.
  if (!factories.has(id)) return;
  history.push({ id, params });
  render(id, params);
}

/** Replace current screen without adding history (e.g. re-render after language change). */
export function replace(id: ScreenId, params: ScreenParams = {}): void {
  if (!factories.has(id)) return;
  if (history.length) history[history.length - 1] = { id, params };
  else history.push({ id, params });
  render(id, params);
}

export function back(): void {
  if (history.length <= 1) return;
  history.pop();
  const prev = history[history.length - 1];
  render(prev.id, prev.params);
}

export function refresh(): void {
  const top = history[history.length - 1];
  if (top) render(top.id, top.params);
}

export function currentScreen(): ScreenId | null {
  return current?.id ?? null;
}

/** Remove the active screen (used when a game mode starts). History is kept. */
export function hideAll(): void {
  current?.instance.unmount?.();
  current?.instance.el.remove();
  current = null;
  listeners.forEach((fn) => fn(null));
}

export function onScreenChange(fn: (id: ScreenId | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
