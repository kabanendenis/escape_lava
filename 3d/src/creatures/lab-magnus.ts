// Magnus and his hand in the lab.
import * as THREE from 'three';
import { createMagnus, createMagnusHand, loadMagnus, type HandState, type Magnus, type MagnusHand, type MagnusState } from './magnus';
import type { Subject } from './lab';

const lake = (r: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.CircleGeometry(r, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.26, 0.03) })); m.position.y = 0.05; return m; };

export function install(register: (n: string, load: () => Promise<void>, make: (events: string[]) => Subject) => void): void {
  register('magnus', loadMagnus, (events) => {
    let d: Magnus = null!, t = 0, state = '', mood = 0.35; const tgt = new THREE.Vector3(); const root = new THREE.Group(); root.add(lake(90));
    return {
      root, size: 56, centre: new THREE.Vector3(0, 32, 4), states: ['idle', 'rise', 'look', 'roar', 'slam', 'slamR', 'sweep', 'sweepR', 'throw', 'inhale', 'sneeze', 'hurt', 'laugh', 'surprised', 'clap', 'offer', 'chill', 'frozen', 'defeated', 'sleep', 'watch'],
      reset() { d?.dispose(); d = createMagnus({ mood, onEvent: (e) => events.push(`${t.toFixed(2)} ${e}`) }); root.add(d.root); t = 0; (window as unknown as { magnus: Magnus }).magnus = d; },
      play(n) {
        state = n; const loop = ['rise', 'look', 'frozen', 'defeated', 'sleep'].includes(n); if (loop) d.play(n as MagnusState, { blend: n === 'frozen' ? 0.2 : 0.01 });
        if (n !== 'rise' && n !== 'defeated') for (let i = 0; i < (n === 'sleep' ? 260 : 90); i++) d.update(1 / 60);
        if (n === 'chill') { d.chill = 1; for (let i = 0; i < 90; i++) d.update(1 / 60); } if (n === 'offer') { d.offer(0, { x: 12, y: 24, z: 26 }); for (let i = 0; i < 200; i++) d.update(1 / 60); }
        t = 0; events.length = 0; if (n.endsWith('R')) d.play(n.slice(0, -1) as MagnusState, { side: -1 }); else if (!loop && n !== 'idle' && n !== 'watch' && n !== 'offer' && n !== 'chill') d.play(n as MagnusState);
      },
      update(dt) { t += dt; if (state === 'watch') d.lookAt(tgt.set(Math.sin(t) * 40, 20 + 15 * Math.sin(t * 0.7), 45)); d.update(dt); },
      look(v) { mood = v; if (d) d.mood = v; },
      face(out, dir) { const h = d.rig.bone('head'); out.set(0, 8.5, 8).applyMatrix4(h.matrixWorld); dir.set(0, 0, 1).transformDirection(h.matrixWorld); return 15; },
      spheres: () => d.hitSpheres,
    };
  });
  register('hand', loadMagnus, (events) => {
    let d: MagnusHand = null!, t = 0, mood = 0.5; const root = new THREE.Group(); root.add(lake(30));
    const pad = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 8), new THREE.MeshStandardMaterial({ color: 0x3f7fd0, roughness: 0.7 })); pad.position.set(0, 2.5, 5.6); pad.castShadow = pad.receiveShadow = true; root.add(pad);
    return {
      root, size: 10, centre: new THREE.Vector3(0, 6, 2), states: ['idle', 'rise', 'grab', 'slam', 'sweep', 'wave', 'sink', 'hurt', 'frozen'],
      reset() { d?.dispose(); d = createMagnusHand(1, { mood, onEvent: (e) => events.push(`${t.toFixed(2)} ${e}`) }); root.add(d.root); t = 0; },
      play(n) { d.play('idle'); if (n !== 'rise') for (let i = 0; i < 60; i++) d.update(1 / 60); else { d.play('hidden'); d.update(1 / 60); } t = 0; events.length = 0; pad.visible = n === 'grab' || n === 'slam'; if (n !== 'idle') d.play(n as HandState, { height: 3 }); },
      update(dt) { t += dt; d.update(dt); }, look(v) { mood = v; if (d) d.mood = v; },
      face(out, dir) { out.set(0, 7, 0); dir.set(0, 0, 1); return 8; }, spheres: () => d.hitSpheres,
    };
  });
}
