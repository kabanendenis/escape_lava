// Screens before the game starts.
//   openTitle(ui).result                          Promise<void>: any key, button or tap
//   openLoading(ui, { title }).progress(0..1)     then await .done()
//   openName(ui, { name, lang }).result           Promise<{ name, lang }>: first start only
//   openGift(ui, { name }).result                 Promise<void>: the present and dad's letter (text in ui/gift.ts)
import { version } from '../../../package.json';
import { getLang, setLang } from '../../core/i18n';
import { cleanName, DEFAULT_NAME } from '../../core/save';
import type { Lang } from '../../core/types';
import { div, h, span } from '../dom';
import { GIFT } from '../gift';
import { icon, svg } from '../icons';
import { t, TIPS } from '../strings';
import { fit, type Ui } from '../ui';
import type { ScreenHandle } from './host';
import { btn, panel, picker } from './kit';

/** From package.json: 1.1.0 is shown as 1.1, a small repair as 1.1.1. Also change <title> in index.html. */
export const VERSION = version.replace(/\.0$/, '');
export const logo = (): HTMLElement => h('div', { class: 'logo', 'aria-label': `Escape Lava 3D ${VERSION}` }, h('b', { class: 'logo-a', 'data-t': 'ESCAPE' }, 'ESCAPE'), div('logo-r', h('b', { class: 'logo-b', 'data-t': 'LAVA' }, 'LAVA'), div('logo-3', h('b', { class: 'logo-c', 'data-t': '3D' }, '3D'), span('logo-v', VERSION))));

export function openTitle(ui: Ui): ScreenHandle<void> {
  return ui.screens.show<void>({ name: 'title', any: (c) => { ui.sound('ok'); c.close(); },
    build: () => [div('title-l', logo(), h('p', { class: 'tagline' }, t('tagline'))), div('press', span('for-key', t('anyKey')), span('for-pad', t('anyPad')), span('for-touch', t('anyTouch')))] });
}

export interface LoadingHandle { progress(p: number): void; /** Fills up, waits a moment, slides away. */ done(): Promise<void>; el: HTMLElement }
/** Full-screen: there is nothing to see behind it yet. The lava rises with the progress. */
export function openLoading(ui: Ui, o: { title?: string; tip?: string } = {}): LoadingHandle {
  let p = 0, tip = Math.floor(Math.random() * TIPS.length); const num = document.createTextNode('0');
  const draw = (): void => { scr.el.style.setProperty('--p', p.toFixed(3)); num.data = String(Math.round(p * 100)); };
  const scr = ui.screens.show<void>({ name: 'loading', build: () => {
    const name = h('b', null, o.title ?? t('loading')); queueMicrotask(() => { fit(name, 7.6, 3); });
    return [div('load-sea', div('load-wave'), div('load-fill')), div('load-t', div('load-n', name), div('load-tip', h('strong', null, t('tip')), h('p', null, o.tip ?? TIPS[tip][getLang()]))), div('load-p', num, h('small', null, '%'))];
  } });
  const spin = setInterval(() => { tip = (tip + 1) % TIPS.length; const e = scr.el.querySelector('.load-tip p'); if (e && !o.tip) e.textContent = TIPS[tip][getLang()]; }, 6000);
  draw();
  return { el: scr.el, progress: (v) => { p = Math.max(p, Math.min(1, v)); draw(); }, done: async () => { p = 1; draw(); clearInterval(spin); await new Promise((ok) => setTimeout(ok, ui.instant ? 0 : 260)); scr.close(); } };
}

/** Children type without the shift key, and the letter greets them by this name. */
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function openName(ui: Ui, o: { name?: string; lang?: Lang } = {}): ScreenHandle<{ name: string; lang: Lang }> {
  let name = o.name || DEFAULT_NAME; if (o.lang) setLang(o.lang);
  return ui.screens.show<{ name: string; lang: Lang }>({ name: 'name', build: (c) => {
    const input = h('input', { type: 'text', maxlength: 14, value: name, 'data-f': true, 'data-k': 'name', 'data-first': true, 'data-enter': 'go', enterkeyhint: 'go', spellcheck: 'false', autocomplete: 'off', 'aria-label': t('whoAreYou'), oninput: () => { name = input.value; } });
    return [panel('fit center p-name', h('h1', null, t('hello')), h('label', { class: 'field' }, span('', t('whoAreYou')), input), h('p', { class: 'dim' }, t('nameHint')),
      picker<Lang>(ui, t('language'), [{ v: 'ru', label: 'Русский' }, { v: 'en', label: 'English' }], getLang(), (l) => setLang(l), { k: 'lang' }),
      btn(ui, t('letsGo'), () => c.close({ name: capital(cleanName(name)) || DEFAULT_NAME, lang: getLang() }), { primary: true, icon: 'play', k: 'go' }))];
  }, opened: (c) => { if (ui.device === 'keyboard') c.el.querySelector('input')?.select(); } });
}

const BOX = (() => {
  const q = (f: string, d: string, o = 1): string => `<path fill="${f}" d="${d}" fill-opacity="${o}"/>`;
  return {
    body: q('#c23a22', 'M26 86h148v98l-12 10H38l-12-10z') + q('#7e1f12', 'M112 86h62v98l-12 10h-50z') + q('#ffcc3d', 'M88 86h24v108H88z') + q('#c98a1c', 'M100 86h12v108h-12z') + q('#ff7a1a', 'M26 170c24-8 36 6 62-2v26H38l-12-10zM112 172c20-6 40 4 62-4v16l-12 10h-50z', 0.55),
    lid: q('#e04a2c', 'M16 60l8-6h152l8 6v28l-6 4H22l-6-4z') + q('#8f2716', 'M112 54h64l8 6v28l-6 4h-66z') + q('#ffd95c', 'M86 54h28v38H86z') + q('#d3941f', 'M100 54h14v38h-14z') + q('#ffcc3d', 'M100 54C84 54 50 48 50 26c0-22 40-20 50 28zM100 54c16 0 50-6 50-28 0-22-40-20-50 28z') + q('#8f5a10', 'M94 46C84 44 64 38 64 28c0-9 20-6 30 18zM106 46c10-2 30-8 30-18 0-9-20-6-30 18z') + q('#ffe89a', 'M90 44h20v14H90z')
      + q('#f4fbff', 'M16 60l8-6h152l8 6v6c-8 6-14 0-20 2s-10 8-18 2-16-2-22 2-14 0-20-4-16 6-24 2-12 0-20 2-14-6-24-2-12-2-20-4z', 0.95),
  };
})();
export function openGift(ui: Ui, o: { name: string }): ScreenHandle<void> {
  let open = false;
  return ui.screens.show<void>({ name: 'gift', build: (c) => {
    const g = GIFT[getLang()], who = (s: string): string => s.replace(/\{name\}/g, o.name);
    const unwrap = (): void => { if (open) return; open = true; ui.sound('gift'); c.el.classList.add('opened'); setTimeout(() => ui.screens.focus('done'), ui.calm ? 50 : 900); };
    c.el.classList.toggle('opened', open);
    const flakes = Array.from({ length: 26 }, (_, i) => h('i', { style: `--a:${(i * 137.5) % 360}deg;--r:${18 + ((i * 53) % 30)}rem;--d:${(i % 5) * 0.03}s`, class: i % 3 ? '' : 'big' }));
    return [div('gift-shade'), h('h1', { class: 'gift-h' }, t('giftFor', { name: o.name })),
      h('button', { class: 'gift-box', 'data-f': true, 'data-first': !open, 'data-k': 'box', disabled: open, onclick: unwrap, 'aria-label': t('giftOpen') }, div('gift-rays'), svg('0 0 200 200', BOX.body, 'g-body'), svg('0 0 200 200', BOX.lid, 'g-lid'), div('gift-burst', ...flakes)),
      div('gift-cta', btn(ui, t('giftOpen'), unwrap, { primary: true, icon: 'gift', k: 'open', disabled: open })),
      div('letter', div('letter-in scroll', h('h2', null, who(g.title)), ...g.text.map((p) => h('p', null, who(p))), h('p', { class: 'sign' }, g.signature)), btn(ui, t('giftDone'), () => c.close(), { primary: true, icon: 'play', k: 'done', first: open }))];
  } });
}
void icon;
