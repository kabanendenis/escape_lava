// What people see during the fight: cameras that keep the nearest rival in the picture, bars, plates, arrows, numbers,
// and the camera that flies with the last one out.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { damp, clamp, dampAngle, wrapAngle } from '../../core/math';
import type { Hit } from '../../game/combat';
import type { ArrowWidget, BarWidget, ComboWidget, PlateWidget, RingWidget, TeamsWidget, ViewId } from '../../ui/hud';
import type { Fight, Man } from './fight';

interface Eye { man: Man; view: ViewId; bar: BarWidget; dash: RingWidget; combo: ComboWidget; hits: number; hitAt: number; plates: Map<Man, PlateWidget>; arrows: Map<Man, ArrowWidget>; me: PlateWidget; still: number; watching: Man | null; watchAt: number }
const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _a = new THREE.Vector3(), TEAM = ['#ffb13d', '#6fe3f2', '#e8a08a'];

/** The camera stands a little to the side, so the hero's own head never hides the duel. */
const ASIDE = 0.32;
export class View {
  readonly eyes: Eye[] = []; private readonly teams: TeamsWidget; readonly cine = new THREE.PerspectiveCamera(50, 1, 0.15, 900); mode: 'play' | 'intro' | 'fly' | 'podium' = 'play'; t = 0; private flyTo: Man | null = null; private flyA = 0; private readonly flyAt = new THREE.Vector3(); time = 0;
  constructor(readonly ctx: Ctx, readonly fight: Fight, goal: number) {
    const { hud } = ctx.ui, humans = fight.men.filter((m) => m.spec.human !== undefined), split = humans.length === 2;
    if (split) hud.layout([{ x: 0, y: 0, w: 0.5, h: 1 }, { x: 0.5, y: 0, w: 0.5, h: 1 }]);
    const face = (m: Man) => ({ name: m.spec.name, portrait: m.spec.skin, you: m.spec.human !== undefined }); this.teams = hud.teams({ view: split ? 'both' : 0, allies: fight.men.filter((m) => m.team === 0).map(face), enemies: fight.men.filter((m) => m.team === 1).map(face), goal });
    for (const m of humans) {
      const view = m.spec.human as ViewId, e: Eye = { man: m, view, bar: hud.bar({ view, zone: 'bl', label: m.spec.name, max: m.f.maxHp, icon: 'heart', portrait: m.spec.skin, tone: 'lava' }), dash: hud.ring({ view, zone: 'br' }), combo: hud.combo({ view, zone: 'r' }), hits: 0, hitAt: -9, plates: new Map(), arrows: new Map(), me: hud.plate({ view, name: '', hp: false, me: true }), still: 9, watching: null, watchAt: -9 };
      for (const o of fight.men) if (o !== m) { e.plates.set(o, hud.plate({ view, name: o.spec.name, color: this.color(o, m) })); if (o.team !== m.team) e.arrows.set(o, hud.arrow({ view, portrait: o.spec.skin || 'basalt_guardian', color: this.color(o, m) })); }
      const cam = m.hero.camera!; cam.auto = 0; cam.pitch = 0.42; cam.distance = split ? fight.arena.view + 1 : fight.arena.view; cam.height = 1.7; cam.air = fight.arena.air; this.eyes.push(e);
    }
    for (const e of this.eyes) e.dash.el.classList.add('dash-ring'); this.play();
  }
  private color(o: Man, me: Man): string { return o.team === 2 ? TEAM[2] : o.team === me.team ? TEAM[0] : TEAM[1]; }
  play(): void { this.mode = 'play'; this.ctx.ui.hud.show(true); this.ctx.engine.setViews(this.eyes.length ? this.eyes.map((e) => e.man.hero.camera!.camera) : [this.cine]); if (!this.eyes.length) this.mode = 'intro'; }
  private cut(mode: View['mode']): void { this.mode = mode; this.t = 0; this.ctx.engine.setViews([this.cine]); this.ctx.ui.hud.show(false); }
  intro(): void { this.cut('intro'); }
  podium(): void { this.cut('podium'); }
  fly(m: Man): void { const was = this.current(); this.cut('fly'); this.ctx.ui.hud.show(true); this.flyTo = m; const p = m.hero.motor.pos, v = m.hero.motor.vel; this.flyAt.copy(p); const a = Math.atan2(v.x, v.z), side = Math.atan2(was.position.x - p.x, was.position.z - p.z); this.flyA = a + (wrapAngle(side - a) > 0 ? 1.25 : -1.25); this.cine.position.copy(was.position); }
  private current(): THREE.PerspectiveCamera { return this.ctx.engine.views[0].camera; }
  snap(): void { for (const e of this.eyes) { const m = e.man.hero.motor; e.man.hero.camera!.snap(m, m.yaw); e.watching = null; e.hits = 0; e.combo.set(0); } }
  /** The man this person looks at: themself, or a friend who still fights. */
  private subject(e: Eye): Man {
    if (e.man.f.alive || e.man.gone < 1.2) { e.watching = null; return e.man; }
    if (e.watching?.f.alive) return e.watching; e.watching = this.fight.men.find((m) => m.f.alive && m.team === e.man.team) ?? this.fight.men.find((m) => m.f.alive) ?? e.man; return e.watching;
  }

  update(dt: number, alpha: number): void {
    this.t += dt; this.time += dt; const { ctx, fight } = this, R = fight.arena.radius;
    for (const e of this.eyes) {
      const cam = e.man.hero.camera!, who = this.subject(e), input = ctx.input.player(e.view), m = who.hero.motor; e.still = input.look.x || input.look.y ? 0 : e.still + dt;
      // Turns by itself, slowly, toward the rivals: a child fights with one hand on the keys.
      let near: Man | null = null, best = 1e9; for (const o of fight.men) if (o.f.alive && o.team !== who.team) { const d = o.hero.motor.pos.distanceToSquared(m.pos) + (o === fight.giant ? 9 : 0); if (d < best) { best = d; near = o; } }
      if (near && e.still > 1.2 && fight.running) { const p = near.hero.motor.pos, dx = p.x - m.pos.x, dz = p.z - m.pos.z, d = Math.hypot(dx, dz); if (d > 0.9) { const to = Math.atan2(dx, dz), side = wrapAngle(cam.yaw - to) < 0 ? -ASIDE : ASIDE, off = Math.abs(wrapAngle(to + side - cam.yaw)); cam.yaw = dampAngle(cam.yaw, to + side, clamp((d - 0.5) / 4) * (off > 0.35 ? 1.9 : 0.7), dt); } }
      // Close in for a duel, step back when the rivals are far.
      cam.distance = damp(cam.distance, (this.eyes.length > 1 ? 1 : 0) + fight.arena.view - 1.7 * (1 - clamp((Math.sqrt(best) - 3) / 7)), 0.9, dt);
      if (who.gone < 90) cam.update(dt, alpha, m, input); else { input.look.x = input.look.y = 0; }
    }
    if (this.mode === 'intro') { const a = 0.9 + this.t * 0.42, k = clamp(this.t / 3), r = R + 5 - k * 5; this.cine.position.set(Math.sin(a) * r, 10 - k * 4, Math.cos(a) * r); this.cine.lookAt(0, 0.5, 0); this.fov(52); }
    if (this.mode === 'podium') { const a = Math.sin(this.t * 0.22) * 0.55, r = 14 - clamp(this.t / 4) * 3; this.cine.position.set(Math.sin(a) * r, 4.3, Math.cos(a) * r); this.cine.lookAt(0, 4.05, 0); this.fov(46); }
    if (this.mode === 'fly') {
      const o = this.flyTo!; if (o.gone < 90) o.hero.motor.at(alpha, this.flyAt); const k = 1 - Math.exp(-(this.t < 0.02 ? 60 : 5.5) * Math.max(dt, 0.004) * 3); _c.set(this.flyAt.x + Math.sin(this.flyA) * 6.2, Math.max(this.flyAt.y + 2.4, fight.arena.level + 3), this.flyAt.z + Math.cos(this.flyA) * 6.2); this.cine.position.lerp(_c, k); _a.copy(this.flyAt); _a.y += 1; this.cine.lookAt(_a); this.fov(50);
      const sh = ctx.engine.shakeAmount; if (sh > 0.01) this.cine.rotateZ(Math.sin(performance.now() * 0.04) * 0.03 * sh * sh);
    }
    const eye = this.current(); ctx.fx.followShadow(this.mode === 'play' && this.eyes[0] ? this.subject(this.eyes[0]).hero.character.root.position : _v.set(0, 0, 0));
    fight.draw(dt, alpha, eye.position); this.widgets();
  }
  private fov(f: number): void { if (Math.abs(this.cine.fov - f) > 0.01) { this.cine.fov = f; this.cine.updateProjectionMatrix(); } }

  private widgets(): void {
    const { fight } = this; let ia = 0, ib = 0; this.teams.score(fight.score[0], fight.score[1]); for (const m of fight.men) if (m.team < 2) this.teams.fighter(m.team as 0 | 1, m.team === 0 ? ia++ : ib++, m.f.alive ? Math.max(0.03, m.f.hp / m.f.maxHp) : 0);
    for (const e of this.eyes) {
      const f = e.man.f; e.bar.set(Math.ceil(f.hp), Math.ceil(f.armour), f.maxHp, Math.max(1, f.maxArmour)); e.dash.set(e.man.hero.motor.dashReady); if (e.hits > 0) { const left = 1 - (this.time - e.hitAt) / 1.6; if (left <= 0) { e.hits = 0; e.combo.set(0); } else e.combo.set(e.hits, left); }
      const cam = e.man.hero.camera!.camera, live = this.mode === 'play', who = this.subject(e); if (live) cam.updateMatrixWorld();
      const mine = live && f.alive && fight.men.length > 2; if (mine) { e.man.hero.character.root.getWorldPosition(_v); _v.y += 2.75 * e.man.hero.character.root.scale.y; _v.project(cam); } e.me.at(_v.x, _v.y, mine && _v.z < 1);
      for (const [o, plate] of e.plates) {
        const on = live && o.f.alive && o.gone === 0 && o !== who, arrow = e.arrows.get(o); if (!on) { plate.at(0, 0, false); arrow?.hide(); continue; } o.hero.character.root.getWorldPosition(_v); const d = cam.position.distanceTo(_v); _v.y += (o === fight.giant ? 4.4 : 2.75) * o.hero.character.root.scale.y; _v.project(cam);
        const behind = _v.z > 1; plate.at(_v.x, _v.y, !behind, clamp(13 / d, 0.62, 1.05)); plate.hp((o.f.hp + o.f.armour) / (o.f.maxHp + o.f.maxArmour)); arrow?.at(_v.x, _v.y, behind);
      }
    }
  }
  hit(victim: Man | null, h: Hit, blocked: boolean, dealt: number): void {
    for (const e of this.eyes) {
      const mine = h.by === e.man.f; if (!mine && victim !== e.man) continue; if (mine && !blocked) { e.hits++; e.hitAt = this.time; }
      if (!mine || dealt < 0.5) continue; const cam = e.man.hero.camera!.camera; _v.copy(h.at); _v.y += 1.1; _v.project(cam); if (_v.z < 1 && this.mode === 'play') this.ctx.ui.hud.damage(_v.x, _v.y, Math.round(dealt), blocked ? 'shield' : h.heavy ? 'crit' : h.element ?? 'hit', e.view);
    }
  }
  private said = ''; private saidAt = -9; private step = 0;
  /** Two words at once stand one above the other; the same word twice in a row is said once. */
  word(at: THREE.Vector3, text: string): void {
    const now = this.ctx.engine.time; if (now - this.saidAt < 0.5) { if (text === this.said) return; this.step = (this.step + 1) % 3; } else this.step = 0; this.said = text; this.saidAt = now;
    for (const e of this.eyes) { _v.copy(at); _v.y += 2.2 + this.step * 0.75; _v.project(e.man.hero.camera!.camera); if (_v.z < 1 && Math.abs(_v.x) < 1 && this.mode === 'play') this.ctx.ui.hud.damage(_v.x, _v.y, text, 'text', e.view); } }
}

