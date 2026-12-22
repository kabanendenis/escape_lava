// Sandbox for blows: measures where a blade is during every clip and draws film strips. arena-lab.html
//   window.lab.scan()                       contact moment of every melee clip
//   window.lab.strip(clip, weapon, n, hero) n frames of one clip side by side
import * as THREE from 'three';
import { Assets, type HeroId } from '../../core/assets';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x3a332e);
scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x885533, 2)); const sun = new THREE.DirectionalLight(0xffe8c0, 3); sun.position.set(4, 8, 6); scene.add(sun);
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.1, 200);
const assets = new Assets();
await assets.load(['heroes', 'skeletons', 'weapons']);

function pose(hero: THREE.Object3D, clip: THREE.AnimationClip, t: number): void {
  const m = new THREE.AnimationMixer(hero); m.clipAction(clip).play(); m.setTime(Math.min(t, clip.duration - 1e-3)); hero.updateMatrixWorld(true);
}
function make(hero: HeroId, weapon: string | null): { root: THREE.Object3D; tip: THREE.Object3D } {
  const root = assets.hero(hero), slot = root.getObjectByName('handslotr')!, tip = new THREE.Object3D();
  if (weapon) { slot.add(assets.model(weapon)); tip.position.y = assets.part(weapon).max.y; } else tip.position.y = 0.15;
  slot.add(tip); return { root, tip };
}
const lab = {
  scan(rig: 'medium' | 'large' = 'medium', weapon = 'sword_B', names?: string[]) {
    const h = make(rig === 'medium' ? 'knight' : 'golem', weapon), out: Record<string, unknown> = {}, p = new THREE.Vector3(), q = new THREE.Vector3();
    for (const [name, clip] of assets.clips(rig)) {
      if (names ? !names.includes(name) : !/^Melee.*(Attack|Slash|Stab|Slam|Kick|Punch|Smash)/.test(name)) continue;
      const n = 48, row: string[] = []; let best = 0, at = 0;
      const mixer = new THREE.AnimationMixer(h.root); mixer.clipAction(clip).play();
      for (let i = 0; i <= n; i++) {
        mixer.setTime(Math.min((i / n) * clip.duration, clip.duration - 1e-3)); h.root.updateMatrixWorld(true); h.tip.getWorldPosition(p);
        const v = i ? p.distanceTo(q) / (clip.duration / n) : 0; if (v > best) { best = v; at = i / n; } q.copy(p);
        if (i % 3 === 0) row.push(`${(i / n).toFixed(2)}:${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}|${v.toFixed(0)}`);
      }
      out[name] = { d: +clip.duration.toFixed(2), fastestAt: +at.toFixed(2), v: +best.toFixed(0), row: row.join(' ') };
    }
    return out;
  },
  strip(clipName: string, weapon: string | null, from = 0, to = 1, n = 10, hero: HeroId = 'knight') {
    for (const o of [...scene.children]) if (o.userData.tmp) scene.remove(o);
    const rig = hero === 'golem' ? 'large' : 'medium', clip = assets.clips(rig).get(clipName)!, gap = rig === 'large' ? 5 : 3.4, cols = Math.ceil(n / 2);
    for (let i = 0; i < n; i++) {
      const h = make(hero, weapon); h.root.userData.tmp = true; h.root.position.set((i % cols - (cols - 1) / 2) * gap, i < cols ? gap * 1.02 : 0, 0); h.root.rotation.y = 0.7;
      scene.add(h.root); pose(h.root, clip, (from + ((to - from) * i) / (n - 1)) * clip.duration);
    }
    cam.position.set(0, gap * 0.95 + 1, gap * cols * 1.28); cam.lookAt(0, gap * 0.95, 0); renderer.render(scene, cam);
  },
};
export type Lab = typeof lab;
(window as unknown as { lab: Lab }).lab = lab;
window.__ready = true;
