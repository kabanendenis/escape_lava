// Developer playground: every piece of the kit, three bots walking about, and a dummy to hit. ?mode=lab
import * as THREE from 'three';
import type { Ctx, GameMode, ModeSetup } from '../../core/types';
import { emptyIntent } from '../../core/types';
import { readIntent } from '../../core/input';
import { Rng } from '../../core/math';
import { Hero } from '../../game/hero';
import { Kit } from '../../game/kit';
import { Combat } from '../../game/combat';
import { separate, type CharacterMotor } from '../../game/motor';
import { botCast } from '../../game/bots';
import { weaponFor } from '../../game/loadout';
import type { Lava } from '../../fx/lava';

class Lab implements GameMode {
  readonly id = 'lab' as const;
  private ctx!: Ctx; private kit!: Kit; private combat!: Combat; private lava!: Lava;
  private heroes: Hero[] = []; private motors: CharacterMotor[] = []; private rng = new Rng(1);
  private humans = 1; private wander: { x: number; z: number; t: number }[] = [];

  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    this.ctx = ctx; this.rng = new Rng(setup.seed ?? 1);
    await ctx.assets.load(['heroes', 'platformer', 'nature', 'weapons'], progress);
    ctx.fx.environment((setup.env as 'volcano') ?? 'volcano');
    this.lava = ctx.fx.createLava({ size: 300, level: -4 });
    const kit = (this.kit = new Kit(ctx)); this.combat = new Combat(ctx);
    for (let x = -4; x <= 4; x++) for (let z = -3; z <= 3; z++) kit.put(`platform_4x4x1_${(x + z) & 1 ? 'blue' : 'green'}`, { x: x * 4, y: -1, z: z * 4 });
    for (let i = 0; i < 6; i++) kit.put('platform_2x2x1_red', { x: -14 + i * 2, y: i * 0.5 - 0.5, z: 15 });
    kit.put('platform_4x4x4_blue', { x: 0, y: 0, z: 16 }); kit.put('platform_4x4x4_red', { x: 6, y: 1.5, z: 20 }); kit.put('platform_slope_4x4x4_yellow', { x: 12, y: 0, z: 14 });
    kit.moving('platform_4x4x1_yellow', [{ x: 12, y: 3, z: 22 }, { x: 24, y: 6, z: 22 }], 7);
    kit.turning('platform_6x6x1_green', { x: -22, y: 0, z: 0 }, 0.7);
    for (let i = 0; i < 4; i++) kit.crumble('floor_wood_2x2', { x: 20 + i * 3, y: 0, z: 0 });
    kit.pad({ x: 8, y: 0, z: -8 }, 27); kit.hammer({ x: -8, y: 8.2, z: 6 }); kit.roller({ x: -8, y: 0.3, z: -6 }); kit.spikes({ x: 10, y: 0, z: 4 }, { period: 2 });
    kit.coinLine({ x: 20, y: 1.4, z: 0 }, { x: 29, y: 1.4, z: 0 }, 6); kit.coinLine({ x: 8, y: 4, z: -8 }, { x: 8, y: 11, z: -8 }, 6);
    for (let i = 0; i < 6; i++) kit.put(`Tree_${1 + (i % 4)}_A`, { x: -16 + i * 6, y: 0, z: -12 }, { solid: false });
    kit.finish();
    this.humans = setup.players ?? 1;
    const cast = botCast(this.rng, 3, 3, 'ru');
    for (let i = 0; i < 4; i++) {
      const human = i < this.humans, h = new Hero(ctx, { at: { x: i * 3 - 3, y: 0.2, z: -2 }, skin: human ? ctx.save.data.equipped.skin : cast[i - 1].skin, view: human ? (i as 0 | 1) : undefined });
      this.heroes.push(h); this.motors.push(h.motor); this.wander.push({ x: 0, z: 0, t: 0 });
      const f = this.combat.add({ name: human ? ctx.save.data.name : cast[i - 1].name, team: i, motor: h.motor, character: h.character, weapon: weaponFor(human ? 'iron' : i === 1 ? 'hammer_basalt' : 'axe_iron'), human });
      h.fighter = f; kit.bodies.push({ motor: h.motor, hazard: () => f.invuln <= 0, coin: human ? () => {} : undefined });
    }
    const eyes = this.heroes.slice(0, this.humans); for (const h of eyes) h.camera!.snap(h.motor, 0);
    ctx.engine.setViews(eyes.map((h) => h.camera!.camera));
  }
  start(): void { this.ctx.audio.music('battle'); }
  fixedUpdate(dt: number): void {
    this.kit.step(dt); this.combat.step(dt);
    this.heroes.forEach((h, i) => {
      const w = i < this.humans ? readIntent(this.ctx.input.player(i as 0 | 1), h.camera!.yaw, h.intent) : Object.assign(h.intent, emptyIntent());
      if (i >= this.humans) { const g = this.wander[i]; if ((g.t -= dt) <= 0) { g.t = this.rng.range(0.5, 2); g.x = this.rng.range(-1, 1); g.z = this.rng.range(-1, 1); } w.x = g.x * 0.6; w.z = g.z * 0.6; if (Math.abs(h.motor.pos.x) > 14) w.x = -Math.sign(h.motor.pos.x); if (Math.abs(h.motor.pos.z) > 10) w.z = -Math.sign(h.motor.pos.z); }
      this.combat.control(h.fighter!, w, dt); h.motor.step(dt, w); h.motor.push.set(0, 0, 0);
      if (h.motor.pos.y < this.lava.heightAt(h.motor.pos.x, h.motor.pos.z)) { this.lava.splash(h.motor.pos, 1); this.ctx.audio.sfx('splash_lava', { at: h.motor.pos }); h.fighter!.revive({ x: 0, y: 3, z: 0 }); }
    });
    separate(this.motors); this.kit.touch(dt);
  }
  update(dt: number, alpha: number): void {
    for (let i = 0; i < this.humans; i++) this.heroes[i].camera!.update(dt, alpha, this.heroes[i].motor, this.ctx.input.player(i as 0 | 1));
    for (const h of this.heroes) h.draw(dt, alpha, this.heroes[0].camera!.camera.position);
    this.kit.update(dt); this.ctx.fx.followShadow(this.heroes[0].character.root.position);
  }
  debugState(): Record<string, unknown> { return { heroes: this.heroes.map((h) => ({ p: h.motor.pos.toArray().map((v) => +v.toFixed(2)), hp: Math.round(h.fighter!.hp), s: h.motor.state, g: h.motor.grounded })) }; }
  dispose(): void { for (const h of this.heroes) h.dispose(); }
}
export const create = (): GameMode => new Lab();
