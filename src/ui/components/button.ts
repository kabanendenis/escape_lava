import { h, icon } from '../dom.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'lg';

export interface ButtonOptions {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Lucide icon name, e.g. 'play'. See icon() in dom.ts. */
  iconName?: string;
  /** Key hint chip rendered after the label, e.g. 'Enter'. */
  kbd?: string;
  block?: boolean;
  /** Square icon-only button; ariaLabel is required for accessibility. */
  iconOnly?: boolean;
  ariaLabel?: string;
  disabled?: boolean;
  type?: 'button' | 'submit';
  /** Sets data-primary so FocusScope initial focus finds this button first. */
  primary?: boolean;
  onClick?: (event: Event) => void;
}

/** Builds an .el-btn element with the full 5-state styling from styles/controls.css. */
export function btn(options: ButtonOptions): HTMLButtonElement {
  const classes = ['el-btn'];
  if (options.variant) classes.push(`el-btn--${options.variant}`);
  if (options.size) classes.push(`el-btn--${options.size}`);
  if (options.iconOnly) classes.push('el-btn--icon');
  if (options.block) classes.push('el-btn--block');

  const children: Array<Node | string> = [];
  if (options.iconName) children.push(icon(options.iconName, options.size === 'lg' ? 24 : 20));
  if (!options.iconOnly && options.label) children.push(h('span', null, options.label));
  if (options.kbd) children.push(h('span', { class: 'el-kbd' }, options.kbd));

  return h(
    'button',
    {
      type: options.type ?? 'button',
      class: classes.join(' '),
      disabled: options.disabled === true ? true : undefined,
      'aria-label': options.iconOnly ? (options.ariaLabel ?? options.label) : options.ariaLabel,
      dataset: options.primary ? { primary: '' } : undefined,
      onClick: options.onClick,
    },
    ...children
  );
}
