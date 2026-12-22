// The lava sea and its timetable. A warning comes before every rise, so that nobody is ever caught by surprise.
import type { VoxelWorld } from '../../voxel';

export interface Wave { /** Seconds after the previous wave has finished (or after the start). */ wait: number; to: number; /** Blocks per second. */ speed: number }
export class Tide {
  /** 0 calm … 1 rising. Drives the red line, the glow on the horizon and the music. */
  alarm = 0; rising = false; /** Seconds until the next rise, Infinity when none is planned. */ left = Infinity;
  onWarn: (() => void) | null = null; onRise: (() => void) | null = null; onRest: (() => void) | null = null;
  warn = 9; private list: Wave[] = []; private warned = false; /** Finished waves. */ count = 0; paused = false;
  constructor(private readonly w: VoxelWorld) {}
  plan(...waves: Wave[]): void { this.list.push(...waves); if (this.left === Infinity && !this.rising) this.load(); }
  clear(): void { this.list.length = 0; this.left = Infinity; this.warned = false; }
  /** Bring the next wave forward. */
  hurry(seconds: number): void { if (!this.rising) this.left = Math.min(this.left, seconds); }
  private load(): void { this.left = this.list.length ? this.list[0].wait : Infinity; this.warned = false; }
  get level(): number { return this.w.seaLevel; }
  /** Where the next (or the running) wave will stop. */
  get next(): number { return this.list.length ? this.list[0].to : this.w.seaLevel; }
  update(dt: number): void {
    if (this.paused) return;
    if (this.rising) {
      if (Math.abs(this.w.seaLevel - this.list[0].to) < 0.01) { this.rising = false; this.list.shift(); this.count++; this.load(); this.onRest?.(); }
    } else if (this.list.length) {
      this.left -= dt;
      if (!this.warned && this.left <= this.warn) { this.warned = true; this.onWarn?.(); }
      if (this.left <= 0) { this.rising = true; this.w.rise(this.list[0].to, this.list[0].speed); this.onRise?.(); }
    }
    const want = this.rising ? 1 : this.warned ? 0.75 : 0; this.alarm += (want - this.alarm) * Math.min(1, dt * 1.4);
  }
}
