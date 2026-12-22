// Developer sandbox for the wardrobe, never shipped. Open wardrobe-lab.html
//   ?cells=knight,mage      which palette patch sits where, in loud colours
import * as THREE from 'three';
import { Assets, type HeroId } from '../../core/assets';
import { debugPaint } from './paint';

const q = new URLSearchParams(location.search), win = window as unknown as Record<string, unknown>; win.__ready = false;
const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, innerWidth / innerHeight, 0.1, 300), assets = new Assets();
const label = (text: string, x: number, y: number, css = '') => { const el = document.createElement('div'); el.className = 'l'; el.textContent = text; el.style.cssText = `left:${x}px;top:${y}px;${css}`; document.body.append(el); return el; };

async function cells(ids: HeroId[]): Promise<void> {
  await assets.load(['heroes', 'skeletons']); scene.background = new THREE.Color(0x303640); scene.add(new THREE.HemisphereLight(0xffffff, 0x999999, 3.4));
  ids.forEach((id, i) => {
    const y = -i * 3; let list: ReturnType<typeof debugPaint> = [];
    [0, Math.PI, 0.9].forEach((a, k) => { const h = assets.hero(id); list = debugPaint(h); h.position.set(-3.4 + k * 2.3, y, 0); h.rotation.y = a; const m = new THREE.AnimationMixer(h); m.clipAction(assets.clips('medium').get('Idle_A')!).play(); m.setTime(0.4); scene.add(h); });
    list.forEach((l, k) => { const el = label(`${l.cell}  ${l.count}`, innerWidth * (0.70 + 0.10 * (k / 13 | 0)), (innerHeight / ids.length) * i + 14 + (k % 13) * 26, `background:${l.color};color:#000;padding:2px 6px;transform:none;font-size:15px;text-shadow:none`); el.title = l.cell; });
  });
  camera.position.set(0, 1.4 - (ids.length - 1) * 1.5, ids.length * 6.9); camera.lookAt(0, 1.4 - (ids.length - 1) * 1.5, 0);
}
const frame = () => { renderer.render(scene, camera); requestAnimationFrame(frame); };
renderer.setSize(innerWidth, innerHeight);
cells((q.get('cells') ?? 'knight').split(',') as HeroId[]).catch((e: unknown) => console.error(e)).finally(() => { frame(); requestAnimationFrame(() => { win.__ready = true; }); });
