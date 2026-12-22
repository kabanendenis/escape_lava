// Lines of wind that stand still in the world while you tear past them. One set per camera.
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { Spot, plane, type Track } from './track';
import { Swarm, axes, frame, v3 } from './swarm';

const q = new Spot(), v = v3(), ax = axes(), N = 54;
export class Rush {
  private readonly swarm: Swarm; private readonly mat: THREE.MeshBasicMaterial; private readonly d = new Float32Array(N * 4); private k = 0;
  constructor(parent: THREE.Object3D, private readonly track: Track, layer: number) {
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); this.swarm = new Swarm(parent, new THREE.BoxGeometry(1, 1, 1), this.mat, N, { cast: false, receive: false }); this.swarm.mesh.layers.set(layer); this.swarm.mesh.renderOrder = 8;
    for (let i = 0; i < N; i++) this.d[i * 4] = -1e9;
  }
  update(dt: number, path: number, s: number, speed: number, boost: boolean, calm: boolean): void {
    const want = calm ? 0 : clamp((speed - 25) / 22) * 0.34 + (boost ? 0.3 : 0); this.k += (want - this.k) * Math.min(1, dt * 5); this.mat.opacity = this.k; this.mat.color.setRGB(1, boost ? 0.82 : 0.95, boost ? 0.55 : 1); this.swarm.begin();
    if (this.k > 0.01) for (let i = 0; i < N; i++) {
      const o = i * 4, d = this.d; if (d[o] < s - 8 || d[o] > s + 80) { d[o] = s + 12 + Math.random() * 60; const a = Math.random() * 6.283, r = 4.2 + Math.random() * 6; d[o + 1] = Math.cos(a) * r; d[o + 2] = 3 + Math.abs(Math.sin(a)) * r * 0.9 - 1.6; d[o + 3] = 2 + Math.random() * 5; }
      const dx = this.track.reach(path, d[o], q); plane(q, d[o + 1] + dx, d[o + 2], v); frame(q, 0, 0, ax); this.swarm.put(v.x, v.y, v.z, ax.x, ax.y, ax.z, 0.022, 0.022, d[o + 3] * (0.6 + speed / 40));
    }
    this.swarm.end();
  }
  dispose(): void { this.swarm.mesh.geometry.dispose(); this.mat.dispose(); this.swarm.mesh.dispose(); }
}
