// Small pictures of blocks for the hotbar and the palette, drawn from the very textures of the world.
import { DEFS, type VoxelWorld } from '../../voxel';
import type * as THREE from 'three';
import { icon, type IconName } from '../../ui/icons';
import { BOOM, ICE, LAVA, SNOWBALL } from './items';

const PIX = 72;
export class BlockIcons {
  private readonly tiles = new Map<number, HTMLCanvasElement>(); private readonly urls = new Map<number, string>(); private readonly data: Uint8Array; private readonly size: number;
  constructor(w: VoxelWorld) { const t = w.uniforms.tAlbedo.value as THREE.DataArrayTexture; this.data = t.image.data as unknown as Uint8Array; this.size = t.image.width; }
  private tile(layer: number, flip = true): HTMLCanvasElement {
    let c = this.tiles.get(layer); if (c) return c; const n = this.size, raw = document.createElement('canvas'); raw.width = raw.height = n; const g = raw.getContext('2d')!, im = g.createImageData(n, n), o = layer * n * n * 4;
    for (let y = 0; y < n; y++) im.data.set(this.data.subarray(o + (flip ? n - 1 - y : y) * n * 4, o + (flip ? n - y : y + 1) * n * 4), y * n * 4); for (let i = 3; i < im.data.length; i += 4) im.data[i] = im.data[i] > 90 ? 255 : 0; g.putImageData(im, 0, 0); this.tiles.set(layer, (c = raw)); return c;
  }
  url(id: number): string {
    let u = this.urls.get(id); if (u) return u; const c = document.createElement('canvas'); c.width = c.height = PIX; const g = c.getContext('2d')!, d = DEFS[id], n = this.size, k = PIX / 2, e = 2;
    if (d.shape !== 1 && d.shape !== 5) { g.drawImage(this.tile(d.side), 0, 0, n, n, e, e, PIX - e * 2, PIX - e * 2); }
    else {
      const face = (layer: number, a: number, b: number, cc: number, dd: number, x: number, y: number, dark: number): void => { g.setTransform(a / n, b / n, cc / n, dd / n, x, y); g.drawImage(this.tile(layer), 0, 0); if (dark) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = `rgba(20,10,20,${dark})`; g.fillRect(0, 0, n, n); g.globalCompositeOperation = 'source-over'; } };
      const w = k - e, h = w * 0.5, s = PIX - e * 2 - h * 2 + 1; face(d.top, w, -h, w, h, e, e + h, 0); face(d.side, w, h, 0, s, e, e + h, 0.16); face(d.side, w, -h, 0, s, k, e + h * 2, 0.36);
    }
    u = c.toDataURL(); this.urls.set(id, u); return u;
  }
  element(id: number): HTMLElement | SVGElement { if (id > 255) { const e = icon(GADGET[id] ?? 'info'); e.classList.add('gadget', `g${id}`); return e as unknown as SVGElement; } const i = new Image(); i.src = this.url(id); i.draggable = false; return i; }
}
const GADGET: Record<number, IconName> = { [ICE]: 'ice', [LAVA]: 'lava', [BOOM]: 'bomb', [SNOWBALL]: 'snowball' };
