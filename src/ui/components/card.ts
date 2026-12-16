import { h, icon } from '../dom.ts';

export interface CardBadge {
  text: string;
  variant?: 'accent' | 'info' | 'success' | 'danger' | 'neutral';
}

export interface CardOptions {
  title: string;
  desc?: string;
  /** Text or nodes rendered in .el-card__meta. */
  meta?: Array<string | Node>;
  badge?: CardBadge;
  /** Node, or lucide icon name rendered as a media placeholder. */
  media?: Node | string;
  footer?: Node;
  selected?: boolean;
  locked?: boolean;
  /**
   * When provided, the card renders as a <button> and onSelect fires on activation.
   * Locked cards stay focusable/clickable so screens can explain the lock.
   */
  onSelect?: () => void;
}

export function cardBadge(badge: CardBadge): HTMLSpanElement {
  const classes = ['el-badge'];
  if (badge.variant && badge.variant !== 'neutral') classes.push(`el-badge--${badge.variant}`);
  return h('span', { class: classes.join(' ') }, badge.text);
}

/** Builds an .el-card with media/title/desc/meta/footer parts. */
export function card(options: CardOptions): HTMLElement {
  const classes = ['el-card'];
  if (options.onSelect) classes.push('el-card--interactive');
  if (options.selected) classes.push('el-card--selected');
  if (options.locked) classes.push('el-card--locked');

  const parts: Array<Node | string> = [];
  if (options.media !== undefined) {
    const mediaContent =
      typeof options.media === 'string' ? icon(options.media, 40) : options.media;
    parts.push(h('div', { class: 'el-card__media', 'aria-hidden': 'true' }, mediaContent));
  }
  parts.push(h('div', { class: 'el-card__title' }, options.title));
  if (options.desc) parts.push(h('div', { class: 'el-card__desc' }, options.desc));

  const metaItems: Array<Node | string> = (options.meta ?? []).map((item) =>
    typeof item === 'string' ? h('span', null, item) : item
  );
  if (options.badge) metaItems.push(cardBadge(options.badge));
  if (metaItems.length > 0) parts.push(h('div', { class: 'el-card__meta' }, ...metaItems));
  if (options.footer) parts.push(h('div', { class: 'el-card__footer' }, options.footer));

  if (options.onSelect) {
    return h(
      'button',
      {
        type: 'button',
        class: classes.join(' '),
        'aria-pressed': options.selected ? 'true' : undefined,
        'aria-disabled': options.locked ? 'true' : undefined,
        onClick: options.onSelect,
      },
      ...parts
    );
  }
  return h('article', { class: classes.join(' ') }, ...parts);
}
