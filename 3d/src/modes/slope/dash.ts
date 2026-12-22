// The numbers over the picture: place, clock, gift, the line with rivals and lava, names over heads, hints for the first run.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import type { IconName } from '../../ui/icons';
import type { GaugeState, ViewId } from '../../ui/hud';
import type { PlayerInput } from '../../core/input';
import { ITEM_LIST, ITEM_IDS } from './items';
import type { Rider, Sim } from './sim';
import { s } from './strings';

const icon = (id: string): IconName => ITEM_LIST[id as keyof typeof ITEM_LIST].icon as IconName, POOL = ITEM_IDS.map(icon), p = new THREE.Vector3();
export const COLORS = ['#ffb020', '#39c8f0', '#7ed957', '#ff6a5a', '#f4e04a', '#ff9ad0'];

export class Dash {
  private readonly place; private readonly item; private readonly coins; private readonly line; private readonly timer; private readonly names: { r: Rider; w: ReturnType<Ctx['ui']['hud']['plate']> }[] = []; private rolling = false; private readonly st: GaugeState & { rivals: number[] }; private readonly rivals: Rider[]; private hint = 0; private hintT = 0;
  constructor(private readonly ctx: Ctx, private readonly sim: Sim, readonly me: Rider, readonly view: ViewId, private readonly split: boolean, private readonly input: PlayerInput, private readonly teach: boolean) {
    const h = ctx.ui.hud; this.rivals = sim.riders.filter((r) => r !== me); this.st = { you: 0, lava: 0, gap: 0, rivals: this.rivals.map(() => 0) };
    this.timer = view === 0 ? h.timer({ view: split ? 'both' : 0 }) : null; this.place = sim.riders.length > 1 && !sim.endless ? h.place({ view, total: sim.riders.length, zone: 'bl' }) : null; this.item = h.item({ view, key: view ? 'O' : 'E', zone: 'tl' }); this.coins = h.counter({ view, zone: sim.endless ? 'tr' : 'tl', icon: sim.endless ? 'flag' : 'coin' });
    this.line = h.minimapLine({ view, down: true, unit: s('m'), color: COLORS[me.id], rivals: this.rivals.map((r) => ({ color: COLORS[r.id] })) }); for (const r of this.rivals) this.names.push({ r, w: h.plate({ view, name: r.init.name, color: COLORS[r.id], hp: false }) });
  }
  update(dt: number, cam: THREE.PerspectiveCamera, heads: readonly { top: THREE.Vector3 }[]): void {
    const { sim, me } = this, F = sim.endless ? 1 : sim.track.finish; this.timer?.set((me.done ? me.time : me.mode === 'out' ? me.time : sim.t) * 1000); this.place?.set(me.place); this.coins.set(sim.endless ? Math.max(0, me.prog - 27) : me.coins);
    if (me.rolling > 0 && !this.rolling) { this.rolling = true; void this.item.roll(icon(me.next), POOL, me.rolling); } else if (me.rolling <= 0) { this.rolling = false; this.item.set(me.item ? icon(me.item) : null, me.count); }
    const st = this.st, span = 260, base = me.prog - 150; st.you = sim.endless ? 0.58 : me.prog / F; st.lava = sim.endless ? Math.max(0, (sim.ava - base) / span) : Math.max(0, sim.ava / F); st.gap = me.prog - sim.ava; for (let i = 0; i < this.rivals.length; i++) { const g = this.rivals[i].prog; st.rivals[i] = sim.endless ? Math.max(0, Math.min(1, (g - base) / span)) : g / F; } this.line.set(st);
    for (const n of this.names) { const h = heads[n.r.id].top, d = p.copy(h).distanceTo(cam.position), ahead = n.r.mode === 'ride' && d < 70 && d > 3.4; p.project(cam); n.w.at(p.x, p.y + 0.02, ahead && p.z < 1, Math.max(0.5, 1.05 - d * 0.011)); }
    if (this.teach) this.lesson(dt);
  }
  /** One line at a time, gone as soon as it is done. */
  private lesson(dt: number): void {
    const dev = this.input.device, k = (a: 'Move' | 'Jump' | 'Drift' | 'Item'): string => (dev === 'keys' ? (this.view ? { Move: '←/→', Jump: 'M', Drift: 'Shift', Item: 'O' }[a] : s(`keys${a}`)) : a === 'Move' ? s('stick') : dev === 'touch' ? s(`touch${a}`) : a === 'Jump' ? 'A' : a === 'Drift' ? 'B' : 'Y'), { me, sim } = this;
    if (!sim.running) { this.ctx.ui.prompt(s('hintStart', { a: k('Jump') }), this.view); return; } this.hintT += dt;
    const next = (): void => { this.hint++; this.hintT = 0; }; let text: string | null = null;
    switch (this.hint) { case 0: text = s('hintMove', { a: k('Move') }); if (this.hintT > 3.5) next(); break; case 1: if (this.hintT < 0.8) break; text = dev === 'touch' ? s('hintJumpT') : s('hintJump', { a: k('Jump') }); if (me.air || this.hintT > 6) next(); break; case 2: if (this.hintT < 1.2) break; text = s('hintTrick', { a: k('Jump') }); if (me.trick || this.hintT > 8) next(); break; case 3: if (this.hintT < 1.2) break; text = s('hintDrift', { a: k('Drift') }); if (me.driftLv || this.hintT > 8) next(); break; case 4: if (!me.item) { if (this.hintT > 40) next(); break; } text = s('hintItem', { a: k('Item') }); if (this.hintT > 45) next(); break; default: break; }
    if (this.hint === 4 && this.had && !me.item && me.rolling <= 0) next(); this.had = !!me.item; this.ctx.ui.prompt(text && dev === 'touch' ? text.replace(' — ', ': ') : text, this.view);
  }
  private had = false;
  /** Words that jump out of the rider: tricks, places. */
  shout(text: string, y = 0.28): void { const now = this.sim.t; this.row = now - this.said < 0.8 ? (this.row + 1) % 3 : 0; this.said = now; this.ctx.ui.hud.damage(0, y + this.row * 0.13, text, 'text', this.view); }
  private row = 0; private said = -9;
}
