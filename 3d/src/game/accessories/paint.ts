// Repaints a hero. KayKit paints every model with one palette of vertical gradients; a skin moves chosen patches of a body part to
// fresh gradients of its own, each with its own roughness, metalness and glow. Faces, eyes and hands stay unless a skin says so.
import * as THREE from 'three';
import { heroData, setHeroTexture, type HeroId } from '../../core/assets';
import { lift, shade } from './sculpt';

export interface Swatch {
  /** Top and bottom of the gradient. Leave `c` out to keep KayKit's own colours and only change the finish. */
  c?: string; d?: string;
  rough?: number; metal?: number;
  /** Light at the top and at the bottom of the gradient, 1 = as bright as the colour. */
  glow?: number; glowTo?: number;
  /** Take these triangles away (antlers under a crown of horns). */
  drop?: true;
}
/** 'part/col,row' (one patch on one part), 'part/' (the whole part) or 'col,row' (that patch everywhere) → swatch. Most exact wins. */
export type BodyPaint = Record<string, Swatch>;

const COLS = 8, ROWS = 4, PX = 4, PY = 32, W = COLS * PX, H = ROWS * PY;
interface Repaint { uv: THREE.BufferAttribute; position: THREE.BufferAttribute | null; map: THREE.Texture; light: THREE.Texture; finish: THREE.Texture; glows: boolean }
const cache = new Map<string, Repaint>(), palettes = new WeakMap<THREE.Texture, ImageData>();

/** What KayKit's surfaces are made of, by the look of the colour: grey-blue is steel, the rest is cloth, leather and skin. */
function finishOf(r: number, g: number, b: number): [number, number] {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), sat = hi ? (hi - lo) / hi : 0;
  return b >= r && sat < 0.22 && hi > 70 ? [0.42, 0.72] : [0.82, 0];
}
function pixels(t: THREE.Texture): ImageData {
  let d = palettes.get(t);
  if (!d) { const im = t.image as ImageBitmap, c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0); palettes.set(t, (d = g.getImageData(0, 0, im.width, im.height))); }
  return d;
}
/** KayKit's own colour at a point of the palette, and what it is made of. For rigid extras (a skeleton's helmet) that join the gear. */
export function paletteAt(t: THREE.Texture, u: number, v: number, paint: BodyPaint, part: string, out: THREE.Color): Partial<{ rough: number; metal: number; glow: number }> {
  u -= Math.floor(u); v -= Math.floor(v); const cell = `${Math.floor(u * 8)},${Math.floor(v * 4)}`, s = paint[`${part}/${cell}`] ?? paint[`${part}/`] ?? KEEP, f = v * 4 - Math.floor(v * 4), glow = (s.glow ?? 0) + ((s.glowTo ?? s.glow ?? 0) - (s.glow ?? 0)) * f;
  if (s.c) { out.set(s.c).lerp(_end.set(s.d ?? shade(s.c, -0.45)), f); return { rough: s.rough ?? 0.75, metal: s.metal ?? 0, glow }; }
  const d = pixels(t), p = (Math.floor(v * d.height) * d.width + Math.floor(u * d.width)) * 4, [rough, metal] = finishOf(d.data[p], d.data[p + 1], d.data[p + 2]); out.setRGB(d.data[p] / 255, d.data[p + 1] / 255, d.data[p + 2] / 255, THREE.SRGBColorSpace); return { rough: s.rough ?? rough, metal: s.metal ?? metal, glow };
}
const _end = new THREE.Color();
const texture = (data: Uint8ClampedArray, srgb: boolean): THREE.Texture => {
  const t = new THREE.DataTexture(new Uint8Array(data.buffer), W, H); t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = false;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.userData.shared = true; t.needsUpdate = true; return t;
};

function build(hero: THREE.Object3D, paint: BodyPaint, shape?: Shape): Repaint {
  const { mesh, texture: palette, parts } = heroData(hero), g = mesh.geometry, uv = g.getAttribute('uv'), ids = g.getAttribute('partId'), P = g.getAttribute('position'), src = pixels(palette);
  const map = new Uint8ClampedArray(W * H * 4), light = new Uint8ClampedArray(W * H * 4), finish = new Uint8ClampedArray(W * H * 4), out = new Float32Array(uv.count * 2), slots = new Map<string, number>();
  const c0 = new THREE.Color(), c1 = new THREE.Color(), c = new THREE.Color(); let glows = false, moved: Float32Array | null = null;
  const slotOf = (key: string, s: Swatch, cx: number, cy: number): number => {
    let n = slots.get(key); if (n !== undefined) return n;
    n = slots.size; if (n >= COLS * ROWS) throw new Error('paint: more than 32 swatches on one hero'); slots.set(key, n);
    if (s.c) { c0.set(s.c); c1.set(s.d ?? shade(s.c, -0.45)); if (key !== 'head/2,0') { lift(c0); lift(c1); } }
    for (let y = 0; y < PY; y++) {
      const t = (y + 0.5) / PY; let r: number, gg: number, b: number;
      if (s.c) { c.copy(c0).lerp(c1, t * t * (3 - 2 * t) * 0.6 + t * 0.4).convertLinearToSRGB(); r = c.r * 255; gg = c.g * 255; b = c.b * 255; }
      else { const p = (Math.min(src.height - 1, Math.floor(((cy + t) / 4) * src.height)) * src.width + Math.floor(((cx + 0.5) / 8) * src.width)) * 4; r = src.data[p]; gg = src.data[p + 1]; b = src.data[p + 2]; }
      const [ro, me] = finishOf(r, gg, b), glow = (s.glow ?? 0) + ((s.glowTo ?? s.glow ?? 0) - (s.glow ?? 0)) * t; if (glow > 0) glows = true;
      for (let x = 0; x < PX; x++) {
        const o = ((((n / COLS) | 0) * PY + y) * W + (n % COLS) * PX + x) * 4;
        map.set([r, gg, b, 255], o); finish.set([255, (s.rough ?? ro) * 255, (s.metal ?? (s.c ? 0 : me)) * 255, 255], o);
        // stored at a quarter: the material multiplies by GLOW_MAX, so trims can be brighter than white
        const e = glow / GLOW_MAX; c.setRGB(r / 255, gg / 255, b / 255, THREE.SRGBColorSpace).multiplyScalar(e).convertLinearToSRGB(); light.set([c.r * 255, c.g * 255, c.b * 255, 255], o);
      }
    }
    return n;
  };
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i), v = uv.getY(i), cx = Math.min(7, Math.floor((u - Math.floor(u)) * 8)), cy = Math.min(3, Math.floor((v - Math.floor(v)) * 4)), part = parts[ids.getX(i)].replace(/\.[lr]$/, ''), cell = `${cx},${cy}`;
    const exact = paint[`${part}/${cell}`], whole = paint[`${part}/`], any = paint[cell], s = exact ?? whole ?? any ?? KEEP;
    if (s.drop) { moved ??= new Float32Array(P.array as Float32Array); moved.set([0, 1, 0], i * 3); }
    else if (shape) { moved ??= new Float32Array(P.array as Float32Array); _p.fromArray(moved, i * 3); shape(part, cell, _p); _p.toArray(moved, i * 3); }
    const key = exact ? `${part}/${cell}` : whole ? `${part}/` : cell, n = slotOf(s.c && !exact && whole ? `${part}/` : key + (whole && !exact ? cell : ''), s, cx, cy);
    const f = v * 4 - Math.floor(v * 4);
    out[i * 2] = ((n % COLS) + 0.5) / COLS; out[i * 2 + 1] = (((n / COLS) | 0) + Math.min(0.97, Math.max(0.03, f))) / ROWS;
  }
  return { uv: new THREE.BufferAttribute(out, 2), position: moved ? new THREE.BufferAttribute(moved, 3) : null, map: texture(map, true), light: texture(light, true), finish: texture(finish, false), glows };
}
export type Shape = (part: string, cell: string, p: THREE.Vector3) => void;
const _p = new THREE.Vector3();
const KEEP: Swatch = {};
export const GLOW_MAX = 4;

/** Paints this hero. The result is cached under `key` and shared by every hero that wears it. Returns true when something glows. */
export function repaint(hero: THREE.Object3D, key: string, paint: BodyPaint, shape?: Shape): boolean {
  const d = heroData(hero); let r = cache.get(key);
  if (!r) cache.set(key, (r = build(hero, paint, shape)));
  d.mesh.geometry.setAttribute('uv', r.uv); if (r.position) d.mesh.geometry.setAttribute('position', r.position);
  setHeroTexture(hero, r.map); const m = d.material;
  m.emissiveMap = r.light; m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = r.glows ? GLOW_MAX : 0; m.roughnessMap = m.metalnessMap = r.finish; m.roughness = m.metalness = 1;
  return r.glows;
}

/** Sandbox: one loud colour per patch, with a list of which is which. */
export function debugPaint(hero: THREE.Object3D): { cell: string; color: string; count: number }[] {
  const { mesh, parts } = heroData(hero), uv = mesh.geometry.getAttribute('uv'), ids = mesh.geometry.getAttribute('partId'), seen = new Map<string, number>(), paint: BodyPaint = {}, list: { cell: string; color: string; count: number }[] = [];
  for (let i = 0; i < uv.count; i++) { const k = `${parts[ids.getX(i)].replace(/\.[lr]$/, '')}/${Math.floor(uv.getX(i) * 8)},${Math.floor(uv.getY(i) * 4)}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  let i = 0; for (const [k, n] of seen) { const color = '#' + new THREE.Color().setHSL((i * 0.381966) % 1, 0.95, 0.34 + 0.3 * ((i * 0.618) % 1)).getHexString(); i++; paint[k] = { c: color, d: color, rough: 1 }; list.push({ cell: k, color, count: n }); }
  repaint(hero, `debug-${(hero.userData as { id: HeroId }).id}`, paint); return list;
}
