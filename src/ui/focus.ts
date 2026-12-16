/*
 * FocusScope — keyboard + gamepad navigation for DOM hub screens (game-ui-ux rules).
 * Arrows/D-pad/stick move focus spatially, Enter or gamepad A activates,
 * Escape or gamepad B calls onBack. On attach, focus goes to the primary action.
 */

export interface FocusScopeOptions {
  /** Element or selector to focus on attach. Default: primary selector, then first focusable. */
  initialFocus?: string | HTMLElement;
  /** Called on Escape / gamepad B. */
  onBack?: () => void;
  /** Wrap around at edges instead of clamping. Default true. */
  wrap?: boolean;
  /** Keep Tab cycling inside the container. Default true. */
  trapTab?: boolean;
  /** Poll gamepads. Default true. */
  gamepad?: boolean;
  /** Selector for the primary action. Default '[data-primary], .el-btn--primary'. */
  primarySelector?: string;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled):not([type="hidden"])',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const DEFAULT_PRIMARY_SELECTOR = '[data-primary], .el-btn--primary';
const STICK_DEADZONE = 0.55;
const REPEAT_MS = 170;

type Direction = 'up' | 'down' | 'left' | 'right';

const DIRECTION_VECTORS: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

function isTextEntry(el: HTMLElement): boolean {
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    // Range/checkbox/radio keep native arrow behavior for range; others are spatial-navigable.
    return !['range', 'checkbox', 'radio', 'button', 'submit'].includes(type);
  }
  return false;
}

export class FocusScope {
  readonly container: HTMLElement;
  private readonly options: FocusScopeOptions;
  private attached = false;
  private currentEl: HTMLElement | null = null;
  private rafId = 0;
  private lastButtons: boolean[] = [];
  private heldDirection: Direction | null = null;
  private nextRepeatAt = 0;

  constructor(container: HTMLElement, options: FocusScopeOptions = {}) {
    this.container = container;
    this.options = options;
  }

  attach(): this {
    if (this.attached) return this;
    this.attached = true;
    this.container.addEventListener('keydown', this.onKeyDown);
    this.container.addEventListener('focusin', this.onFocusIn);
    if (this.options.gamepad !== false) this.startGamepadLoop();
    this.focusInitial();
    return this;
  }

  detach(): void {
    if (!this.attached) return;
    this.attached = false;
    this.container.removeEventListener('keydown', this.onKeyDown);
    this.container.removeEventListener('focusin', this.onFocusIn);
    cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.heldDirection = null;
    this.lastButtons = [];
  }

  /** Alias for detach(), for mount/unmount symmetry in screens. */
  destroy(): void {
    this.detach();
  }

  focusables(): HTMLElement[] {
    const found = Array.from(this.container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
    return found.filter((el) => this.isVisible(el) && !el.closest('[aria-hidden="true"]'));
  }

  current(): HTMLElement | null {
    const active = document.activeElement;
    if (active instanceof HTMLElement && this.container.contains(active)) {
      this.currentEl = active;
      return active;
    }
    return this.currentEl && this.container.contains(this.currentEl) ? this.currentEl : null;
  }

  focusElement(el: HTMLElement): boolean {
    if (!this.container.contains(el)) return false;
    el.focus();
    this.currentEl = document.activeElement === el ? el : el;
    return true;
  }

  focusPrimary(): boolean {
    const selector = this.options.primarySelector ?? DEFAULT_PRIMARY_SELECTOR;
    const primary = this.container.querySelector<HTMLElement>(selector);
    if (primary && this.isFocusableCandidate(primary)) return this.focusElement(primary);
    return this.focusFirst();
  }

  focusFirst(): boolean {
    const [first] = this.focusables();
    if (first) return this.focusElement(first);
    if (this.container.tabIndex === -1) {
      this.container.focus();
      return true;
    }
    return false;
  }

  move(direction: Direction): boolean {
    const items = this.focusables();
    if (items.length === 0) return false;
    const from = this.current() ?? items[0];
    if (!items.includes(from)) return this.focusElement(items[0]);

    const next = this.nearestInDirection(from, items, direction);
    if (next) return this.focusElement(next);
    if (this.options.wrap !== false) {
      const fallback =
        direction === 'down' || direction === 'right' ? items[0] : items[items.length - 1];
      if (fallback !== from) return this.focusElement(fallback);
    }
    return false;
  }

  private focusInitial(): void {
    const { initialFocus } = this.options;
    if (typeof initialFocus === 'string') {
      const el = this.container.querySelector<HTMLElement>(initialFocus);
      if (el && this.isFocusableCandidate(el)) {
        this.focusElement(el);
        return;
      }
    } else if (initialFocus instanceof HTMLElement && this.isFocusableCandidate(initialFocus)) {
      this.focusElement(initialFocus);
      return;
    }
    this.focusPrimary();
  }

  private isFocusableCandidate(el: HTMLElement): boolean {
    if (!this.container.contains(el)) return false;
    if ('disabled' in el && (el as HTMLButtonElement).disabled) return false;
    return this.isVisible(el);
  }

  private isVisible(el: HTMLElement): boolean {
    return el.getClientRects().length > 0;
  }

  private nearestInDirection(
    from: HTMLElement,
    items: HTMLElement[],
    direction: Direction
  ): HTMLElement | null {
    const origin = from.getBoundingClientRect();
    const ocx = origin.left + origin.width / 2;
    const ocy = origin.top + origin.height / 2;
    const { x: vx, y: vy } = DIRECTION_VECTORS[direction];

    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const item of items) {
      if (item === from) continue;
      const rect = item.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const primary = (cx - ocx) * vx + (cy - ocy) * vy;
      if (primary <= 2) continue;
      const cross = Math.abs((cx - ocx) * vy - (cy - ocy) * vx);
      const score = primary + cross * 2;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  private onFocusIn = (event: FocusEvent): void => {
    if (event.target instanceof HTMLElement) this.currentEl = event.target;
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target instanceof HTMLElement ? event.target : null;

    if (event.key === 'Escape') {
      if (this.options.onBack) {
        event.preventDefault();
        this.options.onBack();
      }
      return;
    }

    if (event.key === 'Tab' && this.options.trapTab !== false) {
      const items = this.focusables();
      if (items.length === 0) return;
      const active = this.current();
      const index = active ? items.indexOf(active) : -1;
      event.preventDefault();
      if (event.shiftKey) {
        this.focusElement(index <= 0 ? items[items.length - 1] : items[index - 1]);
      } else {
        this.focusElement(index === -1 || index === items.length - 1 ? items[0] : items[index + 1]);
      }
      return;
    }

    if (target && isTextEntry(target)) return;

    const dir = keyToDirection(event.key);
    if (dir) {
      event.preventDefault();
      if (!this.current()) this.focusPrimary();
      else this.move(dir);
      return;
    }

    if (event.key === 'Home' || event.key === 'End') {
      const items = this.focusables();
      if (items.length === 0) return;
      event.preventDefault();
      this.focusElement(event.key === 'Home' ? items[0] : items[items.length - 1]);
      return;
    }

    // Non-native role=button elements: Enter/Space activate.
    if ((event.key === 'Enter' || event.key === ' ') && target) {
      const activatable = target.closest<HTMLElement>('[role="button"]');
      if (activatable && activatable !== target.closest('button, a, input, select, textarea')) {
        event.preventDefault();
        activatable.click();
      }
    }
  };

  private startGamepadLoop(): void {
    const poll = (): void => {
      if (!this.attached) return;
      this.rafId = requestAnimationFrame(poll);
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads).find((p): p is Gamepad => p !== null);
      if (!pad) {
        this.heldDirection = null;
        this.lastButtons = [];
        return;
      }
      this.pollGamepad(pad);
    };
    this.rafId = requestAnimationFrame(poll);
  }

  private pollGamepad(pad: Gamepad): void {
    const pressedNow = pad.buttons.map((b) => b.pressed);
    const edge = (index: number): boolean => pressedNow[index] === true && !this.lastButtons[index];
    this.lastButtons = pressedNow;

    if (edge(1)) {
      // B / Circle = back.
      this.options.onBack?.();
      return;
    }
    if (edge(0)) {
      // A / Cross = confirm.
      const active = this.current();
      if (active) active.click();
      else this.focusPrimary();
      return;
    }

    const direction = this.gamepadDirection(pad);
    if (!direction) {
      this.heldDirection = null;
      return;
    }
    const now = performance.now();
    if (direction !== this.heldDirection) {
      this.heldDirection = direction;
      this.nextRepeatAt = now + REPEAT_MS;
      this.moveOrInitial(direction);
    } else if (now >= this.nextRepeatAt) {
      this.nextRepeatAt = now + REPEAT_MS;
      this.moveOrInitial(direction);
    }
  }

  private moveOrInitial(direction: Direction): void {
    if (!this.current()) this.focusPrimary();
    else this.move(direction);
  }

  private gamepadDirection(pad: Gamepad): Direction | null {
    if (pad.buttons[12]?.pressed) return 'up';
    if (pad.buttons[13]?.pressed) return 'down';
    if (pad.buttons[14]?.pressed) return 'left';
    if (pad.buttons[15]?.pressed) return 'right';
    const ax = pad.axes[0] ?? 0;
    const ay = pad.axes[1] ?? 0;
    if (Math.abs(ay) >= STICK_DEADZONE && Math.abs(ay) >= Math.abs(ax))
      return ay < 0 ? 'up' : 'down';
    if (Math.abs(ax) >= STICK_DEADZONE) return ax < 0 ? 'left' : 'right';
    return null;
  }
}

function keyToDirection(key: string): Direction | null {
  switch (key) {
    case 'ArrowUp':
      return 'up';
    case 'ArrowDown':
      return 'down';
    case 'ArrowLeft':
      return 'left';
    case 'ArrowRight':
      return 'right';
    default:
      return null;
  }
}

/** Create and attach a FocusScope in one call. Remember to detach() on unmount. */
export function createFocusScope(
  container: HTMLElement,
  options: FocusScopeOptions = {}
): FocusScope {
  return new FocusScope(container, options).attach();
}
