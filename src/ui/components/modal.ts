import { clear, h } from '../dom.ts';
import { FocusScope } from '../focus.ts';

export interface ModalOptions {
  title?: string;
  body: Node | string;
  /** Footer buttons, e.g. built with btn() from './button.ts'. */
  actions?: HTMLElement[];
  onClose?: () => void;
}

export interface ModalHandle {
  el: HTMLDivElement;
  panel: HTMLElement;
  close(): void;
}

/**
 * Opens an .el-modal in #ui-root (fallback: document.body).
 * Initial focus goes to the first [data-primary]/.el-btn--primary in the panel;
 * Escape and gamepad B close it via a panel-scoped FocusScope.
 */
export function openModal(options: ModalOptions, host: HTMLElement | null = null): ModalHandle {
  const mount = host ?? document.getElementById('ui-root') ?? document.body;

  const panelParts: Array<Node | string> = [];
  if (options.title) panelParts.push(h('h2', { class: 'el-modal__title' }, options.title));
  panelParts.push(
    h(
      'div',
      { class: 'el-modal__body' },
      typeof options.body === 'string' ? options.body : options.body
    )
  );
  if (options.actions && options.actions.length > 0) {
    panelParts.push(h('div', { class: 'el-modal__footer' }, ...options.actions));
  }
  const panel = h(
    'div',
    { class: 'el-modal__panel', role: 'dialog', 'aria-modal': 'true' },
    ...panelParts
  );
  if (options.title) panel.setAttribute('aria-label', options.title);

  let closed = false;
  const scope = new FocusScope(panel, { onBack: () => handle.close() });

  const backdrop = h(
    'div',
    {
      class: 'el-modal',
      onClick: (event: Event) => {
        if (event.target === backdrop) handle.close();
      },
    },
    panel
  );

  const handle: ModalHandle = {
    el: backdrop,
    panel,
    close(): void {
      if (closed) return;
      closed = true;
      scope.detach();
      backdrop.remove();
      clear(backdrop);
      options.onClose?.();
    },
  };

  mount.append(backdrop);
  scope.attach();
  return handle;
}
