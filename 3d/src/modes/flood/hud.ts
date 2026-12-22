// What the player reads: hearts, the one line that says what to do, the clock of the tide, the hotbar and an arrow.
import * as THREE from 'three';
import './flood.css';
import type { Ctx } from '../../core/types';
import { div, h, replay, span } from '../../ui/dom';
import { icon } from '../../ui/icons';
import type { ArrowWidget, BarWidget, CounterWidget, CrosshairWidget, HeartsWidget, TimerWidget, ViewId } from '../../ui/hud';
import { onLang } from '../../core/i18n';
import type { PlayerInput } from '../../core/input';
import type { Game } from './game';
import type { Miner } from './miner';
import { BlockIcons } from './icons';
import { itemName } from './items';
import { s, type Key } from './strings';

const _p = new THREE.Vector3();
class Pane {
  readonly hearts: HeartsWidget; readonly cross: CrosshairWidget; readonly arrow: ArrowWidget; readonly bar = div('fl-bar'); private name = div('fl-name'); private slots: HTMLElement[] = []; private key = ''; private last = -1; private nameT = 0; private lift = 1;
  constructor(private readonly hud: FloodHud, readonly view: ViewId, private readonly m: Miner) {
    const u = hud.ctx.ui.hud; this.hearts = u.hearts({ view, max: m.maxHearts, ...(view ? { zone: 'tr' as const } : {}) }); this.cross = u.crosshair({ view }); this.arrow = u.arrow({ view, icon: 'flag', tone: 'gold', pin: true }); u.zone('bc', view).append(this.bar);
  }
  draw(cam: THREE.PerspectiveCamera, dt: number): void {
    const m = this.m, g = this.hud.g; this.hearts.set(m.hearts); this.cross.set(m.progress > 0 ? 0.3 : 0, m.aiming); this.cross.el.hidden = m.assist || m.frozen;
    let k = ''; for (const q of m.slots) k += `${q.id}.`; if (k !== this.key) { this.key = k; this.build(); }
    if (this.last !== m.at) { this.slots[this.last]?.classList.remove('on'); this.slots[m.at]?.classList.add('on'); this.last = m.at; if (m.slot) { this.name.textContent = itemName(m.slot.id); this.name.classList.add('in'); this.nameT = 1.6; } }
    if (this.nameT > 0 && (this.nameT -= dt) <= 0) this.name.classList.remove('in');
    if (g.hudDirty) m.slots.forEach((q, i) => { const b = this.slots[i]?.querySelector('b'), t = Number.isFinite(q.n) ? String(q.n) : ''; if (b && b.textContent !== t) b.textContent = t; this.slots[i]?.classList.toggle('none', q.n <= 0); });
    if (g.goalOn && !g.over && g.goalAt.distanceToSquared(m.motor.pos) > 14) { _p.copy(g.goalAt).setY(g.goalAt.y + 1).project(cam); const back = _p.z > 1, up = !back && Math.abs(_p.x) < 0.96 && Math.abs(_p.y) < 0.94 ? 0 : back ? -_p.y : _p.y; this.arrow.at(_p.x, _p.y, back); const lift = up === 0 ? 0 : up > 0 ? 26 : -52; if (this.lift !== lift) { this.lift = lift; this.arrow.el.style.marginTop = `${lift}px`; } } else this.arrow.hide();
  }
  private build(): void {
    this.slots = this.m.slots.map((q, i) => { const e = div(`fl-slot${i === this.m.at ? ' on' : ''}`, this.hud.icons.element(q.id), span(''), h('b'), this.hud.g.miners.length === 1 ? h('i', null, String(i + 1)) : null); e.addEventListener('pointerdown', () => this.m.select(i)); return e; });
    const bag = this.hud.g.rules.danger ? null : div('fl-slot fl-bag', icon('bag')); bag?.addEventListener('pointerdown', () => this.hud.g.level?.item(this.m));
    this.bar.replaceChildren(...this.slots, ...(bag ? [bag] : []), this.name); this.last = -1; this.hud.g.hudDirty = true;
  }
  remove(): void { this.bar.remove(); }
}
const HANDS = { keys: 'k', pad: 'p', touch: 't' } as const, KEYS = [['F', 'Q', 'V'], ['Enter', 'K', 'U']] as const;
const cap = (key: string, text: string): HTMLElement => h('span', null, h('kbd', null, key), text);
export class FloodHud {
  private clockKey: Key = 'tideIn';   readonly icons: BlockIcons; private panes: Pane[]; private goal = div('fl-goal'); private goalText = span(''); private shown = -1; private vars = ''; private tide: TimerWidget; private coins: CounterWidget; private keys: HTMLElement[] = []; private helpT = 0; private hand = ''; private bar: BarWidget | null = null; private fade = div('fl-fade'); private skip = div('fl-skip'); private off: () => void;
  constructor(readonly ctx: Ctx, readonly g: Game) {
    const u = ctx.ui.hud, duo = g.miners.length > 1; this.icons = new BlockIcons(g.world); if (duo) u.layout(ctx.engine.views); this.panes = g.miners.map((m, i) => new Pane(this, i as ViewId, m));
    const at = duo ? ('both' as const) : (0 as const); this.tide = u.timer({ view: at, zone: 'tc', icon: 'lava', low: 10000, label: s('tideIn') }); this.tide.el.hidden = true; this.goal.append(icon('flag'), this.goalText); this.goal.hidden = true;
    (this.tide.el.parentElement ?? ctx.ui.hud.zone('tc')).append(this.goal); this.coins = u.counter({ view: 0, zone: 'tl', icon: 'coin', tone: 'gold', value: 0 }); if (!g.rules.danger) { this.coins.el.hidden = true; for (const p of this.panes) p.hearts.el.hidden = true; } ctx.ui.hud.el.append(this.fade, this.skip); this.skip.hidden = true;
    this.off = onLang(() => { this.shown = -1; });
  }
  /** Mouse and keyboard at a glance, for the first seconds of the first levels. */
  help(free = false): void {
    this.helpT = this.g.miners.length > 1 ? 24 : 14; this.free = free; this.hints();
  }
  private free = false;
  private hints(): void {
    const duo = this.g.miners.length > 1, free = this.free; for (const k of this.keys) k.remove(); this.keys.length = 0;
    this.g.miners.forEach((_, i) => {
      if (this.device(i) === 'touch') return; const pad = this.device(i) === 'pad', q = KEYS[i], e = pad ? div('fl-keys', cap('X', s('kDig')), cap('LT', s('kPlace'))) : duo ? div('fl-keys', cap(q[0], s('kDig')), cap(q[1], s('kPlace')), cap(q[2], s('kNext'))) : div('fl-keys', cap(s('mLeft'), s('kDig')), cap(s('mRight'), s('kPlace')), free ? null : cap('T', s('kView')), free ? cap('R', s('kAll')) : null, free ? cap(s('k2'), s('kFly')) : null);
      this.ctx.ui.hud.zone('bc', i as ViewId).prepend(e); this.keys.push(e); 
    });
  }
  draw(cams: readonly THREE.PerspectiveCamera[], dt: number): void {
    const g = this.g, t = g.tide; for (let i = 0; i < this.panes.length; i++) this.panes[i].draw(cams[i] ?? cams[0], dt); g.hudDirty = false; this.coins.set(g.coins);
    let hand = ''; for (let i = 0; i < g.miners.length; i++) hand += HANDS[this.device(i)]; if (hand !== this.hand) { this.hand = hand; this.shown = -1; this.dig = this.button(0); this.put = this.button(1); if (this.helpT > 0) this.hints(); }
    if (this.shown !== g.goalId || (g.goalVars && this.vars !== String(Object.values(g.goalVars)))) { const pop = this.shown !== g.goalId; this.shown = g.goalId; this.vars = g.goalVars ? String(Object.values(g.goalVars)) : ''; this.goal.hidden = !g.goalKey; if (g.goalKey) this.goalText.textContent = s(g.goalKey, { dig: this.dig, put: this.put, ...g.goalVars }); if (pop) replay(this.goal, 'pop'); }
    if (this.helpT > 0 && (this.helpT -= dt) <= 0) for (const k of this.keys) k.classList.add('off');
    const b = g.bar; if (b) { this.bar ??= this.ctx.ui.hud.bar({ view: 0, zone: 'tl', label: s(b.key), max: b.max, icon: b.icon, tone: b.tone ?? 'good' }); this.bar.set(b.value); }
    const c = g.clock, show = !g.over && (!!c || (!t.rising && t.left < 600)), key = c ? c.key : 'tideIn'; if (this.clockKey !== key) { this.clockKey = key; const l = this.tide.el.querySelector('.w-label'); if (l) l.textContent = s(key); } if (this.tide.el.hidden === show) this.tide.el.hidden = !show; if (show) this.tide.set(c ? Math.max(0, c.left * 1000) : Math.max(0, t.left * 1000));
    if (g.over && !this.goal.hidden) this.goal.hidden = true;
  }
  private dig = ''; private put = '';
  /** What the button is called on the device in use; two players see both names. */
  private device(i: number): PlayerInput['device'] { const d = this.ctx.input.player(i as ViewId).device; return i === 0 && d === 'keys' && this.ctx.ui.device === 'touch' ? 'touch' : d; }
  private button(k: 0 | 1): string { const duo = this.g.miners.length > 1, out: string[] = []; this.g.miners.forEach((_, i) => { const d = this.device(i), n = d === 'touch' ? s(k ? 'tPut' : 'tDig') : d === 'pad' ? (k ? 'LT' : 'X') : duo ? KEYS[i][k] : s(k ? 'mRight' : 'mLeft'); if (!out.includes(n)) out.push(n); }); return out.join(' · '); }
  blackout(on: boolean): void { this.fade.classList.toggle('on', on); }
  finale(on: boolean): void { for (const p of this.panes) { p.bar.hidden = on; p.cross.el.hidden = on; } this.skip.hidden = !on; this.skip.textContent = s('skip'); }
  dispose(): void { this.off(); for (const p of this.panes) p.remove(); this.goal.remove(); for (const k of this.keys) k.remove(); this.fade.remove(); this.skip.remove(); }
}
