import * as THREE from 'three';
import type { Lava } from './lava';
export class Fx { sun = new THREE.DirectionalLight(0xffe2b8, 3); 
 constructor(private scene: THREE.Scene, _q: unknown) {}
 environment(_p: string) { this.scene.background = new THREE.Color(0x6a7f9a); this.scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x66402a, 1.4)); const s=this.sun; s.castShadow=true; s.shadow.mapSize.set(2048,2048); const c=s.shadow.camera; c.left=c.bottom=-30;c.right=c.top=30;c.far=160; s.shadow.bias=-0.0006; s.shadow.normalBias=0.04; this.scene.add(s, s.target); }
 followShadow(t: THREE.Vector3) { this.sun.target.position.copy(t); this.sun.position.copy(t).add(new THREE.Vector3(30,60,-20)); }
 createLava(o: { size: number; level: number; shape?: string; center?: number[]; open?: number }): Lava { const m=new THREE.Mesh(new THREE.PlaneGeometry(o.size,o.size).rotateX(-Math.PI/2).translate(o.center?.[0]??0,0,o.center?.[1]??0), new THREE.MeshBasicMaterial({color:0xff5a14})); m.position.y=o.level; this.scene.add(m); return { heightAt:()=>m.position.y, splash:()=>{} } as unknown as Lava; }
 burst(..._a: unknown[]) {} ring(..._a: unknown[]) {} emitter() { return {}; } trail() { return { push(){}, clear(){} }; } decal() {}
 update(_dt: number, _c: THREE.Camera) {} dispose() {} }
