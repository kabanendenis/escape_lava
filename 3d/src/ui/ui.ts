// DOM over the canvas. Owner: ui. One instance for the whole game:
//
//   const ui = new Ui();                        // builds itself inside #ui (or a given element)
//   ui.apply(save.data.settings);               // language, calm motion, touch controls; call again when settings change
//   ui.onSound = (n) => audio.sfx(MAP[n]);      // menus and counters ask for sounds here
//   ui.onPause = () => app.pause();             // the pause button of the touch controls
//
// During play: ui.hud.* widgets (hud.ts), toast, banner, countdown, say, prompt. Screens live in ui/screens/ and are
// opened with functions: openPause(ui, …).result. `ui.modal` is true while one is open: the app stops the clock then.
import './css/base.css';
import './css/hud.css';
import './css/screens.css';
import { onLang, setLang } from '../core/i18n';
import type { Settings } from '../core/save';
import { add, div, h, replay, span } from './dom';
import { Hud, type ViewId } from './hud';
import { icon, type IconName } from './icons';
import type { Device } from './nav';
import { portrait } from './portraits';
import { ScreenHost } from './screens/host';
import { t } from './strings';
import { TouchControls } from './touch';

export type { IconName } from './icons';
export type UiSound = 'move' | 'ok' | 'back' | 'tab' | 'deny' | 'buy' | 'equip' | 'coin' | 'crystal' | 'record' | 'open' | 'tick' | 'go' | 'roll' | 'toast' | 'say' | 'gift';
export interface ToastOptions { icon?: IconName; tone?: 'good' | 'bad' | 'info' }
export interface BannerOptions { sub?: string; tone?: 'lava' | 'ice' | 'gold'; seconds?: number }
export interface SayOptions { portrait?: string; seconds?: number }

/** Shrinks a one-line text until it fits its parent. Called once per text, never per frame. */
export function fit(el: HTMLElement, maxRem: number, minRem = 2): void {
  el.style.fontSize = `${maxRem}rem`; const room = el.parentElement!.clientWidth, need = el.scrollWidth;
  if (need > room && room > 0) el.style.fontSize = `${Math.max(minRem, (maxRem * room) / need).toFixed(2)}rem`;
}

export class Ui {
  readonly el: HTMLElement; readonly hud: Hud; readonly touch: TouchControls; readonly screens: ScreenHost;
  onSound: ((name: UiSound) => void) | null = null;
  onPause: (() => void) | null = null;
  /** The player switched between keyboard, gamepad and touch. */
  onDevice: ((d: Device) => void) | null = null;
  /** A screen opened over the game, or the last one closed. */
  onModal: ((open: boolean) => void) | null = null;
  /** For automated runs: countdown() resolves at once. */
  instant = false;
  calm = false;
  private toasts = div('toasts'); private banners = div('banners'); private speech = div('speech'); private count = div('countdown');
  private prompts = new Map<ViewId, { el: HTMLElement; text: string | null }>(); private bannerT = 0; private sayT = 0; private countId = 0; private wasModal = false; private touchMode: Settings['touch'] = 'auto'; private playing = false;

  constructor(parent: HTMLElement = document.getElementById('ui') ?? document.body) {
    this.hud = new Hud((n) => this.sound(n)); this.el = div('ui', this.hud.el);
    this.touch = new TouchControls(this.el, () => { this.sound('ok'); this.onPause?.(); });
    add(this.el, [this.banners, this.count, this.speech]); this.screens = new ScreenHost(this); add(this.el, [this.screens.el, this.toasts, div('rotate', icon('phone'), h('p', null, t('rotate')))]);
    parent.append(this.el); onLang(() => { this.el.querySelector('.rotate p')!.textContent = t('rotate'); });
    this.screens.setDevice(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keyboard'); this.setCalm(matchMedia('(prefers-reduced-motion: reduce)').matches);
    void document.fonts?.load('10px "Dela Gothic One"', 'ЖжAa1'); void document.fonts?.load('10px "Onest Variable"', 'ЖжAa1');
  }

  get modal(): boolean { return this.screens.open; }
  get device(): Device { return this.screens.device; }
  sound(n: UiSound): void { this.onSound?.(n); }
  apply(s: Settings): void { this.setCalm(s.calm); this.touchMode = s.touch; setLang(s.lang); document.documentElement.lang = s.lang; this.updateTouch(); }
  private setCalm(on: boolean): void { this.calm = on; this.el.classList.toggle('calm', on); }
  /** A mode that needs controls is running: shows the stick and buttons on touch devices. */
  play(on: boolean): void { this.playing = on; this.updateTouch(); }
  private updateTouch(): void { const on = this.touchMode === 'on' || (this.touchMode === 'auto' && matchMedia('(pointer: coarse)').matches); this.touch.show(on && this.playing && !this.modal); this.el.classList.toggle('touching', on); this.hud.touching = on; }
  /** @internal */ modalChanged_(): void { const m = this.modal; if (m === this.wasModal) return; this.wasModal = m; this.el.classList.toggle('modal', m); this.updateTouch(); this.onModal?.(m); }
  /** @internal A screen opens: words that were on the way out of date leave at once instead of lying under it. */
  hush_(): void { this.room(0); clearTimeout(this.sayT); for (const e of [...this.speech.children, ...this.toasts.children]) { e.classList.add('quick'); e.classList.remove('in'); setTimeout(() => e.remove(), 160); } }
  /** Between modes: no widgets, no speech, no countdown. Open screens stay. */
  clear(): void { this.hud.clear(); this.countId++; this.count.replaceChildren(); clearTimeout(this.sayT); clearTimeout(this.bannerT); this.speech.replaceChildren(); this.room(0); this.banners.replaceChildren(); this.prompts.forEach((p) => p.el.remove()); this.prompts.clear(); }

  toast(text: string, o: ToastOptions = {}): void {
    const tone = o.tone ?? 'info', e = div(`toast t-${tone}`, icon(o.icon ?? (tone === 'good' ? 'check' : tone === 'bad' ? 'warning' : 'info')), span('', text));
    while (this.toasts.childElementCount > 2) this.toasts.firstElementChild!.remove();
    this.toasts.append(e); void e.offsetWidth; e.classList.add('in'); this.sound('toast'); setTimeout(() => { e.classList.remove('in'); setTimeout(() => e.remove(), 260); }, 2200 + text.length * 35);
  }
  banner(text: string, o: BannerOptions = {}): void {
    clearTimeout(this.bannerT); const b = h('b', { 'data-t': text }, text), e = div(`banner t-${o.tone ?? 'lava'}`, div('banner-l', b), o.sub ? h('p', null, o.sub) : null); this.banners.replaceChildren(e); fit(b, 8.5, 3); void e.offsetWidth; e.classList.add('in');
    this.bannerT = setTimeout(() => { e.classList.remove('in'); setTimeout(() => e.remove(), 300); }, (o.seconds ?? 2.2) * 1000) as unknown as number;
  }
  /** 3 · 2 · 1 · RUN! Resolves on RUN. Waits while a screen (pause) is open. clear() cancels it and it never resolves. */
  countdown(last = t('go')): Promise<void> {
    if (this.instant) return Promise.resolve();
    const id = ++this.countId, words = ['3', '2', '1', last];
    return new Promise((ok) => {
      let i = -1, left = 0, last = performance.now();
      const loop = (now: number): void => {
        if (id !== this.countId) return; const dt = Math.min(100, now - last); last = now; if (!this.modal) left -= dt;
        if (left <= 0) { i++; if (i > 3) { this.count.replaceChildren(); return; } const go = i === 3; this.count.replaceChildren(h('b', { class: go ? 'go' : '', 'data-t': words[i] }, words[i])); const word = this.count.firstElementChild as HTMLElement, over = word.offsetWidth / (this.count.clientWidth * 0.94); if (over > 1) word.style.fontSize = `${parseFloat(getComputedStyle(word).fontSize) / over}px`; // long words on narrow screens
          this.sound(go ? 'go' : 'tick'); left = go ? 900 : 750; if (go) ok(); }
        requestAnimationFrame(loop);
      }; requestAnimationFrame(loop);
    });
  }
  /** Speech line at the bottom. `portrait`: a hero or skin id, 'magnus' or 'dragon'. A new line replaces the old one. */
  say(name: string, text: string, o: SayOptions = {}): void {
    clearTimeout(this.sayT); const e = div('say', o.portrait ? div('w-face', portrait(o.portrait)) : null, div('say-t', h('strong', null, name), h('p', null, text))); this.speech.replaceChildren(e); this.room(e.offsetHeight); e.classList.add('in'); this.sound('say');
    this.sayT = setTimeout(() => { this.room(0); e.classList.remove('in'); setTimeout(() => e.remove(), 260); }, (o.seconds ?? 1.8 + text.length * 0.06) * 1000) as unknown as number;
  }
  /** Prompts move up while somebody speaks, so that neither covers the other. */
  private room(px: number): void { this.el.style.setProperty('--say', `${px}px`); }
  /** “E — войти в портал”: the part before the dash becomes a key cap (a hand on touch screens). Safe to call every frame. */
  prompt(text: string | null, view: ViewId = 0): void {
    let p = this.prompts.get(view); if (!p) { if (!text) return; p = { el: div('prompt'), text: null }; this.hud.zone('bc', view).append(p.el); this.prompts.set(view, p); }
    if (p.text === text) return; p.text = text; p.el.classList.toggle('in', !!text); if (!text) return;
    const m = /^(\S{1,8})\s+[—–-]\s+(.+)$/.exec(text); p.el.replaceChildren(...(m ? [span('keycap', m[1]), icon('hand'), span('', m[2])] : [span('', text)])); replay(p.el, 'pop');
  }
}
