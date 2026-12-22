// Sandbox: ?boards shows the six boards from above and below, ?parts=a,b,c any models of the packs, in rows.
import * as THREE from 'three';
import { Assets, type PackId } from '../../core/assets';
import { BOARDS } from '../../core/catalog';
import { makeBoard } from '../../game/boards';

const o = new URLSearchParams(location.search);
const r = new THREE.WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#game')!, antialias: true }); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping;
const s = new THREE.Scene(); s.background = new THREE.Color(0x3a4654); s.add(new THREE.HemisphereLight(0xcfe0ff, 0x5a4030, 1.6)); const sun = new THREE.DirectionalLight(0xffe2b8, 3); sun.position.set(4, 8, 5); s.add(sun);
const cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 400);
if (o.has('parts')) {
  const assets = new Assets(); await assets.load(['nature', 'dungeon', 'holiday', 'platformer', 'resources', 'blocks'] as PackId[]);
  const names = o.get('parts')!.split(','), cols = Math.ceil(Math.sqrt(names.length * 1.8)), cell = Number(o.get('cell') ?? 8);
  names.forEach((n, i) => { const m = assets.model(n); m.position.set(((i % cols) - (cols - 1) / 2) * cell, -Math.floor(i / cols) * cell, 0); m.rotation.y = 0.5; s.add(m); });
  const rows = Math.ceil(names.length / cols); cam.position.set(0, -((rows - 1) * cell) / 2 + cell * 0.3 + rows * 3, Math.max(rows, cols * 0.56) * cell * 1.8); cam.lookAt(0, -((rows - 1) * cell) / 2 + cell * 0.3, 0);
} else {
  cam.position.set(0, 7, 17); cam.lookAt(0, 0, 0);
  BOARDS.forEach((b, i) => { const x = (i - 2.5) * 2.5, a = makeBoard(b.id), c = makeBoard(b.id); a.position.set(x, 0, -2); a.rotation.set(0.5, 0.35, 0); c.position.set(x, 0, 2.6); c.rotation.set(-1.9, 0.3, 0); s.add(a, c); });
}
r.render(s, cam); (window as { __ready?: boolean }).__ready = true;
