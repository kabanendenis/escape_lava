// Screens of free building: all blocks and tools, the list of worlds, and what the flood has left.
import { div, h, span } from '../../ui/dom';
import { icon, type IconName } from '../../ui/icons';
import { head } from '../../ui/screens/host';
import { btn, hints, panel } from '../../ui/screens/kit';
import type { Game } from './game';
import type { Miner } from './miner';
import type { Free } from './levels/free';
import { BlockIcons } from './icons';
import { PALETTE, itemName, slot } from './items';
import { MAX_WORLDS, deleteWorld, listWorlds, type WorldMeta } from './worlds';
import { s } from './strings';

const store = new WeakMap<object, BlockIcons>();
const icons = (g: Game): BlockIcons => { let i = store.get(g.world); if (!i) store.set(g.world, (i = new BlockIcons(g.world))); return i; };

/** Everything there is. A click puts it into the slot in hand and goes back to the game. */
export function openPalette(g: Game, free: Free, m: Miner): void {
  const ui = g.ctx.ui, pic = icons(g); let name: HTMLElement;
  const say = (id: number): void => { name.textContent = itemName(id); };
  ui.screens.show<void>({
    name: 'blocks', back: (c) => c.close(),
    build: (c) => {
      name = div('fl-say', itemName(m.slot?.id ?? PALETTE[0]));
      const tool = (label: string, ic: IconName, act: () => void, stay = false): HTMLElement => btn(ui, label, () => { if (!stay) c.close(); act(); if (stay) c.refresh(); }, { icon: ic, k: label });
      const cell = (id: number): HTMLElement => h('button', { class: `fl-cell${m.slots.some((q) => q.id === id) ? ' on' : ''}`, 'data-f': true, 'data-k': `b${id}`, 'data-first': m.slot?.id === id, 'aria-label': itemName(id), onfocus: () => say(id), onpointerenter: () => say(id), onclick: () => { const have = m.slots.findIndex((q) => q.id === id); if (have >= 0) m.select(have); else m.slots[m.at] = slot(id); g.hudDirty = true; ui.sound('ok'); c.close(); } }, pic.element(id));
      return [panel('p-blocks', head(c, s('fBlocks'), s('fBlocksS')),
        div('fl-tools', tool(m.motor.flying ? s('fWalk') : s('fFly'), m.motor.flying ? 'down' : 'up', () => free.fly(m, !m.motor.flying)), tool(free.meta.night ? s('fDay') : s('fNight'), free.meta.night ? 'island' : 'star', () => free.night(!free.meta.night)), tool(s('fRelease'), 'flood', () => { void free.release(); }), tool(s('fDrain'), 'cross', () => { g.world.stopSources(); g.world.removeLava(); g.sfx('freeze', null, 0.7); }), tool(s('fWorlds'), 'globe', () => free.worlds())),
        name, div('scroll', div('fl-grid', ...PALETTE.map(cell))), hints('ok', 'back'))];
    },
  });
}
const ago = (t: number): string => { const m = Math.floor((Date.now() - t) / 60000); return m < 2 ? s('tNow') : m < 60 ? s('tMin', { n: m }) : m < 1440 ? s('tHour', { n: Math.floor(m / 60) }) : s('tDay', { n: Math.floor(m / 1440) }); };
export function openWorlds(g: Game, free: Free): void {
  void listWorlds().then((list) => {
    const ui = g.ctx.ui, pic = icons(g);
    ui.screens.show<void>({ name: 'worlds', back: (c) => c.close(), build: (c) => {
      const card = (w: WorldMeta): HTMLElement => { const here = w.id === free.meta.id, img = div('pic', w.thumb ? null : icon('block')); if (w.thumb) img.style.backgroundImage = `url(${w.thumb})`; return div('fl-wbox', h('button', { class: 'fl-world', 'data-f': true, 'data-k': w.id, 'data-first': here, onclick: () => { ui.sound('ok'); c.close(); if (!here) void free.travel({ id: w.id }); } }, img, h('strong', null, s('fWorld', { n: w.n })), span('', `${s('fMade', { n: w.made })} · ${here ? s('tHere') : ago(w.saved)}`)), here ? null : h('button', { class: 'slab mini fl-bin', 'data-f': true, 'data-k': `x${w.id}`, 'aria-label': s('fDelete'), onclick: () => { ui.sound('ok'); ask(g, w, () => { list.splice(list.indexOf(w), 1); c.refresh(); }); } }, icon('cross'))); };
      const fresh = h('button', { class: 'fl-world fresh', 'data-f': true, 'data-k': 'new', onclick: () => { ui.sound('ok'); c.close(); openStyles(g, free); } }, div('pic', icon('plus')), h('strong', null, s('fNew')), span('', s('fNewS')));
      return [panel('p-worlds', head(c, s('fWorlds'), s('fWorldsS')), div('scroll', div('fl-worlds', ...list.map(card), list.length < MAX_WORLDS ? fresh : null)), hints('ok', 'back'))];
    } });
  });
}
function ask(g: Game, w: WorldMeta, done: () => void): void {
  const ui = g.ctx.ui; ui.screens.show<void>({ name: 'confirm', back: (c) => c.close(), build: (c) => [panel('fit', head(c, s('fDeleteQ', { n: w.n }), s('fDeleteS')), div('stack', btn(ui, s('fStay'), () => c.close(), { primary: true, first: true, icon: 'check', k: 'no' }), btn(ui, s('fDelete'), () => { void deleteWorld(w.id).then(() => { c.close(); done(); }); }, { icon: 'cross', k: 'yes' })))] });
}
export function openStyles(g: Game, free: Free): void {
  const ui = g.ctx.ui, pic = icons(g); void import('./levels/free').then(({ STYLES }) => ui.screens.show<void>({ name: 'worlds', back: (c) => c.close(), build: (c) => [panel('p-worlds', head(c, s('fNew'), s('fNewQ')), div('fl-worlds', ...STYLES.map((q, i) => { const e = pic.element(q.block); e.classList.add('big'); return h('button', { class: 'fl-world', 'data-f': true, 'data-k': q.id, 'data-first': i === 0, onclick: () => { ui.sound('ok'); c.close(); void free.travel({ style: q.id }); } }, div('pic', e), h('strong', null, s(q.name))); })), hints('ok', 'back'))] }));
}
export function openFlooded(g: Game, free: Free, left: number): void {
  const ui = g.ctx.ui; ui.screens.show<void>({ name: 'flooded', build: (c) => [panel('fit', head(c, s(left >= 90 ? 'fEnd1' : left >= 50 ? 'fEnd2' : 'fEnd3'), s('fEndS', { n: left }), null, false), div('stack', btn(ui, s('fBack'), () => { c.close(); free.back(); }, { primary: true, first: true, icon: 'restart', k: 'back' }), btn(ui, s('fKeep'), () => { c.close(); free.keep(); }, { icon: 'check', k: 'keep' })))] });
}
