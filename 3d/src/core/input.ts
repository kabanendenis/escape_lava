// Keyboard + mouse, gamepads and touch turned into the same few actions for one or two players.
import type { MoveIntent } from './types';
import { clamp } from './math';

export type Action = 'jump' | 'dash' | 'attack' | 'block' | 'use' | 'item' | 'next' | 'prev' | 'recenter' | 'pause';
export interface TouchState { move: { x: number; y: number }; look: { dx: number; dy: number }; down: Set<string> }

type KeyMap = { up: string[]; down: string[]; left: string[]; right: string[] } & Record<Action, string[]>;
// Alone, a player may use WASD or the arrows, as in the old game (F hits, B is the board).
const SOLO: KeyMap = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  jump: ['Space'], dash: ['ShiftLeft', 'ShiftRight', 'KeyX'], attack: ['KeyF', 'KeyJ', 'Mouse0'], block: ['KeyQ', 'KeyK', 'Mouse2'], use: ['KeyE', 'Enter'], item: ['KeyR', 'KeyB', 'KeyL'],
  next: ['BracketRight', 'WheelDown'], prev: ['BracketLeft', 'WheelUp'], recenter: ['KeyC', 'Mouse1'], pause: ['Escape', 'KeyP'],
};
const DUO: [KeyMap, KeyMap] = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], jump: ['Space'], dash: ['ShiftLeft'], attack: ['KeyF', 'Mouse0'], block: ['KeyQ', 'Mouse2'], use: ['KeyE'], item: ['KeyR'], next: ['KeyV'], prev: ['KeyG'], recenter: ['KeyC'], pause: ['Escape', 'KeyP'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['ControlRight', 'Numpad0', 'KeyM'], dash: ['ShiftRight', 'NumpadDecimal'], attack: ['Enter', 'KeyL', 'Numpad1'], block: ['Slash', 'KeyK', 'Numpad2'], use: ['KeyO', 'Numpad3'], item: ['KeyI', 'Numpad5'], next: ['Numpad6'], prev: ['Numpad4'], recenter: ['KeyU'], pause: ['Backspace'] },
];
// Standard mapping: 0 A, 1 B, 2 X, 3 Y, 4 LB, 5 RB, 6 LT, 7 RT, 9 start, 11 right stick.
const PAD: Record<Action, number[]> = { jump: [0], dash: [1, 7], attack: [2], use: [3], item: [5], block: [6, 4], next: [15], prev: [14], recenter: [11], pause: [9] };
const ACTIONS = Object.keys(PAD) as Action[];

export class PlayerInput {
  /** Left stick: x right, y forward, length ≤ 1. */
  readonly move = { x: 0, y: 0 };
  /** Camera motion since the last frame, radians before sensitivity. */
  readonly look = { x: 0, y: 0 };
  readonly down = new Set<Action>();
  private readonly fresh = new Set<Action>();
  /** Last device used, so prompts can show the right button. */
  device: 'keys' | 'pad' | 'touch' = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  held(a: Action): boolean { return this.down.has(a); }
  /** True once per press. Reading it in fixedUpdate consumes it, so a press is never lost or doubled. */
  pressed(a: Action): boolean { return this.fresh.delete(a); }
  peek(a: Action): boolean { return this.fresh.has(a); }
  /** @internal */
  set(next: Set<Action>): void {
    for (const a of next) if (!this.down.has(a)) this.fresh.add(a);
    this.down.clear(); for (const a of next) this.down.add(a);
  }
  flush(): void { this.fresh.clear(); this.look.x = this.look.y = 0; }
}

export class Input {
  readonly players: [PlayerInput, PlayerInput] = [new PlayerInput(), new PlayerInput()];
  /** 2 = split keyboard, or one gamepad each. */
  count: 1 | 2 = 1;
  sensitivity = 1; invertY = false;
  /** Modes that aim with the mouse turn this on; a click on the canvas then locks the pointer. */
  wantLock = true;
  touch: TouchState | null = null;
  /** Called when the browser drops the pointer lock (Esc). */
  onUnlock: (() => void) | null = null;
  onAny: (() => void) | null = null;
  enabled = true;
  private readonly keys = new Set<string>();
  /** Pressed since the last poll, and released before it: a quick tap still counts for one frame. */
  private readonly fresh = new Set<string>(); private readonly late = new Set<string>();
  private press(code: string): void { this.keys.add(code); this.fresh.add(code); this.late.delete(code); }
  private release(code: string): void { if (this.fresh.has(code)) this.late.add(code); else this.keys.delete(code); }
  private mx = 0; private my = 0; private wheel = 0;
  private releasing = false;
  private readonly next: [Set<Action>, Set<Action>] = [new Set(), new Set()];

  constructor(private readonly canvas: HTMLCanvasElement) {
    const typing = (e: Event): boolean => (e.target as HTMLElement | null)?.closest?.('input,textarea,select') != null;
    window.addEventListener('keydown', (e) => {
      if (typing(e)) return;
      this.press(e.code); this.onAny?.(); this.device(0, 'keys');
      if (this.enabled && /^(Arrow|Space|Tab|Backspace|Slash)/.test(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.release(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      this.press(`Mouse${e.button}`); this.onAny?.(); this.device(0, 'keys');
      if (this.enabled && this.wantLock && this.count === 1 && document.pointerLockElement !== canvas) void Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
    });
    window.addEventListener('pointerup', (e) => this.release(`Mouse${e.button}`));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { this.mx += e.movementX; this.my += e.movementY; } });
    window.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); }, { passive: true });
    window.addEventListener('el-look', (e) => { const d = (e as CustomEvent<{ x: number; y: number }>).detail; this.mx += d.x; this.my += d.y; });
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) return;
      if (!this.releasing) this.onUnlock?.();
      this.releasing = false;
    });
  }
  private device(p: 0 | 1, d: PlayerInput['device']): void { this.players[p].device = d; }
  get locked(): boolean { return document.pointerLockElement === this.canvas; }
  releasePointer(): void { if (this.locked) { this.releasing = true; document.exitPointerLock(); } }
  player(i: 0 | 1): PlayerInput { return this.players[i]; }

  /** Once per drawn frame, before the simulation. */
  poll(dt: number): void {
    const maps = this.count === 2 ? DUO : [SOLO];
    const pads = (navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g && g.connected && g.mapping === 'standard');
    for (let i = 0 as 0 | 1; i < 2; i = (i + 1) as 0 | 1) {
      const p = this.players[i], set = this.next[i];
      set.clear();
      let x = 0, y = 0, lx = 0, ly = 0;
      const map = maps[i];
      if (map && this.enabled) {
        const on = (codes: string[]): boolean => { for (const c of codes) if (this.keys.has(c)) return true; return false; };
        x = (on(map.right) ? 1 : 0) - (on(map.left) ? 1 : 0); y = (on(map.up) ? 1 : 0) - (on(map.down) ? 1 : 0);
        for (const a of ACTIONS) if (on(map[a])) set.add(a);
        if (i === 0) {
          if (this.wheel > 0) set.add('next'); else if (this.wheel < 0) set.add('prev');
          lx = this.mx * 0.0024 * this.sensitivity; ly = this.my * 0.0024 * this.sensitivity;
        }
      }
      // One pad with two players belongs to player 2 (the first keeps the keyboard); two pads go one each.
      const pad = this.count === 1 ? (i === 0 ? pads[0] : undefined) : pads.length >= 2 ? pads[i] : i === 1 ? pads[0] : undefined;
      if (pad && this.enabled) {
        const dz = (v: number): number => (Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84);
        const gx = dz(pad.axes[0] ?? 0), gy = -dz(pad.axes[1] ?? 0), rx = dz(pad.axes[2] ?? 0), ry = dz(pad.axes[3] ?? 0);
        if (gx || gy) { x = gx; y = gy; p.device = 'pad'; }
        lx += rx * Math.abs(rx) * 3.4 * dt * this.sensitivity; ly += ry * Math.abs(ry) * 2.4 * dt * this.sensitivity;
        for (const a of ACTIONS) for (const b of PAD[a]) if (pad.buttons[b]?.pressed) { set.add(a); p.device = 'pad'; this.onAny?.(); }
      }
      if (i === 0 && this.touch && this.enabled) {
        const t = this.touch;
        if (t.move.x || t.move.y) { x = t.move.x; y = t.move.y; p.device = 'touch'; }
        lx += t.look.dx * 0.0055 * this.sensitivity; ly += t.look.dy * 0.0045 * this.sensitivity; t.look.dx = t.look.dy = 0;
        for (const a of ACTIONS) if (t.down.has(a)) { set.add(a); p.device = 'touch'; }
      }
      const len = Math.hypot(x, y), k = len > 1 ? 1 / len : 1;
      p.move.x = x * k; p.move.y = y * k;
      p.look.x += lx; p.look.y += this.invertY ? -ly : ly;
      p.set(set);
    }
    this.mx = this.my = this.wheel = 0; this.fresh.clear(); for (const c of this.late) this.keys.delete(c); this.late.clear();
  }
  flush(): void { this.players[0].flush(); this.players[1].flush(); }
  clearLook(): void { for (const p of this.players) p.look.x = p.look.y = 0; }
}

/** Stick + camera heading → what the motor should do. Call in fixedUpdate; it consumes button presses. */
export function readIntent(p: PlayerInput, cameraYaw: number, out: MoveIntent): MoveIntent {
  const s = Math.sin(cameraYaw), c = Math.cos(cameraYaw);
  out.x = clamp(p.move.y * s - p.move.x * c, -1, 1); out.z = clamp(p.move.y * c + p.move.x * s, -1, 1);
  out.jump = p.pressed('jump'); out.jumpHeld = p.held('jump');
  out.dash = p.pressed('dash');
  out.attack = p.pressed('attack'); out.attackHeld = p.held('attack');
  out.block = p.held('block'); out.use = p.pressed('use');
  return out;
}
