// Two hundred cheering skeletons for the price of one draw call: real models are photographed once at the start
// (six moments of the cheer, two of sitting still, three kinds of skeleton) and shown on cards that hop and wave.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import type { HeroId } from '../../core/assets';
import type { Rng } from '../../core/math';

const KINDS: HeroId[] = ['skeleton_minion', 'skeleton_rogue', 'skeleton_warrior', 'skeleton_mage'], FRAMES = 8, CELL = 160;

export class Crowd {
  readonly mesh: THREE.InstancedMesh; private readonly target: THREE.WebGLRenderTarget; private readonly u = { uT: { value: 0 }, uFun: { value: 0.25 } }; private want = 0.25;
  constructor(ctx: Ctx, seats: { x: number; y: number; z: number; yaw: number }[], rng: Rng) {
    this.target = new THREE.WebGLRenderTarget(FRAMES * CELL, KINDS.length * CELL, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.photograph(ctx);
    const mat = new THREE.MeshLambertMaterial({ map: this.target.texture, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: this.target.texture, emissiveIntensity: 0.32 }), u = this.u;
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = `attribute vec2 aSeat; uniform float uT, uFun;\n${s.vertexShader}`
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          float ph = aSeat.y * 6.2831; float wild = step(0.75 - uFun * 0.75, fract(aSeat.y * 7.31 + floor(uT * 0.35 + aSeat.y * 3.0) * 0.37));
          float fr = mix(6.0 + floor(mod(uT * 0.8 + ph, 2.0)), floor(mod(uT * (7.0 + uFun * 5.0) + ph * 3.0, 6.0)), wild);
          vMapUv = vec2(((fract(aSeat.y * 13.7) > 0.5 ? uv.x : 1.0 - uv.x) + fr) / ${FRAMES}.0, (uv.y + aSeat.x) / ${KINDS.length}.0); vEmissiveMapUv = vMapUv;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed.y += wild * abs(sin(uT * (5.0 + uFun * 4.0) + ph)) * (0.12 + uFun * 0.5);`);
    };
    const geo = new THREE.PlaneGeometry(2.9, 2.9).translate(0, 1.32, 0); const n = geo.getAttribute('normal'); for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0.55, 0.83);
    const seat = new Float32Array(seats.length * 2); seats.forEach((_, i) => { seat[i * 2] = rng.int(0, KINDS.length - 1); seat[i * 2 + 1] = rng.next(); }); geo.setAttribute('aSeat', new THREE.InstancedBufferAttribute(seat, 2));
    this.mesh = new THREE.InstancedMesh(geo, mat, seats.length); const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), y = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    seats.forEach((o, i) => { const k = rng.range(0.92, 1.1); m.compose(p.set(o.x, o.y, o.z), q.setFromAxisAngle(y, o.yaw + rng.range(-0.12, 0.12)), s.set(k, k, k)); this.mesh.setMatrixAt(i, m); this.mesh.setColorAt(i, c.setHSL(rng.range(0.05, 0.16), 0.25, rng.range(0.72, 0.98))); });
    (mat as THREE.Material).side = THREE.DoubleSide; this.mesh.computeBoundingSphere(); this.mesh.name = 'crowd'; ctx.scene.add(this.mesh);
  }
  private photograph(ctx: Ctx): void {
    const r = ctx.engine.renderer, scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1.45, 1.45, 2.77, -0.13, 0.1, 20), clips = ctx.assets.clips('medium');
    scene.add(new THREE.HemisphereLight(0xffffff, 0xa89a88, 4.2)); const key = new THREE.DirectionalLight(0xffffff, 1.4); key.position.set(2, 5, 5); scene.add(key); cam.position.set(0, 1.2, 8); cam.lookAt(0, 1.2, 0); cam.position.y = 0; cam.lookAt(0, 0, 0);
    const old = r.getRenderTarget(), auto = r.autoClear, shadow = r.shadowMap.enabled, a = r.getClearAlpha(), col = r.getClearColor(new THREE.Color()); r.setRenderTarget(this.target); r.setClearColor(0x6a5a4a, 0); r.clear(); r.autoClear = false; r.shadowMap.enabled = false;
    KINDS.forEach((id, row) => {
      const hero = ctx.assets.hero(id); scene.add(hero); const mixer = new THREE.AnimationMixer(hero), cheer = clips.get('Cheering')!, idle = clips.get('Skeletons_Idle') ?? clips.get('Idle_B')!;
      for (let f = 0; f < FRAMES; f++) {
        mixer.stopAllAction(); const clip = f < 6 ? cheer : idle, act = mixer.clipAction(clip); act.reset().play(); mixer.setTime(f < 6 ? (f / 6) * clip.duration : ((f - 6) / 2) * clip.duration * 0.6); hero.updateMatrixWorld(true);
        this.target.viewport.set(f * CELL, row * CELL, CELL, CELL); this.target.scissor.set(f * CELL, row * CELL, CELL, CELL); this.target.scissorTest = true; r.setRenderTarget(this.target); r.render(scene, cam);
      }
      scene.remove(hero); mixer.stopAllAction();
      hero.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) { s.skeleton.dispose(); (s.material as THREE.Material).dispose(); } });
    });
    this.target.viewport.set(0, 0, FRAMES * CELL, KINDS.length * CELL); this.target.scissorTest = false;
    r.setRenderTarget(old); r.autoClear = auto; r.shadowMap.enabled = shadow; r.setClearColor(col, a);
  }
  cheer(k: number): void { this.want = Math.max(this.want, k); }
  update(dt: number): void { this.want += (0.22 - this.want) * Math.min(1, dt * 0.45); this.u.uFun.value += (this.want - this.u.uFun.value) * Math.min(1, dt * 5); this.u.uT.value += dt; }
  dispose(): void { this.target.dispose(); }
}
