// Pause, result, settings, records, controls.
//   openPause(ui, { title?, save?, onSettings? }).result       'resume' | 'restart' | 'island'. Settings and controls open on top.
//   openResult(ui, { result, coinsBefore, isRecord }).result   'next' | 'again' | 'island'
//   openSettings(ui, { save, onChange? }).result               void; writes into the save itself and calls ui.apply
//   openRecords(ui, { groups }).result                         void; the app prepares translated rows
//   openControls(ui, { device? }).result                       void
import { num } from '../../core/i18n';
import { cleanName, DEFAULT_NAME, type Save, type Settings } from '../../core/save';
import type { ModeResult } from '../../core/types';
import { div, h, replay, span, wait, type Child } from '../dom';
import { icon, type IconName } from '../icons';
import { portrait } from '../portraits';
import { t } from '../strings';
import { fit, type Ui } from '../ui';
import { head, type ScreenHandle } from './host';
import { btn, crystals, hints, nextTab, panel, picker, slider, stepper, tabs, toggle } from './kit';

export function openPause(ui: Ui, o: { title?: string; save?: Save; onSettings?: (s: Settings) => void; restart?: boolean; /** Off on the island itself. */ island?: boolean } = {}): ScreenHandle<'resume' | 'restart' | 'island'> {
  return ui.screens.show<'resume' | 'restart' | 'island'>({ name: 'pause', back: (c) => c.close('resume'), build: (c) => [panel('fit left p-pause', head(c, t('pause'), o.title, null, false), div('stack',
    btn(ui, t('resume'), () => c.close('resume'), { primary: true, icon: 'play', first: true, k: 'resume' }),
    o.restart === false ? null : btn(ui, t('again'), () => c.close('restart'), { icon: 'restart', k: 'again' }),
    o.save ? btn(ui, t('settings'), () => { openSettings(ui, { save: o.save!, onChange: o.onSettings }); }, { icon: 'gear', k: 'settings' }) : null,
    btn(ui, t('controls'), () => { openControls(ui); }, { icon: 'gamepad', k: 'controls' }),
    o.island === false ? null : btn(ui, t('island'), () => c.close('island'), { icon: 'island', k: 'island' })), hints('ok', 'back'))] });
}

export interface ResultProps { result: ModeResult; /** Coins before this run, for the count-up. */ coinsBefore: number; isRecord?: boolean }
export function openResult(ui: Ui, o: ResultProps): ScreenHandle<'next' | 'again' | 'island'> {
  const r = o.result, stars = r.stars; let shown = 0, played = false, alive = true;
  return ui.screens.show<'next' | 'again' | 'island'>({ name: 'result', closed: () => { alive = false; }, build: (c) => {
    const title = h('h1', { 'data-t': r.title }, r.title), coins = document.createTextNode(num(played ? r.coins : 0)), total = document.createTextNode(num(o.coinsBefore + (played ? r.coins : 0)));
    const cr = stars === undefined ? null : crystals(played ? stars : shown, 'huge'), badge = o.isRecord ? div(`badge${played ? ' in' : ''}`, icon('trophy'), span('', t('newRecord'))) : null, purse = div('purse', icon('coin'), span('purse-n', '+', coins), span('purse-t', t('coins'), ': ', total));
    c.el.classList.toggle('won', r.won);
    queueMicrotask(() => fit(title, 5.6, 2.6));
    const run = async (): Promise<void> => {
      if (played) return; const fast = ui.calm || ui.instant; await wait(fast ? 60 : 420);
      if (cr) for (let i = 0; i < (stars ?? 0) && alive; i++) { cr.children[i].classList.add('on', 'fly'); shown = i + 1; ui.sound('crystal'); await wait(fast ? 60 : 330); }
      const t0 = performance.now(), len = fast ? 1 : Math.min(1100, 350 + r.coins * 6); let last = -1;
      await new Promise<void>((ok) => { const f = (now: number): void => { if (!alive) return ok(); const k = Math.min(1, (now - t0) / len), e = Math.round(r.coins * (1 - (1 - k) ** 2)); if (e !== last) { if (e > 0 && e - last > r.coins / 14) ui.sound('coin'); last = e; coins.data = num(e); total.data = num(o.coinsBefore + e); } if (k < 1) requestAnimationFrame(f); else ok(); }; requestAnimationFrame(f); });
      if (r.coins) replay(purse, 'pop'); played = true; if (badge && alive) { badge.classList.add('in'); ui.sound('record'); }
    }; void run();
    const go = (v: 'next' | 'again' | 'island'): void => c.close(v);
    return [panel('fit right p-result', badge, h('header', { class: 'res-h' }, div('res-t', title), r.subtitle ? h('p', null, r.subtitle) : null), div('res-b', div('res-a', cr, purse), r.rows?.length ? h('dl', { class: 'rows' }, ...r.rows.map((x) => div('', h('dt', null, x.label), h('dd', null, x.value)))) : null),
      div('res-go', r.next ? btn(ui, r.next.label || t('next'), () => go('next'), { primary: true, icon: 'play', first: true, k: 'next', cls: 'wide' }) : null, btn(ui, t('again'), () => go('again'), { icon: 'restart', k: 'again', primary: !r.next, first: !r.next }), btn(ui, t('island'), () => go('island'), { icon: 'island', k: 'island' })))];
  } });
}

export function openSettings(ui: Ui, o: { save: Save; onChange?: (s: Settings) => void }): ScreenHandle<void> {
  const { save } = o, set = (p: Partial<Settings>): void => { save.set(p); ui.apply(save.data.settings); o.onChange?.(save.data.settings); };
  return ui.screens.show<void>({ name: 'settings', back: (c) => c.close(), closed: () => save.flush(), build: (c) => {
    const s = save.data.settings, input = h('input', { type: 'text', maxlength: 14, value: save.data.name, 'data-f': true, 'data-k': 'name', spellcheck: 'false', autocomplete: 'off', 'aria-label': t('name'), onchange: () => { save.setName(cleanName(input.value) || DEFAULT_NAME); input.value = save.data.name; } });
    const group = (ic: IconName, name: string, ...rows: Child[]): HTMLElement => h('section', { class: 'group' }, h('h2', null, icon(ic), name), ...rows);
    return [panel('left p-settings', head(c, t('settings')), div('scroll',
      group('sound', t('sound'), slider(ui, t('music'), s.music, (v) => set({ music: v }), { k: 'music' }), slider(ui, t('sfx'), s.sfx, (v) => set({ sfx: v }), { k: 'sfx' })),
      group('screen', t('picture'), stepper(ui, t('quality'), [{ v: 'auto', label: t('qAuto') }, { v: 'low', label: t('qLow') }, { v: 'medium', label: t('qMedium') }, { v: 'high', label: t('qHigh') }, { v: 'ultra', label: t('qUltra') }] as const as { v: Settings['quality']; label: string }[], s.quality, (v) => set({ quality: v }), 'quality'),
        picker(ui, t('shake'), [{ v: 0, label: t('sOff') }, { v: 0.5, label: t('sSoft') }, { v: 1, label: t('sFull') }], s.shake, (v) => set({ shake: v }), { k: 'shake' }), toggle(ui, t('calm'), s.calm, (v) => set({ calm: v }), 'calm')),
      group('eye', t('camera'), slider(ui, t('sensitivity'), s.sensitivity, (v) => set({ sensitivity: v }), { min: 0.3, max: 2, k: 'sens' }), toggle(ui, t('invertY'), s.invertY, (v) => set({ invertY: v }), 'inv')),
      group('hero', t('game'), h('label', { class: 'row text' }, span('row-n', t('name')), input), picker(ui, t('language'), [{ v: 'ru' as const, label: 'Русский' }, { v: 'en' as const, label: 'English' }], s.lang, (v) => set({ lang: v }), { k: 'lang' }),
        picker(ui, t('touch'), [{ v: 'auto' as const, label: t('tAuto') }, { v: 'on' as const, label: t('on') }, { v: 'off' as const, label: t('off') }], s.touch, (v) => set({ touch: v }), { k: 'touch' }),
        btn(ui, t('howTo'), () => { openControls(ui); }, { icon: 'gamepad', k: 'how' }))), hints('change', 'back'))];
  }, opened: () => ui.screens.focus('music') });
}

export interface RecordGroup { title: string; icon: IconName; rows: { label: string; value: string; name?: string; date?: string }[] }
export function openRecords(ui: Ui, o: { groups: RecordGroup[] }): ScreenHandle<void> {
  return ui.screens.show<void>({ name: 'records', back: (c) => c.close(), build: (c) => [panel('right p-records', head(c, t('records')), o.groups.some((g) => g.rows.length)
    ? div('scroll', ...o.groups.filter((g) => g.rows.length).map((g) => h('section', { class: 'group', tabindex: 0, 'data-f': true, 'data-k': g.title }, h('h2', null, icon(g.icon), g.title), ...g.rows.map((r) => div('rec', span('rec-l', r.label, r.name || r.date ? h('small', null, [r.name, r.date].filter(Boolean).join(', ')) : null), span('rec-v', r.value))))))
    : div('empty', icon('trophy'), h('p', null, t('noRecords'))), hints('back'))] });
}

type ControlTab = 'keyboard' | 'gamepad' | 'touch' | 'two';
export function openControls(ui: Ui, o: { device?: ControlTab } = {}): ScreenHandle<void> {
  let tab: ControlTab = o.device ?? ui.device; const list = (): { id: ControlTab; label: string; icon: IconName }[] => [{ id: 'keyboard', label: t('ctlKeyboard'), icon: 'keyboard' }, { id: 'gamepad', label: t('ctlGamepad'), icon: 'gamepad' }, { id: 'touch', label: t('ctlTouch'), icon: 'hand' }, { id: 'two', label: t('ctlTwo'), icon: 'users' }];
  return ui.screens.show<void>({ name: 'controls', back: (c) => c.close(), tab: (d, c) => { tab = nextTab(list(), tab, d); ui.sound('tab'); c.refresh(); }, build: (c) => {
    const k = (...a: string[]): Child[] => a.map((x) => span('keycap', x)), pad = (x: string): Child => span(`keycap pad pad-${x}`, x), row = (ic: IconName, name: string, keys: Child[], note?: string): HTMLElement => div('ctl', icon(ic), span('ctl-n', name, note ? h('small', null, note) : null), div('ctl-k', ...keys)), tk = (ic: IconName): Child => span('keycap round', icon(ic));
    const BODY: Record<ControlTab, () => Child[]> = {
      keyboard: () => [row('hero', t('aMove'), k('W', 'A', 'S', 'D')), row('eye', t('aLook'), k(t('mouseMove'))), row('jump', t('aJump'), k(t('space')), t('aJump2')), row('dash', t('aDash'), k('Shift')), row('sword', t('aAttack'), k(t('lmb'))), row('shield', t('aBlock'), k(t('rmb'))), row('hand', t('aUse'), k('E')), row('pause', t('aPause'), k('Esc'))],
      gamepad: () => [row('hero', t('aMove'), k(t('stickL'))), row('eye', t('aLook'), k(t('stickR'))), row('jump', t('aJump'), [pad('A')], t('aJump2')), row('dash', t('aDash'), [pad('B')]), row('sword', t('aAttack'), [pad('X')]), row('shield', t('aBlock'), k('LT')), row('hand', t('aUse'), [pad('Y')]), row('pause', t('aPause'), k('Start'))],
      touch: () => [row('hero', t('aMove'), k(t('stickL'))), row('eye', t('aLook'), k(t('swipe'))), row('jump', t('aJump'), [tk('jump')], t('aJump2')), row('dash', t('aDash'), [tk('dash')]), row('sword', t('aAttack'), [tk('sword')]), row('hand', t('aUse'), [tk('hand')]), row('pause', t('aPause'), [tk('pause')])],
      two: () => [h('p', { class: 'two-help' }, t('twoHelp')), div('two', div('two-p p1', div('w-face', portrait('knight')), h('h2', null, t('p1')), div('ctl-k', ...k('W', 'A', 'S', 'D')), div('two-r', icon('jump'), ...k(t('space'))), div('two-r', icon('dash'), ...k('Shift')), div('two-r', icon('sword'), ...k('F')), div('two-r', icon('hand'), ...k('E'))),
        div('two-p p2', div('w-face', portrait('mage')), h('h2', null, t('p2')), div('ctl-k', ...k(t('arrows'))), div('two-r', icon('jump'), ...k('Enter')), div('two-r', icon('dash'), ...k('/')), div('two-r', icon('sword'), ...k('.')), div('two-r', icon('hand'), ...k(','))))],
    };
    return [panel('left p-controls', head(c, t('controls')), tabs(ui, list(), tab, (id) => { tab = id; c.refresh(); }), div(`scroll ctls c-${tab}`, ...BODY[tab]()), hints('tabs', 'back'))];
  }, opened: () => ui.screens.focus(`tab-${tab}`) });
}
