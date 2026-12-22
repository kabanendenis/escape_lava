// Choosing how to play. One screen for every mode, described by data:
//   openSetup(ui, towerSetup({ levels, … })).result       Promise<ModeSetup | null>; null = back to the island
// Presets: towerSetup, slopeSetup, arenaSetup. Another mode can pass its own SetupProps.
// The answer: { variant, level?, difficulty?, players?, allies?, enemies?, …fixed }.
// allies and enemies are whole team sizes, 1..4; allies includes every human player.
import { clamp } from '../../core/math';
import { hashString } from '../../core/math';
import type { ModeId, ModeSetup, SkillLevel } from '../../core/types';
import { itemById, tr } from '../../core/catalog';
import { div, h, replay, span, type Child } from '../dom';
import { icon, type IconName } from '../icons';
import { thumb } from '../portraits';
import { t } from '../strings';
import type { Ui } from '../ui';
import { head, type ScreenHandle } from './host';
import { btn, crystals, hints, nextTab, picker, panel, tabs, toggle } from './kit';

export interface LevelInfo { level: number; /** Already translated. */ name?: string; stars?: number; locked?: boolean; /** Best result, already formatted. */ best?: string }
export interface SetupVariant {
  id: string; name: string; icon: IconName; hint?: string; best?: string;
  levels?: LevelInfo[]; /** map: a climbing path with numbers. list: rows with names. */ layout?: 'map' | 'list';
  options?: ('difficulty' | 'players' | 'teams' | 'rules')[];
  /** Goes into the result as it is: seed of the day, players: 2 for a duel… */ fixed?: ModeSetup; /** What this difficulty wins: a cup and a catalogue item. */ prize?: (d: SkillLevel) => { cup: 1 | 2 | 3; item: string };
}
export interface SetupProps { mode: ModeId; title: string; tagline?: string; variants: SetupVariant[]; /** What was chosen last time: save.data.setups[mode]. */ initial?: ModeSetup }

export const today = (d = new Date()): string => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
export const towerSetup = (o: { levels: LevelInfo[]; bestEndless?: string; bestDaily?: string; initial?: ModeSetup }): SetupProps => ({ mode: 'tower', title: t('towerT'), tagline: t('towerS'), initial: o.initial, variants: [
  { id: 'levels', name: t('towerLevels'), icon: 'flag', levels: o.levels, layout: 'map', options: ['difficulty', 'players'] },
  { id: 'endless', name: t('towerEndless'), icon: 'infinity', hint: t('towerEndlessD'), best: o.bestEndless ?? '', options: ['players'] },
  { id: 'daily', name: t('towerDaily'), icon: 'calendar', hint: t('towerDailyD'), best: o.bestDaily ?? '', options: ['difficulty'], fixed: { seed: hashString(today()), players: 1 } }] });
export const slopeSetup = (o: { tracks: LevelInfo[]; bestEndless?: string; initial?: ModeSetup }): SetupProps => ({ mode: 'slope', title: t('slopeT'), tagline: t('slopeS'), initial: o.initial, variants: [
  { id: 'race', name: t('slopeRace'), icon: 'flag', levels: o.tracks, layout: 'list', options: ['difficulty', 'players'] },
  { id: 'endless', name: t('slopeEndless'), icon: 'infinity', hint: t('slopeEndlessD'), best: o.bestEndless ?? '', options: ['players'] }] });
/** Noobs and Fighters: bronze. Pros and Champions: gold. Legends: legendary. The trophy axe has the same number. */
export const cupFor = (d: SkillLevel): 1 | 2 | 3 => (d >= 5 ? 3 : d >= 3 ? 2 : 1);
export const arenaSetup = (o: { initial?: ModeSetup } = {}): SetupProps => ({ mode: 'arena', title: t('arenaT'), tagline: t('arenaS'), initial: o.initial, variants: [
  { id: 'match', name: t('arenaMatch'), icon: 'arena', hint: t('arenaMatchD'), options: ['teams', 'difficulty', 'players', 'rules'] },
  { id: 'cup', name: t('arenaCup'), icon: 'trophy', hint: t('arenaCupD'), prize: (d) => ({ cup: cupFor(d), item: `axe_obsidian_kb${cupFor(d)}` }), options: ['teams', 'difficulty', 'players'] },
  { id: 'duel', name: t('arenaDuel'), icon: 'users', hint: t('arenaDuelD'), options: ['rules'], fixed: { players: 2, allies: 1, enemies: 1 } }] });

const COLS = 4;
function levelMap(ui: Ui, list: LevelInfo[], now: number, pick: (l: LevelInfo) => void): HTMLElement {
  const rows = Math.ceil(list.length / COLS), at = (i: number): [number, number] => { const r = Math.floor(i / COLS), c = i % COLS; return [r % 2 ? COLS - 1 - c : c, rows - 1 - r]; };
  const open = list.findIndex((l) => l.locked), n = open < 0 ? list.length : open, line = (a: number, b: number): string => { let d = ''; for (let i = a; i < b; i++) { const [x, y] = at(i); d += `${i === a ? 'M' : 'L'}${x * 10 + 5} ${y * 10 + 4.4}`; } return d; };
  const tp = document.createElement('template'); tp.innerHTML = `<svg class="map-l" viewBox="0 0 ${COLS * 10} ${rows * 10}" preserveAspectRatio="none"><path d="${line(0, list.length)}" class="off"/><path d="${line(0, n)}" class="on"/></svg>`;
  return div('map', tp.content.firstElementChild, ...list.map((l, i) => { const [x, y] = at(i); return h('button', { class: `node${l.level === now ? ' on' : ''}${l.locked ? ' locked' : ''}`, style: `grid-area:${y + 1}/${x + 1}`, 'data-f': true, 'data-k': `l${l.level}`, 'data-first': l.level === now, 'aria-label': `${t('level')} ${l.level}`, onclick: () => pick(l) }, div('slab node-s', l.locked ? icon('lock') : span('', String(l.level))), l.locked ? null : crystals(l.stars ?? 0)); }));
}
const levelList = (list: LevelInfo[], now: number, pick: (l: LevelInfo) => void): HTMLElement => div('tracks', ...list.map((l) => h('button', { class: `slab track${l.level === now ? ' on' : ''}${l.locked ? ' locked' : ''}`, 'data-f': true, 'data-k': `l${l.level}`, 'data-first': l.level === now, onclick: () => pick(l) },
  span('track-n', l.locked ? icon('lock') : String(l.level)), span('slab-t', l.name ?? `${t('level')} ${l.level}`, l.best ? h('small', null, `${t('best')}: ${l.best}`) : null), l.locked ? null : crystals(l.stars ?? 0))));

const prize = (p: { cup: 1 | 2 | 3; item: string }): HTMLElement => div(`prize cup c${p.cup}`, icon('trophy'), span('', t(`cup${p.cup}`), h('small', null, tr(itemById(p.item)!.name))), thumb(p.item));

export function openSetup(ui: Ui, props: SetupProps | (() => SetupProps)): ScreenHandle<ModeSetup | null> {
  const get = typeof props === 'function' ? props : (): SetupProps => props, i0 = get().initial ?? {};
  let id = String(i0.variant ?? get().variants[0].id), difficulty = clamp(Number(i0.difficulty ?? 2), 1, 5) as SkillLevel, players = (i0.players === 2 ? 2 : 1) as 1 | 2, allies = clamp(Number(i0.allies ?? 2), 1, 4), enemies = clamp(Number(i0.enemies ?? 2), 1, 4), level = Number(i0.level ?? 0);
  let rules = i0.rules !== false;
  const variant = (p: SetupProps): SetupVariant => p.variants.find((v) => v.id === id) ?? p.variants[0];
  /** The chosen level at the bottom, the way ahead above it. */
  const align = (c: { el: HTMLElement }): void => c.el.querySelector('.node.on, .track.on')?.scrollIntoView({ block: 'end' });
  return ui.screens.show<ModeSetup | null>({ name: 'setup', back: (c) => c.close(null), tab: (d, c) => { const p = get(); if (p.variants.length < 2) return; id = nextTab(p.variants, variant(p).id, d); ui.sound('tab'); c.refresh(); align(c); }, build: (c) => {
    const p = get(), v = variant(p), opt = v.options ?? []; id = v.id;
    if (v.levels?.length) { const free = v.levels.filter((l) => !l.locked); if (!free.some((l) => l.level === level)) level = (free.find((l) => !l.stars) ?? free.at(-1) ?? v.levels[0]).level; }
    const pick = (l: LevelInfo): void => { if (l.locked) { ui.sound('deny'); ui.toast(t('lockedLevel'), { icon: 'lock', tone: 'bad' }); return; } level = l.level; ui.sound('ok'); c.refresh(); ui.screens.focus('go'); };
    const size = (n: number): { v: number; label: string }[] => [1, 2, 3, 4].map((x) => ({ v: x, label: String(x) })).filter((x) => x.v <= n);
    const rows: Child[] = [];
    if (opt.includes('teams')) rows.push(div('vs', picker(ui, t('yourTeam'), size(4), Math.max(allies, players), (x) => { allies = Math.max(x, players); c.refresh(); }, { k: 'allies' }), span('vs-t', 'VS'), picker(ui, t('enemyTeam'), size(4), enemies, (x) => { enemies = x; }, { k: 'enemies' })));
    if (opt.includes('difficulty')) rows.push(picker<SkillLevel>(ui, t('difficulty'), ([1, 2, 3, 4, 5] as const).map((x) => ({ v: x, label: '', icon: 'skull' as const })), difficulty, (x) => { difficulty = x; const p = c.el.querySelector('.prize.cup'); if (p && v.prize) { const n = prize(v.prize(x)); p.replaceWith(n); replay(n, 'pop'); } }, { k: 'difficulty', big: true, note: (x) => t(`rank${x}`) + (v.levels ? '' : `\n${t(`rank${x}d`)}`) }));
    if (opt.includes('players')) rows.push(picker<1 | 2>(ui, t('players'), [{ v: 1, label: t('player1'), icon: 'hero' }, { v: 2, label: t('player2'), icon: 'users' }], players, (x) => { players = x; if (opt.includes('teams')) { allies = Math.max(allies, x); c.refresh(); } }, { k: 'players' }));
    if (opt.includes('rules')) { const tg = toggle(ui, t('crazy'), rules, (x) => { rules = x; }, 'rules'), who = opt.includes('players') ? rows.pop() : null; rows.push(who ? div('pair', who, tg) : tg); }
    const go = (): void => c.close({ variant: v.id, ...(opt.includes('rules') ? { rules } : {}), ...(v.levels ? { level } : {}), ...(opt.includes('difficulty') ? { difficulty } : {}), ...(opt.includes('players') ? { players } : {}), ...(opt.includes('teams') ? { allies: Math.max(allies, players), enemies } : {}), ...v.fixed });
    return [panel(`right p-setup${v.levels ? ' has-levels' : ''}`, head(c, p.title, p.tagline), p.variants.length > 1 ? tabs(ui, p.variants.map((x) => ({ id: x.id, label: x.name, icon: x.icon })), v.id, (x) => { id = x; c.refresh(); align(c); }) : null,
      div('set-b', v.levels ? div('scroll set-l', v.layout === 'list' ? levelList(v.levels, level, pick) : levelMap(ui, v.levels, level, pick)) : div('set-hint', icon(v.icon), h('p', null, v.hint), v.prize ? prize(v.prize(difficulty)) : null, v.best !== undefined ? div('prize', icon('medal'), span('', v.best ? `${t('best')}: ${v.best}` : t('noBest'))) : null),
        div('set-o', ...rows, btn(ui, t('start'), go, { primary: true, icon: 'play', k: 'go', cls: 'wide', first: !v.levels }))), hints('ok', 'tabs', 'back'))];
  }, opened: align });
}
