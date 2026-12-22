// What the hands show: the pickaxe and the block, the frame on the aimed block, the ghost of the next one; in first
// person a pair of big floating hands' worth of the same things. Also balloons and thrown bombs.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { DEFS, SOLID, VoxelWorld, HARDNESS } from '../../voxel';
import { BlockCursor } from '../../voxel/cursor';
import type { Game } from './game';
import type { Miner } from './miner';
import type { ShoulderView } from './view';
import { balloonMesh, box, merged, paint, pickaxeMesh } from './props';
import { BOOM, ICE, LAVA, METEOR, SNOWBALL, isBlock } from './items';
import type { Emitter } from '../../fx/particles';
import { weaponFor } from '../../game/loadout';
import { patchMaterial } from '../../fx/materials';

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const _count = [0, 0, 0];
interface Set1 { m: Miner; v: ShoulderView; cursor: BlockCursor; tool: THREE.Object3D; weapon: THREE.Object3D | null; left: THREE.Mesh; eyeTool: THREE.Mesh; eyeBlock: THREE.Mesh; eye: THREE.Group; shown: number; armed: boolean; mark: THREE.Mesh }

export class Hands {
  private sets: Set1[] = []; private box = new THREE.BoxGeometry(1, 1, 1); private mats = new Map<number, THREE.Material[]>(); private layers = new Map<number, THREE.MeshStandardMaterial>(); private balloons: THREE.Mesh[] = []; private bombs: THREE.InstancedMesh; private rocks: THREE.InstancedMesh; private prizes: THREE.InstancedMesh[] = []; private tails: Emitter[] = []; private world: VoxelWorld;
  constructor(private readonly ctx: Ctx, private readonly g: Game, views: ShoulderView[]) {
    this.world = g.world;
    g.miners.forEach((m, i) => {
      const tool = pickaxeMesh(), eyeTool = new THREE.Mesh(tool.geometry, tool.material), left = new THREE.Mesh(this.box, this.material(m.slot?.id ?? 2)), eyeBlock = new THREE.Mesh(this.box, left.material), eye = new THREE.Group();
      left.scale.setScalar(0.42); left.position.set(0, 0.25, 0); left.castShadow = true; m.body.hold('r', tool); m.body.hold('l', left); eyeBlock.scale.setScalar(0.34); eyeTool.receiveShadow = eyeBlock.receiveShadow = true; eye.add(eyeTool, eyeBlock); eye.visible = false; ctx.scene.add(eye);
      let weapon: THREE.Object3D | null = null; const w = weaponFor(i ? 'iron' : ctx.save.data.equipped.weapon); if (w.model) { weapon = ctx.assets.model(w.model); weapon.visible = false; m.body.bone('handslotr').add(weapon); }
      const mark = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0b0705, transparent: true, opacity: 0.36, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); mark.renderOrder = 2; ctx.scene.add(mark);
      const cursor = i ? new BlockCursor(this.world.materials) : this.world.cursor; if (i) this.world.group.add(cursor.group); cursor.prepare(m.slots.map((q) => q.id).filter(isBlock)); for (const q of m.slots) this.material(q.id);
      this.sets.push({ m, v: views[i], cursor, tool, weapon, left, eyeTool, eyeBlock, eye, shown: -1, armed: false, mark });
    });
    for (let i = 0; i < 3; i++) { const b = balloonMesh(); b.position.y = -999; ctx.scene.add(b); this.balloons.push(b); }
    const bomb = merged([paint(new THREE.IcosahedronGeometry(0.34, 1), '#bff2ff')], { roughness: 0.2, emissive: new THREE.Color('#2f9fc4'), emissiveIntensity: 0.6 }); this.bombs = new THREE.InstancedMesh(bomb.geometry, bomb.material, 24); this.bombs.frustumCulled = false; this.bombs.count = 1; this.bombs.setMatrixAt(0, _m.makeTranslation(0, -999, 0)); ctx.scene.add(this.bombs);
    const pool = (src: THREE.Mesh, n: number): THREE.InstancedMesh => { const q = new THREE.InstancedMesh(src.geometry, src.material, n); q.frustumCulled = false; q.castShadow = true; q.setMatrixAt(0, _m.makeTranslation(0, -999, 0)); q.count = 1; ctx.scene.add(q); return q; };
    const rock = new THREE.IcosahedronGeometry(1.15, 1), pos = rock.getAttribute('position'); for (let i = 0; i < pos.count; i++) { const k = 0.86 + 0.2 * Math.sin(pos.getX(i) * 5.1 + pos.getY(i) * 3.7) * Math.cos(pos.getZ(i) * 4.3); pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k); } rock.computeVertexNormals();
    this.rocks = pool(merged([paint(rock, '#3a2622')], { roughness: 0.9, emissive: new THREE.Color('#ff4a0a'), emissiveIntensity: 0.9, flatShading: true }), 24); for (let i = 0; i < 6; i++) { const t = ctx.fx.emitter('fire', { rate: 1.6, scale: 1.3 }); t.active = false; this.tails.push(t); }
    if (g.gemsAt.length) { const oct = new THREE.OctahedronGeometry(0.62); oct.scale(1, 1.5, 1); const hs = new THREE.Shape(); hs.moveTo(0, -0.62); hs.bezierCurveTo(-1.1, 0.1, -0.62, 0.85, 0, 0.36); hs.bezierCurveTo(0.62, 0.85, 1.1, 0.1, 0, -0.62); const heart = new THREE.ExtrudeGeometry(hs, { depth: 0.24, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 }).translate(0, 0, -0.12);
      const crate = [box(1.1, 1.1, 1.1, 0, 0, 0, '#c4452f'), box(1.16, 1.16, 0.26, 0, 0, 0, '#f6cd3b'), box(0.26, 1.16, 1.16, 0, 0, 0, '#f6cd3b'), box(0.5, 0.24, 0.24, 0, 0.7, 0, '#fff3c4')];
      this.prizes = [pool(merged([paint(oct, '#5ff4e0')], { roughness: 0.12, emissive: new THREE.Color('#1fbfae'), emissiveIntensity: 1.1, flatShading: true }), 24), pool(merged([paint(heart, '#ff4a4a')], { roughness: 0.3, emissive: new THREE.Color('#a01410'), emissiveIntensity: 0.6 }), 24), pool(merged(crate, { roughness: 0.6 }), 24)]; }
  }
  /** Textures of one block as ordinary materials, cut out of the atlas. */
  private material(id: number): THREE.Material[] {
    let r = this.mats.get(id); if (r) return r;
    if (!isBlock(id)) { const c = id === ICE ? '#9fe9ff' : id === LAVA ? '#ff6a14' : id === BOOM ? '#d8392c' : id === SNOWBALL ? '#f4faff' : '#888888', m = patchMaterial(new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, emissive: c, emissiveIntensity: id === LAVA ? 1.4 : 0.15 })); r = [m, m, m, m, m, m]; this.mats.set(id, r); return r; }
    const layer = (l: number): THREE.MeshStandardMaterial => { let m = this.layers.get(l); if (!m) { const t = this.world.uniforms.tAlbedo.value as THREE.DataArrayTexture, n = t.image.width, src = t.image.data as unknown as Uint8Array, x = new THREE.DataTexture(src.slice(l * n * n * 4, (l + 1) * n * n * 4), n, n); x.colorSpace = THREE.SRGBColorSpace; x.magFilter = THREE.LinearFilter; x.minFilter = THREE.LinearMipmapLinearFilter; x.generateMipmaps = true; x.needsUpdate = true; m = patchMaterial(new THREE.MeshStandardMaterial({ map: x, roughness: 0.85, alphaTest: 0.4 })) as THREE.MeshStandardMaterial; this.layers.set(l, m); } return m; };
    const d = DEFS[id], a = layer(d.side), t = layer(d.top), b = layer(d.bottom); r = [a, a, t, b, a, a]; this.mats.set(id, r); return r;
  }
  update(dt: number, alpha: number, away = false): void {
    const g = this.g;
    for (let s = 0; s < this.sets.length; s++) {
      const e = this.sets[s], { m, v, cursor: c } = e, it = m.slot, id = it && it.n > 0 ? it.id : 0;
      if (id !== e.shown) { e.shown = id; const mt = this.material(id || 2); e.left.material = mt; e.eyeBlock.material = mt; e.left.visible = e.eyeBlock.visible = id > 0; }
      const armed = !!e.weapon && !!m.fighter && (m.fighter.busy || g.combat.aim(m.fighter, m.fighter.weapon.reach + 4, 2) !== null); if (armed !== e.armed) { e.armed = armed; e.weapon!.visible = armed; e.tool.visible = !armed; }
      if (m.aiming && !m.frozen && HARDNESS[m.hit.id] !== Infinity) c.aim(m.hit.x, m.hit.y, m.hit.z, m.progress); else c.clearAim();
      const p = m.spot; if (p.on && !m.frozen && isBlock(id) && SOLID[id] && !p.pillar && (p.ok || m.intent.block) && (m.assist || p.ny === 0 || m.intent.block)) c.preview(id, p.x, p.y, p.z, p.ok); else c.clearPreview();
      // In first person the tool hangs in front of the eyes and swings.
      const inside = v.inside >= 0.6 && this.sets.length === 1; e.eye.visible = inside && !m.frozen && !away;
      if (inside) {
        const cam = v.camera, bob = m.motor.grounded ? m.motor.pace : 0, t = g.time * 11, sw = m.swung > 0 ? Math.sin((m.swung / 0.3) * Math.PI) : 0; e.eye.position.copy(cam.position); e.eye.quaternion.copy(cam.quaternion);
        e.eyeTool.position.set(0.42 - sw * 0.2, -0.62 + Math.abs(Math.sin(t)) * 0.03 * bob + sw * 0.12, -0.78 - sw * 0.16); e.eyeTool.rotation.set(-0.35 - sw * 1.0, 0.25, 0.1); e.eyeTool.scale.setScalar(0.62); e.eyeBlock.position.set(-0.5, -0.42 + Math.abs(Math.cos(t)) * 0.03 * bob, -0.8); e.eyeBlock.rotation.set(0.1, 0.6, 0);
      }
      m.swung = Math.max(0, m.swung - dt);
      m.motor.at(alpha, _p); const y = this.world.heightAt(_p.x, _p.z, _p.y + 0.3), gap = _p.y - y; e.mark.visible = y > 0 && gap > 0.25 && gap < 30 && !inside; e.mark.position.set(_p.x, y + 0.03, _p.z); e.mark.scale.setScalar(Math.max(0.55, 1 - gap * 0.02));
    }
    let k = 0; for (let i = 0; i < g.folk.length; i++) { const f = g.folk[i]; if (f.state !== 'lost' || k >= this.balloons.length) continue; f.motor.at(alpha, _p); const b = this.balloons[k++]; b.position.copy(_p); b.visible = f.away < 9; b.rotation.z = Math.sin(f.away * 2) * 0.12; } for (; k < this.balloons.length; k++) this.balloons[k].position.y = -999;
    let r = 0; for (let i = 0; i < g.shots.length; i++) { const b = g.shots[i]; if (!b.on || b.kind !== METEOR) continue; _p.lerpVectors(b.q, b.p, alpha); _q.setFromAxisAngle(_s.set(0.8, 0.6, 0), g.time * 5 + r); this.rocks.setMatrixAt(r, _m.compose(_p, _q, _s.setScalar(1))); const t = this.tails[r]; if (t) { t.active = true; t.position.copy(_p); } r++; } for (let i = r; i < this.tails.length; i++) this.tails[i].active = false; this.rocks.count = r; this.rocks.visible = r > 0; if (r) this.rocks.instanceMatrix.needsUpdate = true;
    if (this.prizes.length) { _count[0] = _count[1] = _count[2] = 0; for (let i = 0; i < g.gemsAt.length; i++) { const e = g.gemsAt[i], j = e.kind === 'crystal' ? 0 : e.kind === 'heart' ? 1 : 2; if (!e.on) continue; _p.copy(e.p); _p.y += Math.sin(g.time * 2.2 + i) * 0.16; _q.setFromAxisAngle(_s.set(0, 1, 0), g.time * 1.6 + i); this.prizes[j].setMatrixAt(_count[j]++, _m.compose(_p, _q, _s.setScalar(1))); } for (let j = 0; j < 3; j++) { const q = this.prizes[j]; q.count = _count[j]; q.visible = q.count > 0; q.instanceMatrix.needsUpdate = true; } }
    let n = 0; for (let i = 0; i < g.shots.length; i++) { const b = g.shots[i]; if (!b.on || b.kind === METEOR) continue; _p.lerpVectors(b.q, b.p, alpha); _q.setFromAxisAngle(_s.set(0.6, 0.8, 0), g.time * 9); this.bombs.setMatrixAt(n++, _m.compose(_p, _q, _s.setScalar(b.kind === SNOWBALL ? 0.8 : 1.15))); } this.bombs.count = n; this.bombs.visible = n > 0; if (n) this.bombs.instanceMatrix.needsUpdate = true;
  }
  dispose(): void { for (const e of this.sets) { e.tool.removeFromParent(); if (e.cursor !== this.world.cursor) e.cursor.dispose(); } for (const m of this.layers.values()) { m.map?.dispose(); m.dispose(); } for (const r of this.mats.values()) for (const m of r) m.dispose(); this.box.dispose(); for (const t of this.tails) t.stop();
    for (const q of [this.bombs, this.rocks, ...this.prizes, ...this.balloons]) { q.removeFromParent(); q.geometry.dispose(); (q.material as THREE.Material).dispose(); if ((q as THREE.InstancedMesh).isInstancedMesh) (q as THREE.InstancedMesh).dispose(); }
    for (const e of this.sets) { e.eye.removeFromParent(); e.mark.removeFromParent(); e.mark.geometry.dispose(); (e.mark.material as THREE.Material).dispose(); e.tool.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }); } void this.ctx; }
}
