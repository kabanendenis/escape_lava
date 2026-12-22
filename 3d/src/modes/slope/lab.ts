// Sandbox: ?boards shows the six boards from above and below.
import * as THREE from 'three';
import { BOARDS } from '../../core/catalog';
import { makeBoard } from '../../game/boards';

const r = new THREE.WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#game')!, antialias: true }); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping;
const s = new THREE.Scene(); s.background = new THREE.Color(0x3a4654); s.add(new THREE.HemisphereLight(0xcfe0ff, 0x5a4030, 1.6)); const sun = new THREE.DirectionalLight(0xffe2b8, 3); sun.position.set(4, 8, 5); s.add(sun);
const cam = new THREE.PerspectiveCamera(32, innerWidth / innerHeight, 0.1, 100); cam.position.set(0, 7, 14); cam.lookAt(0, 0, 0);
BOARDS.forEach((b, i) => { const x = (i - 2.5) * 2.5, a = makeBoard(b.id), c = makeBoard(b.id); a.position.set(x, 0, -2); a.rotation.set(0.5, 0.35, 0); c.position.set(x, 0, 2.6); c.rotation.set(-1.9, 0.3, 0); s.add(a, c); });
r.render(s, cam); (window as { __ready?: boolean }).__ready = true;
