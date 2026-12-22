// HUD widgets. Create them in a mode's init(), call set() as often as you like: the DOM is touched only when the
// visible value changes, and only through transforms, classes and text. remove() one, or ui.hud.clear() for all.
//
// Positions on the 3D picture (plates, damage numbers, arrows) are NDC, as they come out of vector.project(camera):
// x and y from -1 to 1, y up. `view` is the split-screen half, 0 left or 1 right.
import { num } from '../core/i18n';
import { add, div, h, replay, span } from './dom';
import { icon, type IconName } from './icons';
import { portrait } from './portraits';

export type ViewId = 0 | 1;
/** 'both' = the middle of the whole screen, over the seam of a split screen: race clock, team score, boss. */
export type ViewTarget = ViewId | 'both';
export type Zone = 'tl' | 'tc' | 'tr' | 'l' | 'r' | 'bl' | 'bc' | 'br' | 'c';
export type Tone = 'lava' | 'ice' | 'gold' | 'good' | 'bad' | 'stone';
export interface At { view?: ViewTarget; zone?: Zone }
export interface Handle { readonly el: HTMLElement; remove(): void }
export type DamageKind = 'hit' | 'crit' | 'shield' | 'fire' | 'ice' | 'heal' | 'coin' | 'text';

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

abstract class Widget implements Handle {
  constructor(readonly el: HTMLElement, protected hud: Hud, at: At, zone: Zone) { hud.place_(this, at.view ?? 0, at.zone ?? zone); }
  remove(): void { this.hud.forget_(this); this.el.remove(); }
}

export class BarWidget extends Widget {
  private v = -1; private s = -1; private vt: Text; private low = false; private max: number;
  private fill: HTMLElement; private ghost: HTMLElement; private plate: HTMLElement;
  constructor(hud: Hud, o: BarOptions) {
    const fill = h('i', { class: 'fill' }), ghost = h('i', { class: 'ghost' }), plate = h('i', { class: 'plate' }), vt = document.createTextNode('');
    super(div(`w-bar t-${o.tone ?? 'good'}`, o.portrait ? div('w-face', portrait(o.portrait)) : icon(o.icon ?? 'heart', 'w-bar-i'),
      div('w-bar-b', o.label ? span('w-label', o.label) : null, div('w-track', ghost, fill, h('i', { class: 'ticks' }), span('w-num', vt)), div('w-armour', plate))), hud, o, 'tl');
    this.max = o.max ?? 100; this.fill = fill; this.ghost = ghost; this.plate = plate; this.vt = vt; this.set(this.max, 0);
  }
  /** `shield` in the same points as health; the plate bar fills at `shieldMax` (default: the biggest seen). */
  private smax = 0;
  set(value: number, shield = 0, max = this.max, shieldMax = 0): void {
    const v = Math.max(0, Math.ceil(value)), s = Math.max(0, Math.ceil(shield));
    if (v === this.v && s === this.s && max === this.max) return;
    const k = `scaleX(${clamp01(value / max).toFixed(3)})`;
    if (v !== this.v || max !== this.max) {
      if (v < this.v) replay(this.el, 'hit'); else if (this.v >= 0 && v > this.v) replay(this.el, 'heal');
      this.vt.data = String(v); this.fill.style.transform = k; this.ghost.style.transform = k;
      const low = value / max < 0.3; if (low !== this.low) { this.low = low; this.el.classList.toggle('low', low); }
    }
    if (s !== this.s) { if (s < this.s && v === this.v) replay(this.el, 'clang'); this.smax = shieldMax || Math.max(this.smax, s); this.el.classList.toggle('has-armour', this.smax > 0); this.plate.style.transform = `scaleX(${this.smax ? clamp01(s / this.smax).toFixed(3) : 0})`; }
    this.v = v; this.s = s; this.max = max;
  }
}
export interface BarOptions extends At { label?: string; max?: number; tone?: Tone; icon?: IconName; portrait?: string }

export class HeartsWidget extends Widget {
  private n = -1; private list: HTMLElement[];
  constructor(hud: Hud, o: At & { max?: number; icon?: IconName }) {
    const list = Array.from({ length: o.max ?? 3 }, () => span('w-heart', icon(o.icon ?? 'heart'))); super(div('w-hearts', ...list), hud, o, 'tl'); this.list = list; this.set(list.length);
  }
  set(n: number): void { if (n === this.n) return; this.list.forEach((e, i) => e.classList.toggle('off', i >= n)); if (n < this.n) replay(this.el, 'hit'); this.n = n; }
}

export interface GaugeState { /** 0 start, 1 goal */ you: number; lava: number; rivals?: ArrayLike<number>; /** metres between you and the lava, shown as text */ gap?: number }
/** Tall line: goal, you, rivals and the lava. `down` turns it round for the slope: the goal is at the bottom, lava comes from above. */
export class GaugeWidget extends Widget {
  private y = -1; private lv = -1; private r: number[]; private g = -1; private hot = false;
  private you: HTMLElement; private fill: HTMLElement; private marks: HTMLElement[]; private gt: Text; private sign: number;
  constructor(hud: Hud, o: At & { rivals?: { color?: string; portrait?: string }[]; down?: boolean; unit?: string; color?: string }) {
    const you = div('w-g-run you', div('w-g-you')), fill = div('w-g-lava', div('w-g-wave')), gt = document.createTextNode('');
    const marks = (o.rivals ?? []).map((r) => div('w-g-run', h('b', { class: 'w-g-dot', style: `--c:${r.color ?? '#b9a898'}` })));
    super(div(`w-gauge${o.down ? ' down' : ''}`, div('w-g-goal', icon('flag')), div('w-g-body', div('w-g-track', fill), ...marks, you), div('w-g-gap', icon('lava'), span('', gt), span('w-g-unit', o.unit ?? 'м'))), hud, o, 'r');
    if (o.color) this.el.style.setProperty('--you', o.color);
    this.you = you; this.fill = fill; this.marks = marks; this.gt = gt; this.r = marks.map(() => -1); this.sign = o.down ? 1 : -1; this.set({ you: 0, lava: 0 });
  }
  set(s: GaugeState): void {
    const q = 400, y = Math.round(clamp01(s.you) * q), l = Math.round(clamp01(s.lava) * q);
    if (y !== this.y) { this.y = y; this.you.style.transform = `translateY(${(this.sign * y * 100) / q}%)`; }
    if (l !== this.lv) { this.lv = l; this.fill.style.transform = `translateY(${(-this.sign * (q - l) * 100) / q}%)`; }
    if (s.rivals) for (let i = 0; i < this.marks.length; i++) { const v = Math.round(clamp01(s.rivals[i] ?? 0) * q); if (v !== this.r[i]) { this.r[i] = v; this.marks[i].style.transform = `translateY(${(this.sign * v * 100) / q}%)`; } }
    if (s.gap !== undefined) {
      const g = Math.max(0, Math.round(s.gap)); if (g !== this.g) { this.g = g; this.gt.data = String(g); }
      const hot = s.gap < 8; if (hot !== this.hot) { this.hot = hot; this.el.classList.toggle('hot', hot); }
    }
  }
}

export class CounterWidget extends Widget {
  private v = NaN; private tx: Text; private max = '';
  constructor(hud: Hud, o: At & { icon?: IconName; tone?: Tone; label?: string; value?: number; of?: number }) {
    const tx = document.createTextNode(''); super(div(`w-counter t-${o.tone ?? 'gold'}`, icon(o.icon ?? 'coin'), o.label ? span('w-label', o.label) : null, span('w-num', tx)), hud, o, 'tl');
    this.tx = tx; if (o.of) this.max = `/${num(o.of)}`; this.set(o.value ?? 0);
  }
  set(v: number): void { v = Math.round(v); if (v === this.v) return; this.tx.data = num(v) + this.max; if (v > this.v) replay(this.el, 'pop'); else if (v < this.v) replay(this.el, 'hit'); this.v = v; }
}

export class TimerWidget extends Widget {
  private q = -1; private a: Text; private b: Text; private low: number; private hot = false; private last = -1;
  constructor(hud: Hud, o: At & { /** ms: turns hot below this, for a timer that runs down */ low?: number; label?: string; icon?: IconName }) {
    const a = document.createTextNode('0:00'), b = document.createTextNode('.0');
    super(div('w-timer', o.icon ? icon(o.icon) : null, o.label ? span('w-label', o.label) : null, span('w-num', a, span('w-frac', b))), hud, o, 'tc'); this.a = a; this.b = b; this.low = o.low ?? -1;
  }
  set(ms: number): void {
    const q = Math.max(0, Math.floor(ms / 100)); if (q === this.q) return; this.q = q;
    const s = Math.floor(q / 10); if (s !== this.last) { this.last = s; const r = s % 60; this.a.data = `${Math.floor(s / 60)}:${r < 10 ? '0' : ''}${r}`; if (this.hot) replay(this.el, 'beat'); }
    this.b.data = FRAC[q % 10];
    const hot = ms < this.low; if (hot !== this.hot) { this.hot = hot; this.el.classList.toggle('hot', hot); }
  }
}
const FRAC = ['.0', '.1', '.2', '.3', '.4', '.5', '.6', '.7', '.8', '.9'];

export class PlaceWidget extends Widget {
  private p = 0; private n: number; private a = document.createTextNode(''); private b = document.createTextNode('');
  constructor(hud: Hud, o: At & { total: number }) { super(div('w-place'), hud, o, 'tr'); add(this.el, [span('w-p-a', this.a), span('w-p-b', this.b)]); this.n = o.total; this.b.data = `/${o.total}`; }
  set(place: number, total = this.n): void {
    if (total !== this.n) { this.n = total; this.b.data = `/${total}`; }
    if (place === this.p) return; this.a.data = String(place); this.el.dataset.p = String(Math.min(4, place)); if (this.p) replay(this.el, place < this.p ? 'up' : 'dn'); this.p = place;
  }
}

export interface Fighter { name: string; portrait?: string; you?: boolean }
export class TeamsWidget extends Widget {
  private hp: number[][] = [[], []]; private f: HTMLElement[][] = [[], []]; private c: HTMLElement[][] = [[], []]; private st: Text[]; private sc = [-1, -1]; private pips: HTMLElement[][];
  constructor(hud: Hud, o: At & { allies: Fighter[]; enemies: Fighter[]; /** rounds needed to win, drawn as pips */ goal?: number }) {
    const st = [document.createTextNode('0'), document.createTextNode('0')], all: HTMLElement[][] = [[], []], bars: HTMLElement[][] = [[], []];
    const side = (list: Fighter[], i: number): HTMLElement => div(`w-side s${i}`, ...list.slice(0, 4).map((m) => { const b = h('i'); const e = div(`w-man${m.you ? ' you' : ''}`, div('w-face', portrait(m.portrait ?? 'knight')), div('w-man-hp', b), span('w-man-n', m.name)); all[i].push(e); bars[i].push(b); return e; }));
    const pips = [0, 1].map(() => Array.from({ length: o.goal ?? 0 }, () => h('i')));
    super(div('w-teams', side(o.allies, 0), div('w-score', span('s0', st[0]), span('w-dash', ':'), span('s1', st[1]), o.goal ? div('w-pips', div('s0', ...pips[0]), div('s1', ...pips[1])) : null), side(o.enemies, 1)), hud, o, 'tc');
    this.st = st; this.f = bars; this.c = all; this.pips = pips; this.score(0, 0);
  }
  score(a: number, b: number): void {
    [a, b].forEach((v, i) => { if (v === this.sc[i]) return; this.st[i].data = String(v); if (this.sc[i] >= 0) replay(this.el, i ? 'win1' : 'win0'); this.sc[i] = v; this.pips[i].forEach((e, k) => e.classList.toggle('on', k < v)); });
  }
  /** side 0 = allies, 1 = enemies; hp 0..1, 0 = out of the round. */
  fighter(side: 0 | 1, i: number, hp: number): void {
    const q = Math.ceil(clamp01(hp) * 40); if (this.hp[side][i] === q || !this.f[side][i]) return;
    if ((q === 0) !== (this.hp[side][i] === 0)) this.c[side][i].classList.toggle('out', q === 0);
    this.hp[side][i] = q; this.f[side][i].style.transform = `scaleX(${q / 40})`;
  }
}

export class ItemWidget extends Widget {
  private cur: IconName | null = null; private n = 0; private box: HTMLElement; private reel: HTMLElement; private nt = document.createTextNode(''); private run = 0;
  constructor(hud: Hud, o: At & { key?: string }) {
    const box = div('w-i-now'), reel = div('w-i-reel'); super(div('w-item empty', div('w-i-win', box, reel), o.key ? span('keycap', o.key) : null), hud, o, 'br'); this.box = box; this.reel = reel; add(this.el, [span('w-i-n', this.nt)]);
  }
  set(name: IconName | null, count = 1): void {
    if (name !== this.cur) { this.run++; this.reel.classList.remove('go'); this.box.replaceChildren(...(name ? [icon(name)] : [])); this.el.classList.toggle('empty', !name); this.el.dataset.i = name ?? ''; if (name) replay(this.el, 'pop'); this.cur = name; }
    if (count !== this.n) { this.n = count; this.nt.data = count > 1 ? `×${count}` : ''; }
  }
  /** Spins through `pool` and stops on `name`. Resolves when it stops. A set() in between cancels it. */
  async roll(name: IconName, pool: readonly IconName[], seconds = 1.6): Promise<void> {
    this.set(null); const id = ++this.run, strip = [name]; for (let i = 0; i < 14; i++) strip.push(pool[(i * 7 + 3) % pool.length] ?? name);
    this.reel.replaceChildren(...strip.map((n) => icon(n))); this.reel.style.setProperty('--n', String(strip.length - 1)); this.reel.style.animationDuration = `${seconds}s`;
    this.el.classList.remove('empty'); this.reel.classList.add('go'); this.hud.sound('roll');
    await new Promise((ok) => setTimeout(ok, seconds * 1000)); if (id === this.run) this.set(name);
  }
}

export class BossWidget extends Widget {
  private v = -1; private p = -1; private fill: HTMLElement; private ghost: HTMLElement; private pips: HTMLElement[];
  constructor(hud: Hud, o: At & { name: string; portrait?: string; phases?: number }) {
    const fill = h('i', { class: 'fill' }), ghost = h('i', { class: 'ghost' }), pips = Array.from({ length: o.phases ?? 1 }, () => icon('fire')) as unknown as HTMLElement[];
    super(div('w-boss', div('w-boss-t', o.portrait ? div('w-face', portrait(o.portrait)) : null, span('w-boss-n', o.name), span('w-boss-p', ...pips)), div('w-track', ghost, fill, ...Array.from({ length: (o.phases ?? 1) - 1 }, (_, i) => h('i', { class: 'cut', style: `left:${((i + 1) * 100) / (o.phases ?? 1)}%` })))), hud, o, 'tc');
    this.fill = fill; this.ghost = ghost; this.pips = pips; this.set(1, 0);
  }
  /** hp 0..1 of the whole fight; phase from 0. */
  set(hp: number, phase = this.p): void {
    const q = Math.ceil(clamp01(hp) * 500); if (q !== this.v) { if (q < this.v) replay(this.el, 'hit'); this.v = q; const k = `scaleX(${q / 500})`; this.fill.style.transform = k; this.ghost.style.transform = k; }
    if (phase !== this.p) { this.p = phase; this.pips.forEach((e, i) => e.classList.toggle('off', i < phase)); if (phase > 0) replay(this.el, 'rage'); }
  }
}

export class ComboWidget extends Widget {
  private n = 0; private q = -1; private t = document.createTextNode(''); private f = h('i');
  constructor(hud: Hud, o: At) { super(div('w-combo off'), hud, o, 'r'); add(this.el, [span('w-c-x', '×'), span('w-num', this.t), div('w-c-l', this.f)]); }
  /** left 0..1: how much of the combo time is left. Below 2 it hides. */
  set(n: number, left = 1): void {
    if (n !== this.n) { this.el.classList.toggle('off', n < 2); if (n >= 2) { this.t.data = String(n); this.el.dataset.h = n >= 10 ? '3' : n >= 5 ? '2' : '1'; if (n > this.n) replay(this.el, 'pop'); } this.n = n; }
    const q = Math.round(clamp01(left) * 50); if (q !== this.q && n >= 2) { this.q = q; this.f.style.transform = `scaleX(${q / 50})`; }
  }
}

export class CrosshairWidget extends Widget {
  private s = -1; private l = false;
  constructor(hud: Hud, o: At) { super(div('w-cross', h('i'), h('i'), h('i'), h('i'), h('b')), hud, o, 'c'); }
  /** spread 0..1 opens it; locked turns it hot when a target is under it. */
  set(spread = 0, locked = false): void { const q = Math.round(clamp01(spread) * 12); if (q !== this.s) { this.s = q; this.el.style.transform = `scale(${1 + q / 12})`; } if (locked !== this.l) { this.l = locked; this.el.classList.toggle('hot', locked); } }
  hit(): void { replay(this.el, 'mark'); }
}

const RING = 2 * Math.PI * 20;
export class RingWidget extends Widget {
  private q = -1; private c: SVGCircleElement;
  constructor(hud: Hud, o: At & { icon?: IconName; key?: string; tone?: Tone }) {
    const t = document.createElement('template'); t.innerHTML = `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" class="bg"/><circle cx="24" cy="24" r="20" class="fg" stroke-dasharray="${RING}" transform="rotate(-90 24 24)"/></svg>`;
    const s = t.content.firstElementChild as SVGElement; super(div(`w-ring t-${o.tone ?? 'ice'}`, s, icon(o.icon ?? 'dash'), o.key ? span('keycap', o.key) : null), hud, o, 'br'); this.c = s.querySelector('.fg') as SVGCircleElement; this.set(1);
  }
  /** 0 just used … 1 ready. */
  set(v: number): void { const q = Math.floor(clamp01(v) * 40); if (q === this.q) return; this.c.style.strokeDashoffset = String(RING * (1 - q / 40)); if ((q === 40) !== (this.q === 40)) { this.el.classList.toggle('wait', q < 40); if (q === 40 && this.q >= 0) replay(this.el, 'pop'); } this.q = q; }
}

/** Arrow on the edge of the screen for something you cannot see. Hides itself while the target is visible. */
export class ArrowWidget implements Handle {
  readonly el: HTMLElement; private a: HTMLElement; private on = false; private pinned = false; private pin: boolean; private x = 0; private y = 0; private r = 999;
  constructor(private hud: Hud, private view: ViewId, o: { icon?: IconName; portrait?: string; tone?: Tone; color?: string; pin?: boolean }) {
    this.pin = !!o.pin;
    this.a = div('w-arr-p'); this.el = div(`w-arr t-${o.tone ?? 'lava'}`, this.a, div('w-arr-i', o.portrait ? portrait(o.portrait) : icon(o.icon ?? 'skull'))); if (o.color) this.el.style.setProperty('--c', o.color); hud.free_(this.el, view); hud.keep_(this);
  }
  /** NDC position; `behind` = the point is behind the camera (projected z > 1). */
  at(x: number, y: number, behind = false): void {
    if (behind) { x = -x; y = -y; }
    const off = behind || x < -0.96 || x > 0.96 || y < -0.94 || y > 0.94, show = off || this.pin; if (show !== this.on) { this.on = show; this.el.classList.toggle('on', show); } if (!show) return;
    if (off === this.pinned) { this.pinned = !off; this.el.classList.toggle('pin', !off); }
    const v = this.hud.size_(this.view), t = this.hud.touching, k = !off ? 1 : 1 / Math.max(Math.abs(x) / (t ? 0.54 : 0.86), Math.abs(y) / (t ? 0.6 : 0.72), 1e-4), px = Math.round((x * k * 0.5 + 0.5) * v.w), py = Math.round(Math.max(-y * k * 0.5 + 0.5, off ? 0 : 0.27) * v.h), r = off ? Math.round((Math.atan2(-y * v.h, x * v.w) * 180) / Math.PI) : 90;
    if (px !== this.x || py !== this.y) { this.x = px; this.y = py; this.el.style.transform = `translate(${px}px,${py}px)`; }
    if (r !== this.r) { this.r = r; this.a.style.transform = `rotate(${r}deg)`; }
  }
  hide(): void { if (this.on) { this.on = false; this.el.classList.remove('on'); } }
  remove(): void { this.hud.forget_(this); this.el.remove(); }
}

/** Name and small health bar over a head. */
export class PlateWidget implements Handle {
  readonly el: HTMLElement; private f = h('i'); private x = -9999; private y = 0; private s = 0; private on = false; private q = -1;
  constructor(private hud: Hud, private view: ViewId, o: { name: string; tone?: Tone; color?: string; hp?: boolean; /** An arrow instead of a name: this one is you. */ me?: boolean }) {
    this.el = div(`w-plate t-${o.tone ?? 'bad'}`, o.me ? span('w-me') : span('w-plate-n', o.name), o.hp === false ? null : div('w-plate-b', this.f)); if (o.color) this.el.style.setProperty('--c', o.color); hud.free_(this.el, view); hud.keep_(this);
  }
  /** NDC of a point above the head. scale: 1 close, smaller far away; visible=false hides (behind the camera, too far). */
  at(x: number, y: number, visible = true, scale = 1): void {
    const show = visible && x > -1.05 && x < 1.05 && y > -1.05 && y < 1.05; if (show !== this.on) { this.on = show; this.el.classList.toggle('on', show); } if (!show) return;
    const v = this.hud.size_(this.view), px = Math.round((x * 0.5 + 0.5) * v.w * 2) / 2, py = Math.round((-y * 0.5 + 0.5) * v.h * 2) / 2, s = Math.round(scale * 20) / 20;
    if (px !== this.x || py !== this.y || s !== this.s) { this.x = px; this.y = py; this.s = s; this.el.style.transform = `translate(${px}px,${py}px) scale(${s}) translate(-50%,-100%)`; }
  }
  hp(v: number): void { const q = Math.ceil(clamp01(v) * 40); if (q === this.q) return; this.q = q; this.f.style.transform = `scaleX(${q / 40})`; }
  remove(): void { this.hud.forget_(this); this.el.remove(); }
}

const RISE: Keyframe[] = [{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0 }, { transform: 'translate(-50%,-110%) scale(1.25)', opacity: 1, offset: 0.14 }, { transform: 'translate(-50%,-130%) scale(1)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-190%) scale(1)', opacity: 1, offset: 0.72 }, { transform: 'translate(-50%,-240%) scale(.9)', opacity: 0 }];
const RISE_T: KeyframeAnimationOptions = { duration: 900, easing: 'ease-out', fill: 'forwards' };
const POOL = 20;

interface Pane { el: HTMLElement; zones: Record<Zone, HTMLElement>; free: HTMLElement; w: number; h: number; x: number; y: number; fw: number; fh: number; nums: { el: HTMLElement; in: HTMLElement; t: Text }[]; next: number }
const ZONES: Zone[] = ['tl', 'tc', 'tr', 'l', 'r', 'bl', 'bc', 'br', 'c'];

export class Hud {
  readonly el = div('hud'); private panes: Pane[] = []; private shared: Pane | null = null; private live = new Set<Handle>(); private hidden = false;
  constructor(readonly sound: (n: 'roll') => void) { this.pane(0); this.layout(null); addEventListener('resize', () => this.measure()); }

  bar(o: BarOptions = {}): BarWidget { return new BarWidget(this, o); }
  hearts(o: At & { max?: number; icon?: IconName } = {}): HeartsWidget { return new HeartsWidget(this, o); }
  /** Lava distance gauge. The contract calls it minimapLine. */
  minimapLine(o: ConstructorParameters<typeof GaugeWidget>[1] = {}): GaugeWidget { return new GaugeWidget(this, o); }
  counter(o: ConstructorParameters<typeof CounterWidget>[1] = {}): CounterWidget { return new CounterWidget(this, o); }
  timer(o: ConstructorParameters<typeof TimerWidget>[1] = {}): TimerWidget { return new TimerWidget(this, o); }
  place(o: At & { total: number }): PlaceWidget { return new PlaceWidget(this, o); }
  teams(o: ConstructorParameters<typeof TeamsWidget>[1]): TeamsWidget { return new TeamsWidget(this, o); }
  item(o: At & { key?: string } = {}): ItemWidget { return new ItemWidget(this, o); }
  boss(o: ConstructorParameters<typeof BossWidget>[1]): BossWidget { return new BossWidget(this, o); }
  combo(o: At = {}): ComboWidget { return new ComboWidget(this, o); }
  crosshair(o: At = {}): CrosshairWidget { return new CrosshairWidget(this, o); }
  /** Cooldown ring: dash by default. */
  ring(o: ConstructorParameters<typeof RingWidget>[1] = {}): RingWidget { return new RingWidget(this, o); }
  arrow(o: { view?: ViewId; icon?: IconName; portrait?: string; tone?: Tone; color?: string; /** Stays above the place while it is in the picture, too. */ pin?: boolean } = {}): ArrowWidget { return new ArrowWidget(this, o.view ?? 0, o); }
  plate(o: { view?: ViewId; name: string; tone?: Tone; color?: string; hp?: boolean; me?: boolean }): PlateWidget { return new PlateWidget(this, o.view ?? 0, o); }
  /** Number that jumps out of a hit. NDC, like plates. Pooled: the oldest one is reused. */
  damage(x: number, y: number, value: number | string, kind: DamageKind = 'hit', view: ViewId = 0): void {
    if (x < -1.1 || x > 1.1 || y < -1.1 || y > 1.1 || this.hidden) return;
    const p = this.pane(view), n = p.nums[p.next]; p.next = (p.next + 1) % POOL;
    n.t.data = typeof value === 'number' ? String(Math.round(value)) : value; n.el.className = `w-dmg k-${kind}`; n.el.style.transform = `translate(${Math.round((x * 0.5 + 0.5) * p.w)}px,${Math.round((-y * 0.5 + 0.5) * p.h)}px)`; n.in.animate(RISE, RISE_T);
  }

  /** Split screen: pass engine.views (fractions, origin bottom-left), or null for one full picture. */
  layout(views: readonly { x: number; y: number; w: number; h: number }[] | null): void {
    const two = !!views && views.length > 1; if (two) this.pane(1); this.el.classList.toggle('split', two);
    this.panes.forEach((p, i) => { const v = (two ? views[i] : null) ?? { x: 0, y: 0, w: 1, h: 1 }; p.x = v.x; p.y = 1 - v.y - v.h; p.fw = v.w; p.fh = v.h; p.el.style.cssText = `left:${p.x * 100}%;top:${p.y * 100}%;width:${v.w * 100}%;height:${v.h * 100}%`; p.el.hidden = !two && i > 0; });
    this.measure();
  }
  /** Hide everything for a cutscene. */
  show(on: boolean): void { this.hidden = !on; this.el.classList.toggle('hide', !on); }
  /** Remove every widget. The app calls it between modes. */
  clear(): void { for (const w of [...this.live]) w.remove(); this.layout(null); this.show(true); }

  /** The bottom-centre column of a view, for prompts. */
  zone(z: Zone, view: ViewId = 0): HTMLElement { return this.pane(view).zones[z]; }
  /** @internal */ place_(w: Widget, view: ViewTarget, zone: Zone): void { if (view === 'both') { (this.shared ??= this.make('shared', 0)).zones[zone].append(w.el); this.live.add(w); return; } if (view === 1 && !this.el.classList.contains('split')) this.layout([{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }]); this.pane(view).zones[zone].append(w.el); this.live.add(w); }
  /** @internal */ free_(el: HTMLElement, view: ViewId): void { this.pane(view).free.append(el); }
  /** @internal */ keep_(w: Handle): void { this.live.add(w); }
  /** @internal */ forget_(w: Handle): void { this.live.delete(w); }
  /** Set by Ui: thumbs cover the lower corners, so arrows keep closer to the middle. */ touching = false;
  /** @internal */ size_(view: ViewId): { w: number; h: number } { return this.panes[view] ?? this.panes[0]; }
  private measure(): void { const w = innerWidth, hh = innerHeight; for (const p of this.panes) { p.w = w * p.fw; p.h = hh * p.fh; } }
  private pane(i: number): Pane { while (this.panes.length <= i) this.panes.push(this.make(`v${this.panes.length}`, POOL)); return this.panes[i]; }
  private make(cls: string, pool: number): Pane {
    const free = div('hud-free'), zones = Object.fromEntries(ZONES.map((z) => [z, div(`zone z-${z}`)])) as unknown as Record<Zone, HTMLElement>, el = div(`hud-view ${cls}`, free, ...ZONES.map((z) => zones[z])); this.el.append(el);
    const nums = Array.from({ length: pool }, () => { const tx = document.createTextNode(''), inn = span('', tx), e = div('w-dmg', inn); free.append(e); return { el: e, in: inn, t: tx }; });
    return { el, zones, free, w: innerWidth, h: innerHeight, x: 0, y: 0, fw: 1, fh: 1, nums, next: 0 };
  }
}
