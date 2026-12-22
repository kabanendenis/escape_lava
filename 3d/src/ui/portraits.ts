// Drawn pictures: hero heads for the shop and for speech lines, and thumbnails of everything in the catalogue.
// Same idea as the icons: big simple shapes, a dark facet on the right side.
import { decorById, itemById, skinById, type AnyItem, type HeroId, type SkinDef, type WeaponDef } from '../core/catalog';
import { iconBody, svg, type IconName } from './icons';

const p = (fill: string, d: string, o = 1): string => `<path fill="${fill}" d="${d}"${o < 1 ? ` fill-opacity="${o}"` : ''}/>`;
const shade = (d: string, o = 0.22): string => p('#000', d, o);
const HEAD = 'M22 17h20l6 6v18l-7 8H23l-7-8V23z', HEAD_S = 'M36 17h6l6 6v18l-7 8h-9c6-7 8-22 4-32z';
const SKIN = '#f0b58c', BONE = '#efe8d6';

function head(hero: HeroId, a: string, b: string, c: string, eye: string): string {
  const skel = hero.startsWith('skeleton') || hero === 'necromancer', dark = hero === 'rogue_hooded';
  const e = (fill: string): string => p(fill, 'M24 30h5v8h-5zM35 30h5v8h-5z');
  const face = p(dark ? '#17191d' : skel ? BONE : SKIN, HEAD) + (skel ? p('#2a2523', 'M21 28h9v10l-3 2h-4l-2-3zM34 28h9v9l-2 3h-4l-3-2zM30.500 40h3l1 4h-5zM25 45h2v4h-2zM29 45h2v4h-2zM33 45h2v4h-2zM37 45h2v4h-2z') : '')
    + (skel ? (eye !== '#1c1714' ? p(eye, 'M23.500 31h4v4h-4zM36.500 31h4v4h-4z') : '') : e(eye)) + shade(HEAD_S, 0.16);
  const body = p(b, 'M10 64V56l8-6h28l8 6v8z') + p(c, 'M28 50h8l-4 7z') + shade('M32 50h14l8 6v8H32z');
  const top: Partial<Record<HeroId, string>> = {
    knight: p(a, 'M14 30V20l8-9h20l8 9v24l-6 6h-5V30H25v20h-5l-6-6z') + p(b, 'M25 28h14v3H25z') + p(c, 'M29 11V5l3-3 3 3v6z') + shade('M36 11h6l8 9v24l-6 6h-5V30h-3z'),
    barbarian: p(a, 'M14 27V17l7-8h22l7 8v10l-5-5H19z') + p(a, 'M16 36l7 5h18l7-5v9l-8 10H24l-8-10z') + p('#5a2a20', 'M28 44h8v2.500h-8z') + p(b, 'M13 17l-5-9 10 3zM51 17l5-9-10 3z') + shade('M36 9h7l7 8v10l-5-5h-7zM36 41h5l7-5v9l-8 10h-6z'),
    mage: p(a, 'M20 21L31 0l13 21z') + p(a, 'M6 24l9-5h34l9 5-9 4H15z') + p(c, 'M19 18h26v4H19z') + shade('M31 0l13 21h-6zM36 19h13l9 5-9 4H36z'),
    rogue: p('#a8432a', 'M12 48V17l9-9h22l9 9v31l-6-5V25l-7-6H25l-7 6v18z') + p('#a8432a', 'M20 24l18-9 6 9-7-3z') + p(a, 'M18 49h28l4 6-9 5H23l-9-5z') + shade('M36 8h7l9 9v31l-6-5V25l-7-6h-3z'),
    rogue_hooded: p(a, 'M10 50V22L20 8l12-4 12 4 10 14v28l-7 4V26l-7-8H24l-7 8v28z') + shade('M34 4.700L44 8l10 14v28l-7 4V26l-7-8h-4z'),
    ranger: p('#7a3a22', 'M14 29V17l8-8h20l8 8v12l-5-7H19z') + p('#5a2716', 'M24 43l8-3 8 3-3 3H27z') + p('#2f7fc4', 'M18 49h28l4 6-9 5H23l-9-5z') + shade('M36 9h6l8 8v12l-5-7h-9z'),
    engineer: p(a, 'M15 24V15l7-6h20l7 6v9z') + p(b, 'M13 22h38v4H13z') + p(c, 'M20 17h10v8H20zM34 17h10v8H34z') + p('#fff', 'M22 18h3l-3 4zM36 18h3l-3 4z', 0.6) + shade('M36 9h6l7 6v9H37z') + p('#8a2c18', 'M16 36l7 5h18l7-5v9l-8 10H24l-8-10z') + p('#4a1810', 'M28 44h8v2.500h-8z'),
    druid: p(b, 'M14 28V18l8-8h20l8 8v10l-6-6H20z') + p(a, 'M20 12L12 9 9 1l6 4 2-4 7 10zM44 12l8-3 3-8-6 4-2-4-7 10z') + p(a, 'M18 40l6 4h16l6-4v7l-8 9H26l-8-9z') + p(c, 'M29 8l3-6 3 6-3 4z') + shade('M36 44h4l6-4v7l-8 9h-4z'),
    skeleton_warrior: p(a, 'M14 27V17l8-8h20l8 8v10H14z') + p(b, 'M14 24h36v4H14z') + p(c, 'M30 9l2-7 2 7v15h-4z') + shade('M36 9h6l8 8v11H38z'),
    skeleton_rogue: p(a, 'M12 40V20l9-11h22l9 11v20l-5 2V26l-6-6H23l-6 6v16z'), skeleton_mage: p(a, 'M20 21L31 0l13 21z') + p(a, 'M6 24l9-5h34l9 5-9 4H15z'),
    necromancer: p(b, 'M10 50V22L20 8l12-4 12 4 10 14v28l-7 4V26l-7-8H24l-7 8v28z') + p(c, 'M24 18l8-4 8 4-8 4z') + shade('M34 4.700L44 8l10 14v28l-7 4V26l-7-8h-4z'),
  };
  return body + face + (top[hero] ?? '');
}

const FLAME = 'M32 -4c3 6 8 8 8 14l-4 4h-8l-4-4c0-4 3-5 4-9 2 1 3 2 4 4 1-3 1-6 0-9z';
function extras(s: SkinDef, back: boolean): string {
  const { accent: c, primary: a, secondary: b, emissive } = s.look, g = emissive?.color ?? c; let o = '';
  for (const x of s.look.accessories) {
    if (back) {
      if (x === 'wings_fire') o += p(a, 'M20 52L2 46l4-4-6-8 7 0-5-12 10 8 1-8 10 22zM44 52l18-6-4-4 6-8-7 0 5-12-10 8-1-8-10 22z') + p(g, 'M20 52L8 44l4-2-3-6 6 2zM44 52l12-8-4-2 3-6-6 2z');
      if (x === 'cape') o += p(b, 'M6 64l6-18h40l6 18z') + p(c, 'M6 64l6-18h3l-5 18z', 0.8);
      if (x === 'cat_ears') o += p(b, 'M13 20V4l12 8zM51 20V4l-12 8z') + p(c, 'M16 14V9l5 4zM48 14V9l-5 4z');
      if (x === 'crater_horns') o += p('#2a1d18', 'M18 18C6 18 3 10 5 2c4 7 9 8 16 9zM46 18c12 0 15-8 13-16-4 7-9 8-16 9z') + p(g, 'M5 2c1 4 3 6 6 7l-3 3C5 10 4 6 5 2zM59 2c-1 4-3 6-6 7l3 3c3-2 4-6 3-10z');
      if (x === 'space_helmet') o += p('#dff3ff', 'M20 8h24l10 10v26l-8 9H18l-8-9V18z', 0.55);
      continue;
    }
    if (x === 'visor') o += p('#0d1218', 'M15 27h34v11l-4 3H19l-4-3z') + p(g, 'M18 30h28v5l-3 3H21l-3-3z') + p('#fff', 'M20 31h9l-4 5h-5z', 0.55);
    if (x === 'scarf') o += p(c, 'M16 48h32l3 5-6 4H19l-6-4zM45 54l12 1-4 4 5 5H47z');
    if (x === 'flame_plume') o += p(g, FLAME) + p('#ffe08a', 'M32 5c1 3 3 4 3 7l-2 2h-2l-2-2c0-3 2-4 3-7z');
    if (x === 'headband') o += p(c, 'M15 22h34v5H15zM48 23l12-4-4 6 5 6-12-4z');
    if (x === 'space_helmet') o += `<path fill="none" stroke="${a}" stroke-width="3" d="M20 9h24l9 9v25l-8 9H19l-8-9V18z"/>` + p('#fff', 'M19 14h9l-12 13v-9z', 0.7);
    if (x === 'glow_eyes') o += s.hero.startsWith('skel') ? '' : p(g, 'M23 31h7v5l-7-2zM34 31h7v3l-7 2z');
    if (x === 'headphones') o += `<path fill="none" stroke="${c}" stroke-width="4" d="M12 32V18l8-10h24l8 10v14"/>` + p(a, 'M8 27h9v15H8zM47 27h9v15h-9z') + p(g, 'M10 30h3v9h-3zM51 30h3v9h-3z');
    if (x === 'basalt_shoulders') o += p('#4a4440', 'M2 60l4-10 10-4 6 6-4 12H2zM62 60l-4-10-10-4-6 6 4 12h16z') + p(g, 'M7 58l3-5 6-2-3 4zM57 58l-3-5-6-2 3 4z') + shade('M62 60l-4-10-10-4-6 6 4 12h16z');
    if (x === 'surf_goggles') o += p('#15302e', 'M15 27h34v11H36l-4-4-4 4H15z') + p(c, 'M18 29h11v6H18zM35 29h11v6H35z') + p('#fff', 'M19 30h5l-3 4h-2zM36 30h5l-3 4h-2z', 0.7);
    if (x === 'obsidian_crown') o += p('#191523', 'M14 18l-2-16 9 8 11-12 11 12 9-8-2 16z') + p(g, 'M32 4l4 6-4 6-4-6zM16 16h32v2H16z') + shade('M32-2l11 12 9-8-2 16H32z', 0.35);
    if (x === 'frost_crown') o += p('#bfeaff', 'M14 18l-3-14 8 6 3-10 6 9 4-11 4 11 6-9 3 10 8-6-3 14z') + p(g, 'M14 15h36v4H14z') + shade('M36-2l6 9 3-10 8 10-3 14H34z', 0.15);
  }
  return o;
}

const MAGNUS = p('#231a18', 'M10 64V54l6-6V20l8-12h16l8 12v28l6 6v10z') + p('#3a2a25', 'M20 20l6-9h12l6 9v8H20z') + p('#ff7a1a', 'M20 28l10 3v6h-7zM44 28l-10 3v6h7zM22 44l5-2 5 3 5-3 5 2-3 7H25z')
  + p('#ffd36a', 'M23 30l5 2v3h-3zM41 30l-5 2v3h3zM26 45l6 2 6-2-2 4h-8z') + p('#ff7a1a', 'M28 8l-6-10 7 5 3-7 3 7 7-5-6 10zM16 50l5 6-2 8h-2l1-7zM48 50l-5 6 2 8h2l-1-7z') + shade('M34 8h6l8 12v28l6 6v10H38z', 0.3);
const dragon = (skin: string, horn: string, belly: string, eye: string): string => p(skin, 'M14 30l6-14h24l6 14-4 16-8 10H26l-8-10z') + p(horn, 'M20 16L10 2l14 8zM44 16L54 2 40 10zM29 8l3-8 3 8-3 8z') + p(belly, 'M24 44h16l-4 10h-8z') + p(eye, 'M20 27l9 3-2 6-6-3zM44 27l-9 3 2 6 6-3z') + p('#1c0f0c', 'M25 29l2 1-1 5-2-1zM39 29l-2 1 1 5 2-1zM28 47h2v2h-2zM34 47h2v2h-2z') + shade('M34 16h10l6 14-4 16-8 10h-4z');
/** Искра: ember and coal while she is wild, orange with sea-green horns once she is a friend. */
const DRAGON = dragon('#a5261a', '#2b1512', '#ff9a2e', '#ffd23d'), ISKRA = dragon('#ee7b22', '#1f9aa0', '#fff0d8', '#8ff0ff');

/** Portrait for a speech line or a name card: a skin id, a hero id, 'magnus' or 'dragon'. */
export function portrait(id: string, cls = 'portrait'): SVGElement {
  if (id === 'magnus') return svg('0 -6 64 70', MAGNUS, cls);
  if (id === 'dragon' || id === 'iskra') return svg('0 -6 64 70', id === 'iskra' ? ISKRA : DRAGON, cls);
  const it = itemById(id) ?? itemById(`hero_${id}`), s = it?.kind === 'skin' ? it : skinById(null), l = s.look;
  const eye = l.accessories.includes('glow_eyes') || s.hero === 'rogue_hooded' ? l.emissive?.color ?? l.accent : '#1c1714';
  return svg('0 -6 64 70', extras(s, true) + head(s.hero, l.primary, l.secondary, l.accent, eye) + extras(s, false), cls);
}

const HATS: Record<string, string> = {
  ember_beanie: p('#ff5e1a', 'M12 42c0-18 8-27 20-27s20 9 20 27z') + p('#7c2d12', 'M8 42h48v11H8z') + p('#ffb703', 'M32 2l7 8-7 8-7-8z') + p('#fff', 'M16 38c1-9 4-14 8-17l-2 17z', 0.3) + shade('M32 15c12 0 20 9 20 27h4v11H36c3-14 2-28-4-38z'),
  frost_hat: p('#e0f2fe', 'M12 42c0-18 8-27 20-27s20 9 20 27z') + p('#0369a1', 'M8 42h48v11H8z') + p('#fff', 'M26 4h12l3 6-3 7H26l-3-7z') + p('#38bdf8', 'M30.500 21h3v5l4-2 1.500 3-4 2 4 2-1.500 3-4-2v5h-3v-5l-4 2-1.500-3 4-2-4-2 1.500-3 4 2z') + shade('M32 15c12 0 20 9 20 27h4v11H38c3-14 2-28-6-38z', 0.16),
  pumpkin_hat: p('#f97316', 'M8 34l6-14 10-4h16l10 4 6 14-6 14-10 5H24l-10-5z') + p('#166534', 'M28 16l2-11 7-2-1 13z') + p('#fde68a', 'M18 28l8 0-4 6zM38 28h8l-4 6zM17 38l6 3 4-2 5 3 5-3 4 2 6-3-5 9H22z') + shade('M36 16h4l10 4 6 14-6 14-10 5h-4c5-11 5-26 0-37z', 0.18),
  beach_hat: p('#fde68a', 'M2 42l14-6h32l14 6-14 9H16z') + p('#fde68a', 'M16 38c0-14 4-22 16-22s16 8 16 22z') + p('#f97316', 'M16 32h32v7H16z') + shade('M34 16c10 0 14 8 14 22l14 4-14 9H36c3-12 2-24-2-35z', 0.18),
};
const big = (name: IconName, color: string): string => `<g color="${color}" transform="translate(5 2) scale(2.25)">${iconBody(name)}</g>`;
const weaponIcon = (w: WeaponDef): IconName => (w.id === 'trident_deep' ? 'trident' : w.class === 'fists' ? 'fist' : w.class);
export const itemIcon = (it: AnyItem): IconName => (it.kind === 'skin' ? 'hero' : it.kind === 'board' ? 'board' : it.kind === 'decoration' ? it.slot : weaponIcon(it));

/** Thumbnail of any catalogue item. */
export function thumb(id: string, cls = 'thumb'): SVGElement {
  const it = itemById(id);
  if (!it || it.kind === 'skin') return portrait(id, cls);
  if (it.kind === 'weapon') {
    const fx = it.element === 'fire' ? big('fire', '#ff7a1a').replace('translate(5 2) scale(2.25)', 'translate(2 -4) scale(1.1)') : it.element === 'ice' ? big('ice', '#8fe9ff').replace('translate(5 2) scale(2.25)', 'translate(2 -2) scale(1.05)') : '';
    const cup = it.trophy ? `<g color="#ffcc3d" transform="translate(1 -4) scale(1)">${iconBody('trophy')}</g>` : '';
    return svg('0 -6 64 70', (it.glow ? `<g color="${it.glow}" opacity=".35" transform="translate(1.500 -1.500) scale(2.540)">${iconBody(weaponIcon(it))}</g>` : '') + big(weaponIcon(it), it.color) + fx + cup, cls);
  }
  if (it.kind === 'board') return svg('0 -6 64 70', p(it.glow, 'M8 62L20 44l28-28 13-4c1 8-3 14-7 18L28 56z', 0.4)
    + p(it.primary, 'M46 1c10 1 13 8 6 17L22 48C14 55 5 59 2 56s1-12 8-20L40 6c2-2 4-5 6-5z') + p(it.secondary, 'M40 6l12 12-5 5-12-12zM19 27l12 12-5 5-12-12z') + p('#fff', 'M44 4c4-1 7 0 8 3L14 42l-3-3z', 0.22) + shade('M52 18L22 48C14 55 5 59 2 56L55 5c1 4 0 9-3 13z', 0.25), cls);
  const d = decorById(id)!;
  if (d.slot === 'hat') return svg('0 -6 64 70', HATS[id] ?? big('hat', d.primary), cls);
  if (d.slot === 'garland') {
    const bulb = (x: number, y: number, c: string): string => p(d.secondary, `M${x - 3} ${y}h6v4h-6z`) + p(c, `M${x - 5} ${y + 4}h10l2 6-7 8-7-8z`) + p('#fff', `M${x - 3} ${y + 6}h3l-2 5-2-1z`, 0.6);
    return svg('0 -6 64 70', `<path fill="none" stroke="${d.secondary}" stroke-width="3.500" d="M0 4c12 26 52 26 64 0"/>` + bulb(8, 13, d.primary) + bulb(23, 22, d.accent) + bulb(41, 22, d.primary) + bulb(56, 13, d.accent), cls);
  }
  if (d.slot === 'trail') return svg('0 -6 64 70', p(d.secondary, 'M0 14h34l12 7-12 7H0zM8 30h40l16 7-16 7H8zM0 46h30l12 6-12 6H0z') + p(d.primary, 'M12 17h22l7 4-7 4H12zM22 33h26l10 4-10 4H22zM10 49h20l7 3-7 3H10z') + p(d.accent, 'M50 8l4 5-4 5-4-5zM56 50l3 4-3 4-3-4zM6 34l3 3-3 3-3-3z'), cls);
  return svg('0 -6 64 70', p(d.secondary, 'M18-2h28l16 16v28L46 58H18L2 42V14z', 0.55) + p(d.primary, 'M22 4h20l14 13v22L42 52H22L8 39V17z', 0.6) + p(d.accent, 'M27 13h10l3 3v9l-3 4H27l-3-4v-9zM20 48V36l5-5h14l5 5v12z') + p('#fff', 'M10 6l3 4-3 4-3-4zM54 42l3 4-3 4-3-4zM52 4l2 3-2 3-2-3z', 0.9), cls);
}
