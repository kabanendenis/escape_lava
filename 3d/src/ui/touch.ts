// On-screen controls for phones and tablets. core/input.ts reads `state` every frame:
//   state.move        left stick, x right and y up, length 0..1
//   state.look        pixels the right thumb moved since you last read them: read, then set both to 0
//   state.down        'jump' | 'dash' | 'attack' | 'use' while the button is held
// Buttons under a thumb can also be dragged to turn the camera, so aiming works while attacking.
import { div, h } from './dom';
import { icon, type IconName } from './icons';

export type TouchButton = 'jump' | 'dash' | 'attack' | 'use';
export interface TouchState { move: { x: number; y: number }; look: { dx: number; dy: number }; down: Set<string> }
const BUTTONS: [TouchButton, IconName][] = [['attack', 'sword'], ['jump', 'jump'], ['dash', 'dash'], ['use', 'hand']];

export class TouchControls {
  readonly state: TouchState = { move: { x: 0, y: 0 }, look: { dx: 0, dy: 0 }, down: new Set() };
  readonly el: HTMLElement; private base: HTMLElement; private knob: HTMLElement; private btn = {} as Record<TouchButton, HTMLElement>;
  private stick = -1; private ox = 0; private oy = 0; private fingers = new Map<number, { x: number; y: number; b?: TouchButton }>();

  constructor(parent: HTMLElement, onPause: () => void) {
    this.knob = div('t-knob'); this.base = div('t-base', this.knob);
    const pad = div('t-buttons', ...BUTTONS.map(([id, ic]) => (this.btn[id] = div(`t-btn t-${id}`, icon(ic)))));
    const pause = h('button', { class: 't-pause', 'aria-label': 'pause', onclick: onPause }, icon('pause'));
    this.el = div('touch', this.base, pad, pause); parent.append(this.el);
    this.el.addEventListener('pointerdown', (e) => this.start(e)); this.el.addEventListener('pointermove', (e) => this.move(e));
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.el.addEventListener(n, (e) => this.end(e));
    this.el.addEventListener('contextmenu', (e) => e.preventDefault()); addEventListener('blur', () => this.reset());
  }
  show(on: boolean): void { if (this.el.classList.contains('on') === on) return; this.el.classList.toggle('on', on); if (!on) this.reset(); }
  /** Another picture on a button: the weapon in hand, the item to use. */
  setIcon(b: TouchButton, name: IconName): void { this.btn[b].replaceChildren(icon(name)); }
  enable(b: TouchButton, on: boolean): void { this.btn[b].classList.toggle('off', !on); if (!on) this.state.down.delete(b); }

  private start(e: PointerEvent): void {
    const target = e.target as Element; if (target.closest('.t-pause')) return;
    e.preventDefault(); this.el.setPointerCapture(e.pointerId);
    const hit = BUTTONS.find(([id]) => this.btn[id].contains(target))?.[0];
    if (!hit && e.clientX < innerWidth * 0.42 && this.stick < 0) {
      this.stick = e.pointerId; const r = this.base.offsetWidth / 2; this.ox = Math.max(r, e.clientX); this.oy = Math.min(innerHeight - r, Math.max(r, e.clientY));
      this.base.style.transform = `translate(${this.ox - r}px,${this.oy - r}px)`; this.base.classList.add('held'); this.tilt(e); return;
    }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, b: hit });
    if (hit) { this.state.down.add(hit); this.btn[hit].classList.add('held'); try { navigator.vibrate?.(8); } catch { /* not allowed */ } }
  }
  private move(e: PointerEvent): void {
    if (e.pointerId === this.stick) { this.tilt(e); return; }
    const f = this.fingers.get(e.pointerId); if (!f) return;
    this.state.look.dx += e.clientX - f.x; this.state.look.dy += e.clientY - f.y; f.x = e.clientX; f.y = e.clientY;
  }
  private end(e: PointerEvent): void {
    if (e.pointerId === this.stick) { this.stick = -1; this.state.move.x = this.state.move.y = 0; this.knob.style.transform = ''; this.base.style.transform = ''; this.base.classList.remove('held'); return; }
    const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId);
    if (f.b && ![...this.fingers.values()].some((o) => o.b === f.b)) { this.state.down.delete(f.b); this.btn[f.b].classList.remove('held'); }
  }
  private tilt(e: PointerEvent): void {
    const r = this.base.offsetWidth * 0.36; let x = (e.clientX - this.ox) / r, y = (e.clientY - this.oy) / r; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    this.knob.style.transform = `translate(${x * r}px,${y * r}px)`; const dead = Math.min(1, l) < 0.14; this.state.move.x = dead ? 0 : x; this.state.move.y = dead ? 0 : -y;
  }
  reset(): void { this.stick = -1; this.fingers.clear(); this.state.down.clear(); this.state.move.x = this.state.move.y = this.state.look.dx = this.state.look.dy = 0; this.knob.style.transform = ''; this.base.style.transform = ''; this.base.classList.remove('held'); for (const [b] of BUTTONS) this.btn[b].classList.remove('held'); }
}
