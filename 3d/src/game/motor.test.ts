import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { initPhysics, Physics, RAPIER } from '../core/physics';
import { CharacterMotor } from './motor';
import { emptyIntent, type MoveIntent } from '../core/types';

beforeAll(() => initPhysics());
const DT = 1 / 60;
function rig(at = { x: 0, y: 0, z: 0 }) {
  const ph = new Physics();
  ph.box({ x: 0, y: -0.5, z: 0 }, { x: 40, y: 1, z: 40 });
  const m = new CharacterMotor(ph, at);
  const run = (n: number, w: Partial<MoveIntent> | ((i: number) => Partial<MoveIntent>) = {}, each?: (i: number) => void): void => {
    for (let i = 0; i < n; i++) { ph.beginStep(); each?.(i); m.step(DT, { ...emptyIntent(), ...(typeof w === 'function' ? w(i) : w) }); ph.step(); }
  };
  return { ph, m, run };
}

describe('CharacterMotor', () => {
  it('stands still on the floor', () => {
    const { m, run } = rig({ x: 0, y: 1, z: 0 });
    run(60);
    expect(m.grounded).toBe(true); expect(Math.abs(m.pos.y)).toBeLessThan(0.08); expect(Math.hypot(m.pos.x, m.pos.z)).toBeLessThan(0.01);
  });
  it('reaches full speed fast and stops fast', () => {
    const { m, run } = rig(); run(10); run(15, { z: 1 });
    expect(m.vel.z).toBeGreaterThan(8.8);
    run(12); expect(Math.abs(m.vel.z)).toBeLessThan(0.5);
  });
  it('is never held by the lip of a floor', () => {
    for (let off = 0.02; off < 0.36; off += 0.02) for (const drop of [0, 0.02, 0.1]) {
      const ph = new Physics(); ph.box({ x: 0, y: -0.5, z: 5 }, { x: 6, y: 1, z: 10 }); const m = new CharacterMotor(ph, { x: 0.3, y: drop, z: -off });
      for (let i = 0; i < 60; i++) { ph.beginStep(); m.step(DT, { ...emptyIntent(), z: 1 }); ph.step(); }
      expect(m.pos.z, `heels ${off.toFixed(2)} over the edge`).toBeGreaterThan(3); ph.dispose();
    }
  });
  const peak = (double: boolean, held: boolean): number => {
    const { m, run } = rig(); run(10); let top = 0;
    run(70, (i) => ({ jump: i === 0 || (double && i === 24), jumpHeld: held }), () => { top = Math.max(top, m.pos.y); });
    return top;
  };
  it('jumps about 2.9, taps lower, doubles about 5', () => {
    expect(peak(false, true)).toBeGreaterThan(2.6); expect(peak(false, true)).toBeLessThan(3.1);
    expect(peak(false, false)).toBeLessThan(1.7);
    expect(peak(true, true)).toBeGreaterThan(4.6); expect(peak(true, true)).toBeLessThan(5.6);
  });
  it('covers a gap with one running jump', () => {
    const { m, run } = rig(); run(10); run(20, { z: 1 });
    const from = m.pos.z; run(1, { z: 1, jump: true, jumpHeld: true });
    let n = 0; while (!m.grounded && n++ < 200) run(1, { z: 1, jumpHeld: true });
    expect(m.pos.z - from).toBeGreaterThan(6); expect(m.pos.z - from).toBeLessThan(8.5);
  });
  it('rides a moving platform, sideways and up', () => {
    const { ph, m, run } = rig({ x: 0, y: 2.05, z: 0 });
    const mv = ph.mover(null, { x: 0, y: 1.5, z: 0 }, [RAPIER.ColliderDesc.cuboid(2, 0.5, 2)]);
    const p = new THREE.Vector3(0, 1.5, 0);
    run(30, {}, () => mv.moveTo(p));
    run(120, {}, () => { p.x += 3 * DT; p.y += 2 * DT; mv.moveTo(p); });
    expect(m.grounded).toBe(true); expect(m.pos.x).toBeCloseTo(6, 0); expect(m.pos.y).toBeCloseTo(p.y + 0.5, 0);
    run(60, {}, () => { p.y -= 4 * DT; mv.moveTo(p); });
    expect(m.grounded).toBe(true); expect(Math.abs(m.pos.y - (p.y + 0.5))).toBeLessThan(0.2);
  });
  it('climbs a ledge it nearly reached, but not a wall', () => {
    const { ph, m, run } = rig(); ph.box({ x: 0, y: 2, z: 5 }, { x: 6, y: 4, z: 4 }); run(10);
    run(48, (i) => ({ z: 1, jump: i === 8, jumpHeld: true }));
    expect(m.pos.y).toBeGreaterThan(3.9);
    const b = rig(); b.ph.box({ x: 0, y: 5, z: 5 }, { x: 6, y: 10, z: 4 }); b.run(10); b.run(120, (i) => ({ z: 1, jump: i === 8, jumpHeld: true }));
    expect(b.m.pos.y).toBeLessThan(0.2);
  });
  it('walks up steps and slopes', () => {
    const { ph, m, run } = rig();
    for (let i = 0; i < 4; i++) ph.box({ x: 0, y: 0.2 + i * 0.4, z: 3.5 + i }, { x: 6, y: 0.4 + i * 0.001, z: 1 });
    ph.box({ x: 0, y: 0.8, z: 9 }, { x: 6, y: 1.6, z: 4 }); run(10); run(58, { z: 1 });
    expect(m.pos.y).toBeGreaterThan(1.4);
  });
  it('is thrown by a hit and recovers', () => {
    const { m, run } = rig(); run(10); m.knock(12, 9, 0, 0.3); run(20); expect(m.pos.x).toBeGreaterThan(2); run(80); expect(m.state).toBe('move'); expect(m.grounded).toBe(true);
  });
});
