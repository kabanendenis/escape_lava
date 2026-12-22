import * as THREE from 'three';
import type { View } from '../core/types';
export class Post { heat=0; constructor(private r: THREE.WebGLRenderer, _q: unknown) { r.toneMapping = THREE.ACESFilmicToneMapping; } setSize(..._a: unknown[]) {} setQuality(_q: unknown) {} pulse(..._a: unknown[]) {}
 render(s: THREE.Scene, views: View[], _dt: number) { const c=this.r.getSize(new THREE.Vector2()); this.r.setScissorTest(views.length>1); for (const v of views) { this.r.setViewport(v.x*c.x,v.y*c.y,v.w*c.x,v.h*c.y); this.r.setScissor(v.x*c.x,v.y*c.y,v.w*c.x,v.h*c.y); this.r.render(s,v.camera); } } }
