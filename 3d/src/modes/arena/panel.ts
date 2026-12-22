// Panels of this mode: the championship board between fights, the wheel of crazy rules, the trophy.
import './panel.css';
import type { Ui } from '../../ui/ui';
import { add, div, h, span } from '../../ui/dom';
import { icon, iconBody, svg } from '../../ui/icons';
import { portrait, thumb } from '../../ui/portraits';
import { btn, hints } from '../../ui/screens/kit';
import { itemById, tr } from '../../core/catalog';
import { rankName } from '../../game/bots';
import { CUP_TROPHY, cupArena, cupLevel, rival, standing, TEAMS, type CupState } from './cup';
import { RULE_IDS, RULES, type RuleId } from './rules';
import { s, type Key } from './strings';

const METAL = { 1: '#e0935a', 2: '#ffcc3d', 3: '#ff7f50' } as const;
/** Resolves when the player presses the button. */
export function cupBoard(ui: Ui, c: CupState, count: number): Promise<void> {
  return ui.screens.show<void>({ name: 'cup', build: (x) => {
    const col = (r: number): HTMLElement => { const list = standing(c, r); return div('cup-col', ...list.map((id, i) => {
      if (id === undefined) return div('cup-team empty', '?'); const t = TEAMS[id], res = c.rounds[r]?.[i >> 1], mine = res?.[i % 2 as 0 | 1], lost = res && res[i % 2]! < res[1 - (i % 2)]!, now = r === c.stage && i < 2 && !c.out;
      const e = div(`cup-team${id === 0 ? ' you' : ''}${lost ? ' lost' : ''}${now ? ' now' : ''}`, icon(t.icon), span('', tr(t.name)), mine === undefined ? null : h('b', null, String(mine))); e.style.setProperty('--c', t.color); return e; })); };
    const foe = TEAMS[rival(c)], prize = itemById(CUP_TROPHY[c.cup])!, stage = s(`stage${Math.min(2, c.stage)}` as Key), box = div('cup-foe', icon(foe.icon), div('', h('h2', null, tr(foe.name)), h('p', null, `${s('rank', { name: rankName(cupLevel(c)) })} · ${s('members', { n: count })} · ${s(cupArena(c))}`)), div('cup-faces', ...foe.members.slice(0, count).map((m) => portrait(m.skin))), btn(ui, s('toFight'), () => x.close(), { icon: 'sword', primary: true, first: true, k: 'go' })); box.style.setProperty('--c', foe.color);
    const board = div('panel cup-board', div('cup-top', icon('trophy'), div('', h('h1', null, s(`cup${c.cup}` as Key)), h('p', null, `${s('cupOf')} · ${stage}`))), div('cup-tree', col(0), col(1), col(2), div('cup-end', thumb(prize.id), span('', tr(prize.name)))), c.retried && c.stage < 3 ? h('p', { class: 'cup-note' }, s('retryS')) : null, box, hints('ok')); board.style.setProperty('--cup', METAL[c.cup]);
    return [board];
  }, back: (x) => x.close() }).result;
}

/** Spins and stops on `rule`. `spin` seconds until the name shows; remove() takes it away. */
export function wheel(ui: Ui, rule: RuleId, spin = 2): { remove(): void; reveal(): void } {
  const n = RULE_IDS.length, seg = 360 / n, at = (a: number, r: number): string => `${(100 + Math.sin(a) * r).toFixed(2)} ${(100 - Math.cos(a) * r).toFixed(2)}`, rad = Math.PI / 180;
  const body = RULE_IDS.map((id, i) => { const a = (i - 0.5) * seg * rad, b = (i + 0.5) * seg * rad, m = i * seg * rad; return `<path d="M100 100L${at(a, 92)}A92 92 0 0 1 ${at(b, 92)}z" fill="${RULES[id].color}" stroke="#1b110d" stroke-width="2.5"/><g transform="translate(${at(m, 64)}) rotate(${i * seg}) scale(1.5) translate(-12 -12)" color="#fff4e2">${iconBody(RULES[id].icon)}</g>`; }).join('');
  const disc = svg('0 0 200 200', `<circle cx="100" cy="100" r="98" fill="#3a241a"/><circle cx="100" cy="100" r="95" fill="#c98a4b"/>${body}<circle cx="100" cy="100" r="17" fill="#3a241a"/><circle cx="100" cy="100" r="11" fill="#ffcc3d"/>`, 'wheel-s');
  const name = div('wheel-n', h('b', null, s(`r_${rule}` as Key)), h('p', null, s(`r_${rule}S` as Key))), el = div('wheel', h('h2', null, s('rules')), div('wheel-d', div('wheel-p'), disc), name); add(ui.el, [el]); void el.offsetWidth; el.classList.add('in');
  const stop = -RULE_IDS.indexOf(rule) * seg; disc.animate([{ transform: `rotate(${stop - 1440 - 90}deg)` }, { transform: `rotate(${stop + 5}deg)`, offset: 0.93 }, { transform: `rotate(${stop}deg)` }], { duration: spin * 1000, easing: 'cubic-bezier(.12,.6,.16,1)', fill: 'both' });
  return { reveal: () => name.classList.add('in'), remove: () => { el.classList.remove('in'); setTimeout(() => el.remove(), 260); } };
}

export function trophyScreen(ui: Ui, c: CupState, fresh: boolean): Promise<'take' | 'wield'> {
  const id = CUP_TROPHY[c.cup], it = itemById(id)!;
  return ui.screens.show<'take' | 'wield'>({ name: 'trophy', build: (x) => [div('trophy', thumb(id), h('h1', null, s('champion')), h('h2', null, fresh ? `${s('trophy')}: ${tr(it.name)}` : s('championS', { cup: s(`cup${c.cup}` as Key) })), h('p', null, fresh ? `${tr(it.desc)}. ${s('trophyS')}` : ''), div('trophy-b', btn(ui, s('takeOn'), () => x.close('wield'), { icon: 'axe', k: 'wield', primary: true, first: true }), btn(ui, s('take'), () => x.close('take'), { icon: 'check', k: 'take' })))], back: (x) => x.close('take') }).result;
}
