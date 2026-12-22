// Shop and wardrobe in one: everything ownable is on the shelf, bought things are put on with the same button.
//   openShop(ui, { save, tab?, view, wear, spin?, thumb? }).result     void
// The 3D hero is drawn by the game behind the transparent left part of the screen:
//   view(rect | null)    where that part is, in CSS pixels; again after every resize; null when the shop closes
//   wear(look)           what to show there now: the equipped things plus the one being looked at
//   spin(dx, dy)         the player drags the hero round
//   thumb(id)            optional picture for a tile; without it (or null) the drawn one is used
import { armourPrice, armourShield, armourTier, ARMOUR_TIERS, BOARDS, DECORATIONS, itemById, seasonNow, SKINS, tr, WEAPONS, type AnyItem, type DecorDef, type WeaponDef } from '../../core/catalog';
import { num } from '../../core/i18n';
import type { Equipped, Save } from '../../core/save';
import { div, h, replay, span, type Child } from '../dom';
import { icon, type IconName } from '../icons';
import { thumb as drawn } from '../portraits';
import { t } from '../strings';
import type { Ui } from '../ui';
import { head, type ScreenHandle } from './host';
import { btn, hints, nextTab, panel, tabs } from './kit';

export type ShopTab = 'heroes' | 'decor' | 'weapons' | 'boards' | 'armour';
export interface ShopRect { x: number; y: number; w: number; h: number }
export interface ShopProps { save: Save; tab?: ShopTab; view?: (r: ShopRect | null) => void; wear?: (look: Equipped & { armour: number; tab: ShopTab }) => void; spin?: (dx: number, dy: number) => void; thumb?: (id: string) => Node | null }

const TABS: [ShopTab, IconName][] = [['heroes', 'hero'], ['decor', 'hat'], ['weapons', 'sword'], ['boards', 'board'], ['armour', 'armor']];
const SEASON_ICON: Partial<Record<DecorDef['season'], IconName>> = { winter: 'ice', halloween: 'skull', summer: 'fire' };

function shelf(tab: ShopTab): AnyItem[] {
  if (tab === 'heroes') return [...SKINS].sort((a, b) => Number(a.plain) - Number(b.plain)); // the bright ones first: something to wish for at the first look
  if (tab === 'boards') return [...BOARDS];
  if (tab === 'weapons') return [...WEAPONS];
  const now = seasonNow(), rank = (d: DecorDef): number => (d.season === now ? 0 : d.season === 'evergreen' ? 1 : 2);
  return tab === 'decor' ? [...(DECORATIONS as readonly DecorDef[])].sort((a, b) => rank(a) - rank(b)) : [];
}
const meter = (name: string, v: number): HTMLElement => div('meter', span('', name), div('meter-t', h('i', { style: `transform:scaleX(${Math.max(0.04, Math.min(1, v)).toFixed(3)})` })));
function stats(it: AnyItem): Child[] {
  if (it.kind === 'weapon') { const w: WeaponDef = it; return [meter(t('damage'), w.damage / 34), meter(t('speed'), w.speed / 2.2), meter(t('reach'), (w.reach - 1) / 2.6), meter(t('knock'), w.knockback / 3)]; }
  if (it.kind === 'board') { const f = (v: number): number => 0.5 + (v - 1) * 2.6; return [meter(t('speed'), 0.5 + (it.speed - 1) * 7), meter(t('turn'), f(it.turn) + 0.08), meter(t('boost'), f(it.boost) + 0.08), meter(t('weight'), f(it.weight))]; }
  return [];
}

export function openShop(ui: Ui, o: ShopProps): ScreenHandle<void> {
  const { save } = o; let tab: ShopTab = o.tab ?? 'heroes', sel: string | null = null, watch: ResizeObserver | null = null;
  const worn = (tb: ShopTab): string | undefined => { const e = save.data.equipped; return tb === 'heroes' ? e.skin : tb === 'weapons' ? e.weapon : tb === 'boards' ? e.board : tb === 'decor' ? e.hat ?? e.garland ?? e.trail ?? e.aura ?? shelf('decor')[0].id : undefined; };
  const show = (): void => {
    const e: Equipped = { ...save.data.equipped }, it = sel ? itemById(sel) : undefined; if (it) e[it.kind === 'decoration' ? it.slot : it.kind] = it.id;
    o.wear?.({ ...e, armour: save.data.armour, tab });
  };
  const list = (): { id: ShopTab; label: string; icon: IconName }[] => TABS.map(([id, ic]) => ({ id, label: t(id), icon: ic }));
  const to = (id: ShopTab, c: { refresh(): void }): void => { tab = id; sel = null; c.refresh(); show(); ui.screens.focus(id === 'armour' ? 'act' : `i-${sel}`); };
  return ui.screens.show<void>({
    name: 'shop', back: (c) => c.close(), tab: (d, c) => { ui.sound('tab'); to(nextTab(list(), tab, d), c); },
    opened: (c) => { show(); const rect = (): void => { const s = c.el.querySelector('.stage'); if (s) { const r = s.getBoundingClientRect(); o.view?.({ x: r.left, y: r.top, w: r.width, h: r.height }); } }; watch = new ResizeObserver(rect); watch.observe(c.el); rect(); ui.screens.focus(tab === 'armour' ? 'act' : `i-${sel}`); },
    closed: () => { watch?.disconnect(); o.view?.(null); save.flush(); },
    build: (c) => {
      const items = shelf(tab); if (tab !== 'armour' && !items.some((i) => i.id === sel)) sel = worn(tab) ?? items[0].id;
      const purse = div('chip', icon('coin'), span('', num(save.data.coins)));
      const again = (k: string): void => { c.refresh(); ui.screens.focus(k); show(); };
      const poor = (price: number): void => { ui.sound('deny'); ui.toast(t('notEnough', { n: num(price - save.data.coins) }), { icon: 'coin', tone: 'bad' }); replay(purse, 'no'); };
      const act = (it: AnyItem): void => {
        if (!save.owns(it.id)) {
          const r = save.buy(it.id);
          if (r === 'ok') { save.equip(it.id); ui.sound('buy'); ui.toast(t('bought', { name: tr(it.name) }), { icon: 'check', tone: 'good' }); again('act'); } else if (r === 'poor') poor(it.price); else { ui.sound('deny'); ui.toast(t('trophyHow'), { icon: 'trophy', tone: 'info' }); }
        } else if (save.isEquipped(it.id)) { if (it.kind === 'decoration') { save.unequip(it.slot); ui.sound('equip'); again('act'); } } else { save.equip(it.id); ui.sound('equip'); again('act'); }
      };
      const card = (it: AnyItem): HTMLElement => {
        const own = save.owns(it.id), on = save.isEquipped(it.id), trophy = it.kind === 'weapon' && it.trophy, wear = it.kind === 'weapon' ? t('take') : it.kind === 'board' ? t('select') : t('equip'), is = it.kind === 'weapon' ? t('taken') : it.kind === 'board' ? t('chosen') : t('equipped');
        const tag = it.kind === 'decoration' ? span('tag', icon(it.slot), t(it.slot), it.season !== 'evergreen' ? [icon(SEASON_ICON[it.season]!), t(it.season)] : null) : trophy ? span('tag gold', icon('trophy'), t('trophyOnly')) : null;
        const label = on ? (it.kind === 'decoration' ? t('unequip') : is) : own ? wear : trophy ? t('trophyHow') : t('buy');
        return div('card', div('card-t', h('h2', null, tr(it.name)), tag, h('p', null, tr(it.desc))),
          btn(ui, label, () => act(it), { k: 'act', primary: !on && !(trophy && !own), icon: on ? 'check' : own ? itemAct(it) : trophy ? 'lock' : undefined, cls: `act${on ? ' is-on' : ''}`, right: own || trophy ? null : span('price', icon('coin'), num(it.price)), sound: 'move' }), stats(it).length ? div('stats', ...stats(it)) : null);
      };
      const tile = (it: AnyItem): HTMLElement => {
        const own = save.owns(it.id), on = save.isEquipped(it.id), trophy = it.kind === 'weapon' && it.trophy, choose = (): void => { if (sel === it.id) return; sel = it.id; c.el.querySelectorAll('.tile.sel').forEach((e) => e.classList.remove('sel')); el.classList.add('sel'); c.el.querySelector('.card')!.replaceWith(card(it)); show(); };
        const el = h('button', { class: `tile${on ? ' worn' : ''}${own ? ' own' : ''}${sel === it.id ? ' sel' : ''}`, 'data-f': true, 'data-k': `i-${it.id}`, 'aria-label': tr(it.name), onfocus: () => { if (!ui.screens.hovering) choose(); }, onclick: () => { choose(); if (own && !on) act(it); else { ui.sound('ok'); ui.screens.focus('act'); } } },
          div('tile-p', o.thumb?.(it.id) ?? drawn(it.id)), div('tile-b', on ? icon('check') : own ? span('', t('owned')) : trophy ? icon('trophy') : [icon('coin'), span('', num(it.price))]));
        return el;
      };
      const armour = (): Child[] => {
        const l = save.data.armour, a = armourTier(l), next = ARMOUR_TIERS.find((x) => x.from > l), price = armourPrice(l);
        return [div('scroll arm', div('arm-now', div('arm-i', icon('armor')), div('arm-t', h('h2', null, tr(a.name)), span('arm-l', t('armourLevel', { n: l })))),
          div('arm-s', icon('shield'), span('arm-a', num(armourShield(l))), icon('right'), span('arm-b', num(armourShield(l + 1))), h('small', null, t('armourShield'))),
          btn(ui, t('armourUp'), () => { if (save.buyArmour() === 'ok') { ui.sound('buy'); again('act'); replay(c.el.querySelector('.arm-now') as HTMLElement, 'pop'); } else poor(price); }, { k: 'act', first: true, primary: true, icon: 'up', cls: 'act wide', right: span('price', icon('coin'), num(price)), sound: 'move' }),
          h('p', { class: 'dim' }, next ? t('armourNext', { name: tr(next.name), n: next.from }) : t('armourMax')),
          div('ladder', ...ARMOUR_TIERS.slice(1).map((x) => span(l >= x.from ? 'on' : '', h('i', { style: `color:${x.color}` }, icon('armor')), h('small', null, String(x.from))))))];
      };
      const stage = div('stage', span('turn', icon('left'), t('turnMe'), icon('right'))); let px = 0, py = 0;
      stage.addEventListener('pointerdown', (e) => { stage.setPointerCapture(e.pointerId); px = e.clientX; py = e.clientY; stage.classList.add('used'); }); stage.addEventListener('pointermove', (e) => { if (!e.buttons || !stage.hasPointerCapture(e.pointerId)) return; o.spin?.(e.clientX - px, e.clientY - py); px = e.clientX; py = e.clientY; });
      const a = tab === 'armour' ? armourTier(save.data.armour) : null; if (a) { c.el.style.setProperty('--arm', a.color); c.el.style.setProperty('--trim', a.trim); }
      return [stage, panel(`right p-shop t-${tab}`, head(c, t('shop'), null, purse), tabs(ui, list(), tab, (id) => to(id, c)), tab === 'armour' ? armour() : [div('scroll grid', ...items.map(tile)), card(itemById(sel!)!)], hints('ok', 'tabs', 'back'))];
    },
  });
}
const itemAct = (it: AnyItem): IconName => (it.kind === 'weapon' ? 'hand' : it.kind === 'board' ? 'board' : it.kind === 'decoration' ? it.slot : 'hero');
