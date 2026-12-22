// The thirteen named skins: which patches of the hero are repainted (see paint.ts for the notation; wardrobe-lab.html?cells=<hero>
// shows what is where), what is hidden, and the extras that make each one unmistakable beside the accessories of the catalogue.
import type * as THREE from 'three';
import type { HeroId } from '../../core/assets';
import type { BodyPaint, Swatch } from './paint';
import { around, bead, cloth, hotRock, type Kit } from './parts';
import { curve, shade, type Paint, type V3 } from './sculpt';

export interface SkinArt {
  paint: BodyPaint;
  /** Parts of the KayKit model that make way for ours. */
  hide?: string[];
  /** Bends the hero's own shape in the rest pose (a beard into a cat's chin). */
  shape?: (part: string, cell: string, p: THREE.Vector3) => void;
  extra?: (k: Kit) => void;
  /** How the glow of the body lives. */
  beat?: 'breathe' | 'bass' | 'cracks';
  /** The shoulders are taken: armour goes elsewhere. */
  shoulders?: true;
}
const g = (c: string, d?: string, rough = 0.75, metal = 0, glow?: number, glowTo?: number): Swatch => ({ c, d, rough, metal, glow, glowTo });
const DROP: Swatch = { drop: true };
/** Shiny black eyes that catch the light. */
const lit = (c: string, k = 2.2): Swatch => ({ c, d: c, rough: 0.3, glow: k });

export const SKIN_ART: Record<string, SkinArt> = {
  // Night-blue suit, cyan light in every seam.
  cyber: {
    paint: {
      'head/1,1': g('#2a3a5e', '#0e1428', 0.45, 0.35), 'body/1,1': g('#22304f', '#0c1122', 0.45, 0.35), 'cape/': g('#1b2745', '#0a7f8c', 0.6, 0.1, 0, 0.7), 'mask/': g('#1d2742', '#0b0f1e', 0.35, 0.5),
      'body/0,1': g('#31456f', '#131b33', 0.4, 0.45), 'arm/0,1': g('#31456f', '#131b33', 0.4, 0.45), 'arm/1,1': g('#00f5d4', '#00bcd4', 0.4, 0, 1.6), 'arm/5,0': g('#dfe9f5', '#8397b5', 0.3, 0.5), 'arm/7,2': g('#cfdcec', '#7387a8', 0.3, 0.5), 'arm/3,0': g('#5fffe8', '#00c8e0', 0.3, 0, 2),
      'body/5,0': g('#5fffe8', '#00c8e0', 0.3, 0, 1.8), 'body/6,0': g('#dfe9f5', '#8397b5', 0.35, 0.4), 'body/3,0': g('#e8f2ff', '#8fa3c0', 0.25, 0.7), 'body/7,1': g('#1a2440', '#0b1020'), 'leg/7,1': g('#22304f', '#10172c'), 'leg/3,2': g('#e4edf8', '#6c82a6', 0.35, 0.4), 'head/1,0': g('#27324f', '#0f1426'), 'arm/0,0': g('#22304f', '#10172c'),
    },
    extra({ s }) {
      const c: Paint = { c: '#5fffe8', d: '#00c8e0', glow: 2, beat: 'breathe' }; s.both(() => { s.on('lowerlegl').at(0.17, 0.20, -0.135).box(0.045, 0.16, 0.03, c, 0.01); s.on('lowerarml').at(0.60, 1.225, 0.0).box(0.16, 0.03, 0.05, c, 0.01); });
      s.on('chest').at(0, 0.98, 0.385, -0.05).plate([[-0.16, 0.06], [0, -0.07], [0.16, 0.06], [0.10, 0.06], [0, -0.015], [-0.10, 0.06]], 0.03, c, { bevel: 0.006 });
    },
  },
  // Obsidian plate over a furnace.
  magma: {
    paint: {
      'helmet/3,0': g('#5b4543', '#1d1113', 0.32, 0.55), 'helmet/7,0': g('#ffb703', '#ff4d0a', 0.5, 0, 1.7), 'visor/3,0': g('#6a4d47', '#201213', 0.3, 0.6),
      'arm/3,0': g('#4d3a3a', '#1a0f11', 0.32, 0.55), 'body/3,0': g('#54403e', '#1b1012', 0.32, 0.55), 'leg/3,0': g('#443333', '#150c0e', 0.35, 0.5),
      'arm/7,0': g('#ffb703', '#ff4d0a', 0.5, 0, 1.8), 'body/7,0': g('#ffc02a', '#ff4d0a', 0.5, 0, 1.4, 1.2), 'leg/7,0': g('#ffb703', '#ff4d0a', 0.5, 0, 1.8), 'arm/4,0': g('#2a1a1b', '#120a0c'), 'body/7,1': g('#8a1d0c', '#4a0d08'), 'leg/7,1': g('#ff7a1a', '#c02a08', 0.6, 0, 1.0),
      'body/6,0': g('#a8401c', '#55180c'), 'arm/6,0': g('#a8401c', '#55180c'), 'leg/6,0': g('#a8401c', '#55180c'), 'body/2,1': g('#ffd98a', '#e08a1c', 0.3, 0.75), 'body/0,1': g('#ffd23a', '#ff6a10', 0.5, 0, 1.8), 'body/1,1': g('#ffd23a', '#ff6a10', 0.5, 0, 1.5),
      'cape/0,1': g('#8f1409', '#ff7a14', 0.8, 0, 0.10, 1.25), 'head/1,0': g('#7a2a14', '#3a0f0a'),
    }, beat: 'breathe',
    extra({ s }) {
      const hot: Paint = { c: '#ffc62a', d: '#ff4a0a', glow: 2.2, beat: 'cracks' }; // cracks over chest and helmet
      s.on('chest').at().loft([[0.10, 1.10, 0.335], [0.16, 1.02, 0.365], [0.12, 0.95, 0.375], [0.21, 0.86, 0.36]], () => [0.020, 0.018], hot, { sides: 5 }); s.loft([[-0.12, 1.08, 0.345], [-0.20, 0.99, 0.345], [-0.15, 0.92, 0.37], [-0.24, 0.84, 0.335]], () => [0.020, 0.018], { ...hot, phase: 0.4 }, { sides: 5 });
      s.both((q) => { s.on('head').at().loft([[0.50, 1.98, -0.22], [0.545, 1.86, -0.12], [0.535, 1.76, -0.22], [0.525, 1.62, -0.14]], () => [0.018, 0.022], { ...hot, phase: q * 0.2 + 0.5 }, { sides: 5 }); });
    },
  },
  // Almost black, one scarlet stroke, two blades.
  ninja: {
    hide: ['cape'],
    paint: {
      'head/1,0': g('#2b2342', '#0f0b1c', 0.6), 'head/2,0': lit('#ff4f86', 2.4), 'head/3,0': g('#ff2a6d', '#a01040'), 'body/0,1': g('#352a55', '#130e24', 0.75), 'arm/0,1': g('#352a55', '#130e24', 0.75), 'body/1,1': g('#5b3f96', '#241742', 0.75), 'arm/1,1': g('#c77dff', '#7a35c8', 0.6, 0, 0.9),
      'arm/5,0': g('#1f1833', '#0c0916', 0.55), 'arm/7,2': g('#241c3b', '#0f0b1c', 0.55), 'arm/3,0': g('#a7b0c8', '#4d5674', 0.3, 0.8), 'body/5,0': g('#ff2a6d', '#a0123f', 0.8), 'body/6,0': g('#241c3b', '#0f0b1c'), 'body/3,0': g('#a7b0c8', '#4d5674', 0.3, 0.8), 'body/7,1': g('#1b142d', '#0b0814'), 'leg/7,1': g('#2c2247', '#130e24'), 'leg/3,2': g('#1f1833', '#0a0712', 0.6), 'arm/0,0': g('#241c3b', '#0f0b1c'),
    }, beat: 'breathe',
    shape(part, cell, p) { // long hair would hide the swords: cut it short
      if (part !== 'head' || cell !== '1,0') return; if (p.y < 1.58) { p.y = 1.58 - (1.58 - p.y) * 0.22; if (p.z < 0) p.z *= 0.86; p.x *= 0.95; }
    },
    extra({ s }) {
      const cl: Paint = { c: '#2d2348', d: '#120d22', rough: 0.85, crease: 45 };
      s.on('head').at().shell((u, v) => { const q = u * 2 - 1; return around(q * 100, 1.14 + v * (0.425 - 0.05 * q * q) + 0.035 * Math.exp(-q * q * 30) * v, 0.475 + 0.03 * Math.sin(v * 3), 0.50 + 0.045 * Math.sin(v * 3.1) + 0.05 * Math.exp(-q * q * 26) * v, 0.0); }, 18, 4, 0.05, cl);
      s.at().shell((u, v) => { const q = u * 2 - 1; return around(q * 96, 1.33 + v * 0.045 - 0.03 * q * q, 0.520, 0.557, 0.0); }, 16, 1, 0.02, { c: '#46366f', d: '#1c1433', crease: 50 });
      // two swords crossed on the back
      s.on('chest'); s.both((q) => {
        const dir = 0.62, at = (d: number): V3 => [-0.42 + d * Math.sin(dir), 0.52 + d * Math.cos(dir), -0.47 - 0.05 * (q > 0 ? 1 : 0)];
        s.at().loft([at(0), at(0.95)], () => [0.05, 0.032], { c: '#1c1530', d: '#0a0712', rough: 0.3, metal: 0.2 }, { sides: 6, up: [Math.cos(dir), -Math.sin(dir), 0] }); s.loft([at(0.06), at(0.11)], () => [0.058, 0.04], { c: '#ff2a6d', glow: 1.2 }, { sides: 6, up: [Math.cos(dir), -Math.sin(dir), 0] }); s.loft([at(0.93), at(0.985)], () => [0.105, 0.075], { c: '#c9b27a', d: '#7a5a2a', rough: 0.3, metal: 0.8 }, { sides: 8 });
        for (let i = 0; i < 5; i++) s.loft([at(0.99 + i * 0.066), at(1.05 + i * 0.066)], () => [0.044, 0.036], { c: i % 2 ? '#ff3a76' : '#241c3b', d: i % 2 ? '#a0123f' : '#0f0b1c', rough: 0.8 }, { sides: 6 }); s.loft([at(1.32), at(1.37)], () => [0.052, 0.044], { c: '#c9b27a', d: '#7a5a2a', rough: 0.3, metal: 0.8 }, { sides: 6 });
      });
    },
  },
  // A ginger cat in a white suit.
  astro_cat: {
    hide: ['goggles'],
    paint: {
      'head/0,0': g('#ffe9c8', '#ffc98a', 0.85), 'head/1,0': g('#ffa53a', '#e8701a', 0.9), 'head/2,0': g('#1c2b20', '#050806', 0.15),
      'body/0,1': g('#ffffff', '#b9c6da', 0.45), 'body/7,1': g('#f4f8ff', '#a9b8cf', 0.45), 'body/1,2': g('#ffd166', '#e39a1e', 0.5), 'body/5,0': g('#ffd166', '#e39a1e', 0.5), 'body/4,0': g('#3d5a80', '#1d2f4d', 0.5), 'body/3,1': g('#38bdf8', '#1277c8', 0.3, 0, 1.2), 'body/7,0': g('#8ea3c2', '#50658a', 0.4, 0.4), 'body/3,0': g('#dfe9f5', '#8fa3c0', 0.25, 0.7),
      'arm/7,0': g('#ffffff', '#bccada', 0.45), 'arm/7,2': g('#ffd166', '#e39a1e', 0.5), 'arm/0,2': g('#38bdf8', '#1277c8', 0.4, 0, 0.9), 'arm/5,1': g('#e8eef8', '#9fb0ca', 0.45), 'leg/7,1': g('#ffffff', '#b4c2d8', 0.45), 'leg/3,2': g('#e8eef8', '#93a6c4', 0.45), 'leg/4,0': g('#ffd166', '#d98a1a', 0.5), 'leg/4,2': g('#ffd166', '#e39a1e', 0.5),
      'backpack/6,0': g('#ffffff', '#b4c2d8', 0.4), 'backpack/7,0': g('#38bdf8', '#1277c8', 0.5), 'backpack/5,0': g('#38bdf8', '#1277c8', 0.4, 0, 1.6), 'backpack/1,1': g('#f4f8ff', '#a9b8cf', 0.4), 'backpack/3,0': g('#ffd166', '#e39a1e', 0.4, 0.2), 'backpack/2,0': g('#3d5a80', '#1d2f4d'), 'backpack/1,3': g('#ffd166', '#e39a1e', 0.5),
    },
    shape(part, _cell, p) { // the long red beard becomes a round chin that fits under the glass
      if (part !== 'head') return; if (p.y < 1.42) p.y = 1.42 - (1.42 - p.y) * 0.17; const k = Math.min(1, Math.max(0, (1.75 - p.y) / 0.35)); if (p.z > 0.30) p.z -= (p.z - 0.30) * 0.22 * k;
    },
    extra(k) {
      const { s } = k; s.on('head');
      s.at(0, 1.565, 0.60, 0.3).plate([[-0.062, 0.028], [0, -0.045], [0.062, 0.028], [0.03, 0.042], [-0.03, 0.042]], 0.06, { c: '#ff7f9f', d: '#e0486e', rough: 0.35 }, { bevel: 0.018 });
      s.both(() => { for (let i = 0; i < 3; i++) s.at().loft([[0.13, 1.49 - i * 0.045, 0.50], [0.30, 1.52 - i * 0.075, 0.50], [0.50, 1.56 - i * 0.12, 0.40]], (t) => 0.011 * (1 - t * 0.6), { c: '#5a3a24', rough: 0.6 }, { sides: 4 }); });
      // the cat's own ears are inside the glass, a stripe between them
      for (const [y, w] of [[2.02, 0.20], [1.84, 0.27], [1.66, 0.22]]) s.at().shell((u, v) => { const q = u * 2 - 1; return around(180 + q * w * 130, y + (v - 0.5) * 0.085 * (1 - q * q * 0.85) - q * q * 0.05, 0.485 - Math.max(0, y - 1.8) * 0.33, 0.492 - Math.max(0, y - 1.8) * 0.33); }, 6, 1, 0.012, { c: '#c8561a', d: '#a83f10', rough: 0.9 });
      s.both(() => s.at(0.30, 2.17, 0.02, -0.1, 0.2, -0.32).plate([[-0.13, -0.08], [0.13, -0.08], [0.02, 0.20], [-0.02, 0.20]], 0.10, { c: '#ffad4a', d: '#e8741a', rough: 0.9 }, { bevel: 0.035 }));
      const names: string[] = [], pts: V3[] = [[0, 0.52, -0.40], [0, 0.42, -0.66], [0, 0.55, -0.92], [0, 0.86, -1.02], [0, 1.12, -0.92]]; pts.slice(0, 4).forEach((p, i) => names.push(s.joint(`cattail${i}`, i ? `cattail${i - 1}` : 'hips', p)));
      const path = curve(pts, 17); for (let i = 0; i < 16; i++) { const q = Math.min(3, i / 4), a = Math.floor(q); s.on(names[Math.max(0, a - (i % 4 ? 0 : 1))], names[a], 0.5); if (i % 4) s.on(names[a]); s.at().loft([path[i], path[i + 1]], () => 0.078 - Math.max(0, i - 13) * 0.012, { c: i > 12 ? '#fff6e6' : i % 4 === 1 ? '#e8741a' : '#ffad4a', d: i > 12 ? '#f0cfa0' : '#e8741a', rough: 0.9, crease: 60 }, { sides: 7 }); bead(s, path[i + 1], 0.079 - Math.max(0, i - 13) * 0.012, { c: i > 12 ? '#fff6e6' : '#ffad4a', d: i > 12 ? '#f0cfa0' : '#e8741a', rough: 0.9 }, 7); }
      k.motion.push({ k: 'tail', joints: names });
    },
  },
  // White bones, toxic green light, the horned helmet of the first game.
  skeleton: {
    paint: {
      'head/1,1': g('#ffffff', '#b9c9c4', 0.7), 'jaw/1,1': g('#f4f8f6', '#9db3aa', 0.7), 'arm/1,1': g('#f4f8f6', '#a3b8b0', 0.7), 'leg/1,1': g('#f4f8f6', '#a3b8b0', 0.7), 'body/1,1': g('#8dff6a', '#1fae2a', 0.6, 0, 0.9), 'eyes/': lit('#7dff5a', 1.7), 'cape/': g('#1f8f3a', '#0a3a22', 0.85), 'body/2,0': g('#0b2a12', '#041008'),
      'arm/3,0': g('#6f867a', '#2c3b34', 0.35, 0.6), 'body/3,0': g('#7b9386', '#30413a', 0.35, 0.6), 'leg/3,0': g('#6f867a', '#2c3b34', 0.35, 0.6), 'arm/6,0': g('#39ff14', '#12a82a', 0.5, 0, 1.3), 'leg/6,0': g('#39ff14', '#12a82a', 0.5, 0, 1.3), 'body/6,0': g('#39ff14', '#12a82a', 0.5, 0, 1.0), 'body/7,0': g('#22382c', '#0d1812'), 'leg/7,0': g('#22382c', '#0d1812'),
      'helmet/7,0': g('#3f5e4d', '#1c3026', 0.6), 'helmet/6,2': g('#3f5e4d', '#1c3026', 0.6), 'helmet/3,0': g('#86a093', '#3a4e45', 0.32, 0.65), 'helmet/1,1': g('#ffffff', '#8dff6a', 0.6, 0, 0, 0.7), 'helmet/4,0': g('#1d2a23', '#0a120e'), 'helmet/2,2': g('#39ff14', '#12a82a', 0.5, 0, 1.6),
    }, beat: 'breathe',
    extra(k) { // a second horn in place of the broken one would be a lie: the stump burns instead
      if (!k.hat) k.s.on('head').at().flame([-0.58, 2.20, -0.02], [-0.55, 0.85, -0.1], 0.30, 0.55, { c: '#c8ffb0', d: '#1fdc2a', cards: 3 });
      k.s.on('chest'); for (let i = 0; i < 3; i++) k.s.mote('mote', [0.2 - i * 0.2, 0.9, 0.35], [0.1 - i * 0.1, 0.9, 0.15], 0.045, '#5aff3a', 0.35 + i * 0.07, i / 3);
    },
  },
  // Gold and cream, a crest of feathers.
  phoenix: {
    hide: ['hat', 'cape'],
    paint: {
      'head/1,0': g('#ff9a1f', '#e0301f', 0.7, 0, 0.35, 0.10), 'body/0,1': g('#fff6d8', '#f2c46a', 0.6), 'arm/0,1': g('#fff6d8', '#f2c46a', 0.6), 'arm/4,0': g('#ffc93a', '#e0820f', 0.28, 0.75), 'body/4,0': g('#ffc93a', '#e0820f', 0.28, 0.75), 'body/3,0': g('#ffd95a', '#e08a10', 0.22, 0.8), 'body/5,0': g('#ff2f6e', '#b00a4a', 0.6), 'body/7,1': g('#b0143f', '#6a0a2a'),
      'body/2,2': g('#ff2f6e', '#b00a4a'), 'leg/7,1': g('#ff9a1f', '#d0401a'), 'leg/3,2': g('#ffc93a', '#d9780c', 0.3, 0.7), 'arm/7,2': {},
    },
    extra(k) {
      const { s } = k; if (!k.hat) { s.on('head'); [[0, 0.62], [0.15, 0.50], [-0.15, 0.50], [0.28, 0.36], [-0.28, 0.36]].forEach(([x, l], i) => { const p = curve([[x * 0.8, 2.08, 0.16], [x * 1.3, 2.18 + l * 0.75, 0.04], [x * 1.9, 2.16 + l * 1.05, -0.34 - l * 0.25]], 8); s.at().loft(p, (t) => [0.085 * Math.sin(Math.min(1, 0.25 + t * 0.95) * Math.PI) + 0.02, 0.028], { c: '#ffdf5a', d: '#ff2f5e', by: 't', glow: 0.8, glowTo: 1.3, beat: 'breathe', phase: i * 0.2, crease: 30 }, { sides: 6, up: [1, 0, 0] }); }); }
      s.on('chest'); s.both(() => { s.at(0.20, 1.18, 0.30, 0.5, 0.5, 0.35).box(0.26, 0.08, 0.12, { c: '#ffd95a', d: '#e08a10', rough: 0.25, metal: 0.75 }, 0.03); s.on('upperarml', 'chest', 0.45).at(0.36, 1.27, 0, 0, 0, -0.30).plate([[-0.15, -0.10], [0.17, -0.02], [0.24, 0.0], [0.17, 0.05], [-0.15, 0.09]], 0.32, { c: '#ffd95a', d: '#e08a10', rough: 0.25, metal: 0.75 }, { bevel: 0.03 }); s.on('chest'); });
      s.at(0, 1.10, 0.37, -0.1).plate([[0, -0.13], [0.09, 0], [0, 0.10], [-0.09, 0]], 0.06, { c: '#ff8ab0', d: '#ff2f6e', glow: 1.9, beat: 'breathe' }, { bevel: 0.025 });
    },
  },
  // A bear with headphones and a speaker on its back.
  basslava: {
    paint: {
      'hat/7,0': g('#8d55ff', '#3a1a9c', 0.75), 'hat/2,0': g('#160c30', '#05030c', 0.2), 'hat/0,1': g('#22d3ee', '#22d3ee', 0.4, 0, 2.0), 'hat/2,1': g('#ffffff', '#b8c8f0', 0.4), 'hat/1,3': g('#ffffff', '#cfd8ff', 0.4), 'head/1,0': g('#ff6ad5', '#a8208f', 0.8), 
      'body/7,0': g('#a974ff', '#4a22b8', 0.8), 'body/6,1': g('#1e1b4b', '#0c0a24', 0.5), 'body/6,0': g('#241d5c', '#0e0b2a', 0.4, 0.2), 'body/2,1': g('#5ff0ff', '#12b0d8', 0.3, 0, 1.8), 'body/1,3': g('#22d3ee', '#0a8fb8', 0.4, 0, 1.1), 'body/3,0': g('#dfe9f5', '#8fa3c0', 0.25, 0.7), 'body/7,1': g('#2a2268', '#120e33'),
      'arm/6,0': g('#2a2268', '#0f0c2c', 0.4, 0.25), 'arm/5,1': g('#2a2268', '#0f0c2c', 0.4, 0.25), 'arm/7,2': g('#a974ff', '#4a22b8', 0.8), 'arm/2,1': g('#5ff0ff', '#12b0d8', 0.3, 0, 1.8), 'arm/3,0': g('#ff4fd8', '#b01a9a', 0.4, 0, 1.4), 'leg/3,2': g('#3a2f8c', '#14103c', 0.5), 'leg/7,1': g('#241d5c', '#0e0b2a'), 'leg/6,1': g('#1e1b4b', '#0c0a24'), 'leg/2,1': g('#5ff0ff', '#12b0d8', 0.3, 0, 1.8), 'leg/3,1': g('#ff4fd8', '#b01a9a', 0.4, 0, 1.2),
    }, beat: 'bass',
    extra({ s }) {
      const box: Paint = { c: '#33286f', d: '#120e33', rough: 0.4, metal: 0.25 }; s.on('chest'); s.at(0, 0.98, -0.60).box(0.82, 0.80, 0.34, box, 0.07); s.at(0, 1.42, -0.58).loft([[-0.22, 0, 0], [-0.19, 0.09, 0], [0.19, 0.09, 0], [0.22, 0, 0]], () => 0.03, { c: '#dfe9f5', metal: 0.8, rough: 0.25 }, { sides: 6 });
      s.at(0, 1.10, -0.775, Math.PI / 2, 0, Math.PI); // cones look backwards
      const cone = (x: number, y: number, r: number, c: string, ph: number) => { s.at(x, y, -0.765, -Math.PI / 2); s.lathe([[r, 0], [r, 0.035], [r * 0.86, 0.05], [r * 0.84, 0.01]], { c: '#dfe9f5', d: '#7a86b0', rough: 0.25, metal: 0.8 }, { seg: 18 }); s.lathe([[r * 0.84, 0.03], [r * 0.40, 0.012]], { c: '#1a1440', rough: 0.8 }, { seg: 18 }); s.lathe([[r * 0.84, 0.032], [r * 0.70, 0.046], [r * 0.66, 0.02]], { c, glow: 2.6, beat: 'bass', phase: ph }, { seg: 18 }); s.lathe([[r * 0.42, 0.0], [r * 0.30, 0.06], [0.001, 0.08]], { c, glow: 1.5, beat: 'bass', phase: ph + 0.2 }, { seg: 14 }); };
      cone(0, 0.86, 0.255, '#22d3ee', 0); cone(-0.24, 1.24, 0.105, '#ff4fd8', 0.3); cone(0.24, 1.24, 0.105, '#ff4fd8', 0.3);
      for (let i = 0; i < 5; i++) s.at(0, 1.17 + i * 0.035, -0.785).box(0.15 - Math.abs(i - 2) * 0.02, 0.020, 0.02, { c: i > 2 ? '#ff4fd8' : '#5ff0ff', glow: 2, beat: 'bass', phase: i / 5 }, 0.005);
    },
  },
  // Slabs of basalt with the fire still inside.
  basalt_guardian: {
    hide: ['cape'], shoulders: true,
    paint: {
      'helmet/3,0': g('#8d8783', '#3b3633', 0.9), 'helmet/7,0': g('#ff9a3a', '#f0480c', 0.6, 0, 1.6), 'visor/3,0': g('#a09994', '#443e3a', 0.9), 'arm/3,0': g('#827c78', '#383330', 0.9), 'body/3,0': g('#8a8480', '#3a3532', 0.9), 'leg/3,0': g('#7c7672', '#332e2b', 0.9), 'arm/7,0': g('#5f5854', '#2a2522', 0.9), 'body/7,0': g('#ff9a3a', '#f0480c', 0.6, 0, 1.3), 'leg/7,0': g('#5f5854', '#2a2522', 0.9),
      'arm/4,0': g('#241f1d', '#100d0c'), 'body/7,1': g('#2a2422', '#110e0d'), 'leg/7,1': g('#ff8a2a', '#e0400a', 0.6, 0, 1.0), 'body/6,0': g('#3a302b', '#191412'), 'arm/6,0': g('#ff8a2a', '#e0400a', 0.6, 0, 1.2), 'leg/6,0': g('#3a302b', '#191412'), 'body/2,1': g('#c9beb4', '#6a605a', 0.5, 0.4), 'body/0,1': DROP, 'body/1,1': DROP, 'head/1,0': g('#3a302b', '#191412'),
    }, beat: 'cracks',
    extra(k) {
      const { s } = k, stone = '#817c7a'; s.on('chest').at(0, 1.03, -0.36); hotRock(s, 0.36, 0.30, 0.18, 21, stone, '#ff6a1a', 2.0, 9); s.at(0, 1.02, 0.30); hotRock(s, 0.30, 0.17, 0.12, 31, stone, '#ff6a1a', 2.2, 8);
      s.both((q) => { s.on('lowerarml', 'wristl', 0.4).at(0.62, 1.13, 0, 0, 0, 0); hotRock(s, 0.17, 0.165, 0.18, q > 0 ? 41 : 47, stone, '#ff6a1a', 2.0, 8); s.on('lowerlegl').at(0.17, 0.25, 0.05); hotRock(s, 0.15, 0.12, 0.15, q > 0 ? 51 : 55, stone, '#ff6a1a', 1.8, 7); });
      if (!k.hat) { s.on('head'); for (let i = 0; i < 6; i++) { const t = i / 5; s.at(0, 2.43 - t * t * 0.42, -0.02 - t * 0.52, -0.1 - t * 1.0).lathe([[0.10, 0], [0.105 - t * 0.02, 0.17 - t * 0.03], [0.075, 0.21 - t * 0.03], [0.001, 0.21 - t * 0.03]], { c: shade(stone, 0.12 - t * 0.1), d: shade(stone, -0.4), rough: 0.88, crease: 14 }, { seg: 6 }); } }
      const j = s.joint('stones', 'root', [0, 1.1, 0]); s.on(j); k.motion.push({ k: 'orbit', joint: 'stones', speed: 0.75, bob: 0.07 }); // stones that will not leave him
      for (let i = 0; i < 4; i++) { const p = around(i * 90, 0.85 + (i % 2) * 0.55, 1.08); s.at(p[0], p[1], p[2], i, i * 2, 0.4); hotRock(s, 0.13 + (i % 2) * 0.035, 0.12, 0.12, 61 + i * 3, stone, '#ff7a1a', 2.4, 7); }
    },
  },
  // Teal wetsuit, bleached hair, a board on the back.
  lava_surfer: {
    hide: ['cape', 'quiver'],
    paint: {
      'head/1,0': g('#ffe07a', '#e8963a', 0.8), 'head/0,0': g('#f2a873', '#cf7748', 0.8), 'arm/0,0': g('#f2a873', '#cf7748', 0.8), 'body/5,0': g('#2dd4bf', '#0f766e', 0.4), 'arm/6,0': g('#2dd4bf', '#0f766e', 0.4), 'body/6,0': g('#ff6a2a', '#c0340c', 0.5), 'body/0,1': g('#ff6a2a', '#c22a10', 0.85), 'body/7,0': g('#0f4f4c', '#072a2b', 0.45), 'body/3,0': g('#d9fff6', '#6fb8b0', 0.25, 0.7), 'body/7,1': g('#0f4f4c', '#072a2b'),
      'arm/1,1': g('#ff6a2a', '#e03a08', 0.5, 0, 0.9), 'arm/7,2': g('#0f4f4c', '#072a2b', 0.4), 'arm/7,0': g('#ffd23a', '#ff7a1a', 0.5, 0, 0.5), 'arm/3,0': g('#d9fff6', '#6fb8b0', 0.25, 0.7), 'leg/7,1': g('#2dd4bf', '#0f766e', 0.4), 'leg/3,2': g('#1c6f6b', '#0a3435', 0.45),
    },
    extra({ s }) {
      const lean = 0.30, z = -0.52, L = 0.98, outline = (k: number): [number, number][] => { const o: [number, number][] = []; for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, y = Math.sin(a), w = 0.30 * Math.pow(Math.abs(Math.cos(a)), 0.72) * (1 - 0.20 * y); o.push([Math.sign(Math.cos(a)) * w * k, y * L * k + (1 - k) * 0]); } return o; };
      const warp = (p: THREE.Vector3): void => { p.z -= (p.y / L) ** 2 * 0.10; }; s.on('chest').at(0.0, 1.22, z, 0, Math.PI, lean);
      s.plate(outline(1), 0.085, { c: '#25c9b4', d: '#0c6d72', rough: 0.22, metal: 0.05, crease: 50 }, { bevel: 0.035, warp: (p) => { warp(p); p.z = -p.z * 1; } });
      const wave = (dy: number, h: number): [number, number][] => { const t: [number, number][] = [], b: [number, number][] = []; for (let i = 0; i <= 8; i++) { const x = -0.235 + i * 0.05875, y = dy + Math.sin(i * 1.1) * 0.055; b.push([x, y]); t.unshift([x, y + h]); } return [...b, ...t]; };
      const top = (p: THREE.Vector3): void => { p.z += 0.046 + (p.y / L) ** 2 * 0.10; };
      s.plate(wave(0.05, 0.11), 0.014, { c: '#ffd23a', d: '#ff5e1a', glow: 1.1, beat: 'breathe' }, { bevel: 0.003, warp: top }); s.plate(wave(-0.14, 0.13), 0.014, { c: '#ff7a2a', d: '#e02a0a', glow: 1.2, beat: 'breathe', phase: 0.3 }, { bevel: 0.003, warp: top }); s.plate(wave(0.24, 0.05), 0.014, { c: '#ffffff', d: '#d9fff6' }, { bevel: 0.003, warp: top });
      s.plate([[-0.016, -0.78], [0.016, -0.78], [0.016, 0.80], [-0.016, 0.80]], 0.010, { c: '#ffffff', d: '#d9fff6' }, { bevel: 0.002, warp: top });
      s.at(0, 1.22, z, 0, Math.PI, lean); for (const x of [-0.12, 0, 0.12]) s.at(-0.0, 1.22, z, 0, Math.PI, lean).loft([[x, -0.72 - Math.abs(x) * -0.6, 0.10], [x, -0.80 - Math.abs(x) * -0.6, 0.26]], (t) => [0.085 * (1 - t * 0.7), 0.014], { c: '#ff5e1a', d: '#a82408', rough: 0.3 }, { sides: 4, up: [0, 1, 0] });
      s.on('chest').at().loft(curve([[-0.33, 1.20, 0.10], [-0.10, 1.03, 0.37], [0.20, 0.80, 0.385], [0.37, 0.66, 0.18]], 9), () => [0.045, 0.016], { c: '#0f4f4c', d: '#072a2b' }, { sides: 4, up: [0, 0, 1] });
    },
  },
  // Black glass and amethyst.
  obsidian_monarch: {
    hide: ['crown'],
    paint: {
      'head/1,0': g('#f3ecff', '#9c86cf', 0.6), 'head/7,3': lit('#c77dff', 3), 'head/4,3': g('#d9cfe8', '#a08fc0', 0.7), 'head/5,3': g('#8f7db8', '#54407f', 0.7),
      'body/2,2': g('#2e2752', '#0a0814', 0.22, 0.35), 'arm/2,2': g('#2e2752', '#0a0814', 0.22, 0.35), 'body/1,1': g('#4a3d80', '#1a1434', 0.12, 0.6), 'arm/1,1': g('#c98bff', '#7a2fd0', 0.2, 0, 1.4), 'arm/3,1': g('#3a3063', '#0d0a19', 0.12, 0.6), 'arm/5,1': g('#d9a8ff', '#8b3fd6', 0.3, 0, 1.4), 'arm/7,0': g('#231d3f', '#0a0814', 0.3, 0.3), 'arm/2,1': g('#e8dcff', '#8f7db8', 0.25, 0.7), 'arm/0,0': g('#d9cfe8', '#a08fc0', 0.7),
      'body/7,0': g('#1a1530', '#07060d', 0.2, 0.5), 'body/5,2': g('#8b3fd6', '#3a1370', 0.5, 0, 0.5), 'body/3,0': g('#d9a8ff', '#a855f7', 0.2, 0, 2.0), 'body/5,1': g('#d9a8ff', '#a855f7', 0.3, 0, 1.2), 'body/7,1': g('#d9a8ff', '#a855f7', 0.3, 0, 1.8), 'body/0,2': g('#ffffff', '#d9a8ff', 0.4, 0, 1), 'leg/3,1': g('#30284f', '#0a0814', 0.12, 0.6), 'leg/5,2': g('#d9a8ff', '#a855f7', 0.3, 0, 1.4), 'leg/6,2': g('#1a1530', '#07060d', 0.3, 0.3),
    }, beat: 'breathe', shoulders: true,
    extra({ s }) {
      s.both((q) => { s.on('upperarml', 'chest', 0.5); [[0.34, 1.27, 0, 0.42, 0.13, -0.45], [0.42, 1.24, 0.12, 0.30, 0.09, -0.85], [0.42, 1.24, -0.13, 0.32, 0.09, -0.80], [0.50, 1.20, 0, 0.26, 0.08, -1.15]].forEach(([x, y, z, h, r, tilt], i) => { s.at(x, y - 0.04, z, z * 1.6, 0, tilt).gem(r, h, i === 1 ? { c: '#e0b0ff', d: '#9a3ff0', glow: 1.5, beat: 'breathe', phase: q * 0.1 + 0.3 } : { c: '#43366e', d: '#0a0814', rough: 0.08, metal: 0.55 }, 5, 0.3); }); });
      const p: Paint = { c: '#d9a8ff', d: '#a855f7', glow: 1.8, beat: 'breathe' }; s.on('hips').at(0, 0.60, 0.40).plate([[0, -0.10], [0.085, 0.02], [0, 0.10], [-0.085, 0.02]], 0.07, p, { bevel: 0.025 });
    },
  },
  // Charred bark, horns of cooling lava, a crater on the head.
  crater_keeper: {
    hide: [], shoulders: true,
    paint: {
      'head/2,1': DROP, 'head/5,0': DROP, 'head/1,1': g('#ffc23a', '#ff5e0a', 0.5, 0, 1.5), 'head/2,0': lit('#fff0b0', 2.6), 'head/0,1': g('#7a5236', '#2a130b', 0.85), 'head/1,0': g('#e8701a', '#8a2408', 0.8, 0, 0.2),
      'body/1,1': g('#b5651d', '#5a2208', 0.8), 'body/1,2': g('#d9861f', '#7a2f08', 0.85), 'body/0,1': g('#6a4630', '#24110a', 0.85), 'body/5,0': g('#e8b070', '#8a5020', 0.8), 'body/7,1': g('#2a140c', '#120805'), 'body/6,0': g('#4a2f20', '#1d0f08'), 'body/3,0': g('#ffd23a', '#ff8a10', 0.3, 0, 1.8),
      'arm/1,1': g('#d9861f', '#8a2f08', 0.8), 'arm/0,1': g('#6a4630', '#24110a', 0.85), 'arm/6,0': g('#ffc23a', '#ff5e0a', 0.5, 0, 1.3), 'leg/5,0': g('#4a2f20', '#1d0f08'), 'leg/7,1': g('#ffb02a', '#e0500a', 0.6, 0, 0.8), 'backpack/0,3': g('#ffd23a', '#ff5a08', 0.25, 0, 1.7), 'backpack/5,0': g('#5a3a28', '#20100a'), 'backpack/5,3': g('#e8b070', '#8a5020'),
    }, beat: 'cracks',
    extra(k) {
      const { s } = k; const j = s.joint('stones', 'root', [0, 1.0, 0]); s.on(j); k.motion.push({ k: 'orbit', joint: 'stones', speed: -0.6, bob: 0.06 });
      for (let i = 0; i < 3; i++) { const p = around(i * 120, 0.80 + i * 0.28, 1.05); s.at(p[0], p[1], p[2], i, i * 2, 0.4); hotRock(s, 0.13, 0.12, 0.13, 71 + i * 3, '#7a655a', '#ffb020', 2.4, 7); s.mote('mote', p, [0, 0.6, 0], 0.05, '#ffa02a', 0.7, i / 3); }
      s.on('chest').at(0, 1.0, 0.40, -0.05).plate(Array.from({ length: 8 }, (_, i): [number, number] => [Math.cos((i / 8) * Math.PI * 2) * 0.12, Math.sin((i / 8) * Math.PI * 2) * 0.12]), 0.07, { c: '#6a5148', d: '#33211c', rough: 0.9 }, { bevel: 0.02 }); s.at(0, 1.0, 0.44, -0.05).plate(Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos((i / 6) * Math.PI * 2) * 0.07, Math.sin((i / 6) * Math.PI * 2) * 0.07]), 0.05, { c: '#ffd23a', d: '#ff6a10', glow: 2.4, beat: 'cracks' }, { bevel: 0.015 });
    },
  },
  // Black and scarlet, burning for real.
  crater_phoenix: {
    hide: ['hat', 'cape'],
    paint: {
      'head/1,0': g('#ff7a1a', '#7a0d08', 0.7, 0, 0.9, 0.1), 'head/2,0': lit('#ffd23a', 2.4), 'body/0,1': g('#5a1512', '#1c0607', 0.5), 'arm/0,1': g('#7a1c14', '#260808', 0.5), 'arm/4,0': g('#ffb02a', '#ff4a0a', 0.4, 0, 1.6), 'body/4,0': g('#ffb02a', '#ff4a0a', 0.4, 0, 1.6), 'body/3,0': g('#ffd23a', '#ff6a10', 0.3, 0, 2.2), 'body/5,0': g('#2a0c0a', '#100404', 0.35, 0.4), 'body/7,1': g('#ff5a10', '#a01806', 0.6, 0, 0.8),
      'body/2,2': g('#2a0c0a', '#100404'), 'body/0,2': g('#ffd23a', '#ff6a10', 0.4, 0, 1.4), 'leg/7,1': g('#7a1c14', '#260808'), 'leg/3,2': g('#4a1210', '#160505', 0.3, 0.5), 'arm/7,2': g('#2a0c0a', '#100404', 0.4, 0.3),
    }, beat: 'breathe',
    extra(k) {
      const { s } = k; s.on('chest'); s.both(() => { s.on('upperarml', 'chest', 0.45); [0, 1, 2].forEach((i) => s.at(0.34 + i * 0.07, 1.25 - i * 0.03, 0, 0, 0, -0.35 - i * 0.28).plate([[-0.13, -0.12], [0.10, -0.12], [0.24, 0], [0.10, 0.12], [-0.13, 0.12]].map(([x, y]) => [x, y] as [number, number]), 0.045, { c: i % 2 ? '#8a1c12' : '#4a1210', d: '#180505', rough: 0.3, metal: 0.55 }, { bevel: 0.018, warp: (p) => { const y = p.y; p.y = p.z + 0.06 - y * y * 2.2; p.z = -y * 1.15; } })); });
      s.on('chest').at(0, 1.07, 0.37, -0.1).plate([[0, -0.15], [0.10, 0.01], [0, 0.12], [-0.10, 0.01]], 0.07, { c: '#ffe05a', d: '#ff4a0a', glow: 2.6, beat: 'breathe' }, { bevel: 0.028 });
      // three tail feathers of fire
      [[0, 1.05, 0], [0.2, 0.90, 1.2], [-0.2, 0.90, 2.4]].forEach(([x, len, ph], i) => { cloth(k, { name: `plume${i}`, on: 'hips', at: [x * 0.5, 0.62, -0.40], len, w0: 0.08, w1: 0.20, joints: 4, nu: 4, nv: 9, curl: -0.05, thick: 0.03, paint: { c: '#c81c0c', d: '#ffc62a', glow: 0.5, glowTo: 1.7, beat: 'breathe' }, lift: 1.0, flutter: 0.9, rest: 1.15 + i * 0.03, min: 0.95, spread: x * 1.6, phase: ph, jag: 0.07 }); s.on(`plume${i}3`).at().flame([x * 0.5, 0.62 - len * 0.9, -0.40], [0, -1, 0], 0.26, 0.50, { phase: ph * 0.3, power: 0.9 }); });
    },
  },
  // Ice over deep blue.
  abyss_champion: {
    hide: ['hat'], shoulders: true,
    paint: {
      'head/1,0': g('#f2fbff', '#7fb8ee', 0.7), 'head/2,0': lit('#8fe0ff', 2.6), 'head/0,0': g('#a9c4ee', '#5f83c8', 0.75), 'arm/0,0': g('#a9c4ee', '#5f83c8', 0.75), 'body/0,0': g('#a9c4ee', '#5f83c8', 0.75),
      'body/7,0': g('#ffffff', '#a9c8ea', 0.95), 'body/6,1': g('#1d3f8f', '#0b1b4a', 0.4, 0.3), 'body/6,0': g('#2563eb', '#112a78', 0.3, 0.5), 'body/2,1': g('#c8f2ff', '#38a8f0', 0.15, 0.1, 0.9), 'body/1,3': g('#dff6ff', '#7fc0f0', 0.2, 0, 0.5), 'body/3,0': g('#9ae6ff', '#38bdf8', 0.2, 0, 1.9), 'body/7,1': g('#1b3a86', '#0a1740'),
      'arm/6,0': g('#2f66d8', '#12286e', 0.28, 0.6), 'arm/5,1': g('#1d3f8f', '#0b1b4a', 0.4, 0.4), 'arm/7,2': g('#24489c', '#0f2258', 0.45, 0.3), 'arm/2,1': g('#ffffff', '#a9c8ea', 0.9), 'arm/3,0': g('#9ae6ff', '#38bdf8', 0.2, 0, 1.8), 'leg/3,2': g('#2f66d8', '#12286e', 0.35, 0.45), 'leg/7,1': g('#1b3a86', '#0a1740'), 'leg/6,1': g('#1d3f8f', '#0b1b4a', 0.4, 0.3), 'leg/2,1': g('#ffffff', '#a9c8ea', 0.9), 'leg/3,1': g('#9ae6ff', '#38bdf8', 0.2, 0, 1.6),
    }, beat: 'breathe',
    extra(k) {
      const { s } = k, ice: Paint = { c: '#c4f1ff', d: '#1473dc', rough: 0.08, metal: 0.1, glow: 0.42, glowTo: 0.25 };
      s.both((q) => { s.on('upperarml', 'chest', 0.5).at(0.38, 1.22, 0, 0, 0, -0.2).rock(0.20, 0.13, 0.22, q > 0 ? 5 : 9, { c: '#2f66d8', d: '#12286e', rough: 0.25, metal: 0.5 }, 16); [[0.30, 1.28, 0.02, 0.44, 0.11, -0.25], [0.42, 1.26, 0.12, 0.34, 0.09, -0.62], [0.42, 1.26, -0.12, 0.36, 0.09, -0.58], [0.52, 1.20, 0.0, 0.32, 0.085, -1.05]].forEach(([x, y, z, h, r, tilt]) => s.at(x, y - 0.02, z, z * 1.8, 0, tilt).gem(r, h, ice, 5, 0.28)); s.on('lowerarml'); for (let i = 0; i < 3; i++) s.at(0.52 + i * 0.085, 1.20, 0, 0, 0, 0.5).gem(0.045, 0.17 - i * 0.02, ice, 5, 0.3); });
      s.on('hips'); for (let i = 0; i < 9; i++) { const p = around(i * 40, 0.4 + (i % 3) * 0.6, 0.75 + (i % 2) * 0.2); s.mote('flake', p, [Math.sin(i * 2) * 0.35, -0.7, Math.cos(i * 2) * 0.35], 0.055 + (i % 3) * 0.015, '#dff6ff', 0.22 + (i % 4) * 0.04, i / 9); }
    },
  },
};
/** Heads differ: how a standard hat sits on each one (moved up, scaled around the head's centre). */
export const HEADS: Partial<Record<HeroId, { y?: number; z?: number; s?: number }>> = {
  knight: { s: 0.99 }, barbarian: { y: -0.06, s: 0.98 }, mage: { s: 1.03 }, rogue: { s: 1.04 }, rogue_hooded: { s: 1.03, y: 0.02 }, ranger: { s: 1.02, y: 0.04 }, engineer: { s: 1.0, y: 0.02 }, druid: { s: 1.04, y: 0.08 },
  skeleton_warrior: { s: 0.86, y: 0.02 }, skeleton_rogue: { s: 0.86, y: 0.02 }, skeleton_minion: { s: 0.86, y: 0.02 }, skeleton_mage: { s: 0.86, y: 0.02 }, necromancer: { s: 1.02, y: 0.02 },
};

