// «Дракон»: the hunt, the flight and the giant. Each is a class of its own; this file only picks one.
import type { Ctx, GameMode, ModeSetup } from '../../core/types';
import type { Variant } from './variant';

class Dragon implements GameMode {
  readonly id = 'dragon' as const; private v!: Variant;
  async init(ctx: Ctx, setup: ModeSetup, progress: (p: number) => void): Promise<void> {
    const id = setup.variant ?? 'hunt';
    this.v = id === 'fly' ? new (await import('./fly')).Fly() : id === 'magnus' ? new (await import('./finale')).Finale() : new (await import('./hunt')).Hunt();
    await this.v.init(ctx, setup, progress);
  }
  start(): void { this.v.start(); }
  fixedUpdate(dt: number): void { this.v.fixedUpdate(dt); }
  update(dt: number, alpha: number): void { this.v.update(dt, alpha); }
  earned(): number { return this.v?.earned?.() ?? 0; }
  debugState(): Record<string, unknown> { return this.v.debugState(); }
  dispose(): void { this.v?.dispose(); }
}
export const create = (): GameMode => new Dragon();
