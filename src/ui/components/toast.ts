import { h, icon } from '../dom.ts';

export type ToastVariant = 'default' | 'success' | 'danger';

export interface ToastOptions {
  variant?: ToastVariant;
  iconName?: string;
  /** Auto-dismiss delay. Default 4000ms; 0 disables. */
  timeoutMs?: number;
  host?: HTMLElement | null;
}

function toastHost(host: HTMLElement | null): HTMLElement {
  if (host) return host;
  const existing = document.querySelector<HTMLElement>('.el-toast-host');
  if (existing) return existing;
  const created = h('div', { class: 'el-toast-host', 'aria-live': 'polite' });
  (document.getElementById('ui-root') ?? document.body).append(created);
  return created;
}

/** Shows an .el-toast in the single .el-toast-host; auto-dismisses after timeoutMs. */
export function toast(message: string, options: ToastOptions = {}): HTMLDivElement {
  const variant = options.variant ?? 'default';
  const classes = ['el-toast'];
  if (variant !== 'default') classes.push(`el-toast--${variant}`);
  const iconName =
    options.iconName ?? (variant === 'success' ? 'check' : variant === 'danger' ? 'x' : 'info');

  let timer = 0;
  const el = h(
    'div',
    {
      class: classes.join(' '),
      role: variant === 'danger' ? 'alert' : 'status',
      onClick: () => dismiss(),
    },
    icon(iconName, 18),
    h('span', null, message)
  );

  function dismiss(): void {
    window.clearTimeout(timer);
    el.remove();
  }

  const timeoutMs = options.timeoutMs ?? 4000;
  if (timeoutMs > 0) timer = window.setTimeout(dismiss, timeoutMs);

  toastHost(options.host ?? null).append(el);
  return el;
}
