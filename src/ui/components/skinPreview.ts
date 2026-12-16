import { h } from '../dom.ts';
import type { SkinDefinition } from '../../game/types/game.types';

/**
 * Small character preview for a skin, drawn from the skin's own colors:
 * body/legs in secondary, helmet in primary, visor and scarf in accent,
 * plus one accessory silhouette per distinctive skin id.
 */
function accessory(id: string, accent: string, secondary: string): string {
  switch (id) {
    case 'astro_cat':
      return `<path d="M46 22 L40 8 L56 16 Z" fill="${accent}"/><path d="M74 22 L80 8 L64 16 Z" fill="${accent}"/>`;
    case 'phoenix':
    case 'crater_phoenix':
      return `<path d="M44 48 Q20 36 14 18 Q30 24 40 34 Q44 40 44 48Z" fill="${accent}"/><path d="M76 48 Q100 36 106 18 Q90 24 80 34 Q76 40 76 48Z" fill="${accent}"/>`;
    case 'lava_surfer':
      return `<ellipse cx="60" cy="82" rx="34" ry="6" fill="${accent}"/>`;
    case 'obsidian_monarch':
    case 'abyss_champion':
      return `<path d="M48 14 L54 4 L60 12 L66 4 L72 14 L72 20 L48 20 Z" fill="${accent}"/>`;
    case 'basslava':
      return `<path d="M44 30 Q60 12 76 30" fill="none" stroke="${accent}" stroke-width="5"/><rect x="40" y="26" width="8" height="14" rx="3" fill="${accent}"/><rect x="72" y="26" width="8" height="14" rx="3" fill="${accent}"/>`;
    case 'basalt_guardian':
      return `<path d="M60 44 L74 50 V66 Q74 78 60 84 Q46 78 46 66 V50 Z" fill="${secondary}" opacity="0.85"/>`;
    case 'crater_keeper':
      return `<path d="M42 34 Q60 8 78 34 L78 26 Q60 4 42 26 Z" fill="${accent}"/>`;
    case 'ninja':
      return `<rect x="44" y="24" width="32" height="6" rx="3" fill="${accent}"/><path d="M76 27 L92 22 L90 32 Z" fill="${accent}"/>`;
    case 'skeleton':
      return `<circle cx="53" cy="28" r="3.5" fill="${secondary}"/><circle cx="67" cy="28" r="3.5" fill="${secondary}"/>`;
    default:
      return `<rect x="45" y="22" width="30" height="5" rx="2.5" fill="${accent}"/>`;
  }
}

/** Inline-SVG character in the skin's colors. Decorative (`aria-hidden`). */
export function skinPreview(skin: SkinDefinition, height = '5.5rem'): HTMLDivElement {
  const { primaryColor: primary, secondaryColor: secondary, accentColor: accent } = skin;
  const svg =
    `<svg viewBox="0 0 120 90" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" aria-hidden="true">` +
    `<rect x="8" y="78" width="104" height="4" rx="2" fill="${accent}" opacity="0.35"/>` +
    accessory(skin.id, accent, secondary) +
    `<path d="M74 40 Q98 44 104 34 Q96 52 74 50 Z" fill="${accent}"/>` +
    `<rect x="52" y="58" width="6" height="18" rx="3" fill="${secondary}"/>` +
    `<rect x="62" y="58" width="6" height="18" rx="3" fill="${secondary}"/>` +
    `<rect x="48" y="40" width="24" height="22" rx="7" fill="${secondary}"/>` +
    `<rect x="48" y="52" width="24" height="5" fill="${accent}"/>` +
    `<path d="M48 44 Q38 50 40 58 L48 56 Z" fill="${secondary}"/>` +
    `<path d="M72 44 Q82 50 80 58 L72 56 Z" fill="${secondary}"/>` +
    `<circle cx="60" cy="28" r="16" fill="${primary}"/>` +
    `<rect x="48" y="24" width="24" height="8" rx="4" fill="${secondary}"/>` +
    `<circle cx="66" cy="28" r="2.4" fill="${accent}"/>` +
    `</svg>`;
  const el = h('div', {
    'aria-hidden': 'true',
    style: `height:${height};display:flex;align-items:center;justify-content:center;`,
  });
  el.innerHTML = svg;
  return el;
}
