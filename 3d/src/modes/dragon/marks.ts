// Warning marks on the ground. Every attack in this mode shows one at least 0.6 s before it hurts:
// the shape is the danger, the bright front that runs through it is the time that is left.
import * as THREE from 'three';
import { clamp } from '../../core/math';

const N = 28;
const KIND = { disc: 0, cone: 1, strip: 2, ring: 3 } as const;
export type MarkKind = keyof typeof KIND;
export interface Mark { kind: MarkKind; x: number; y: number; z: number; yaw: number; /** disc, ring, cone: radius; strip: half width */ a: number; /** cone: half angle; strip: length; ring: inner radius */ b: number; /** 0..1 how soon */ k: number; on: boolean; cool: boolean }

const VERT = /* glsl */`
attribute vec4 iA; attribute vec4 iB; attribute vec2 iC; varying vec2 vP; varying vec4 vB; varying vec2 vC;
void main(){
  float s = sin(iA.w), c = cos(iA.w); vec2 p = position.xz; vB = iB; vC = iC;
  vec2 q = iB.x > 1.5 && iB.x < 2.5 ? vec2(p.x * iB.y, (p.y * .5 + .5) * iB.z) : p * (iB.y + .4);
  vP = q; vec3 w = vec3(iA.x + q.x * c + q.y * s, iA.y, iA.z - q.x * s + q.y * c);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;
const FRAG = /* glsl */`
varying vec2 vP; varying vec4 vB; varying vec2 vC; uniform float uTime;
void main(){
  float k = vB.w, d, along, edge = 0.; float kind = vB.x;
  if (kind < .5) { float r = length(vP); d = vB.y - r; along = r / vB.y; }
  else if (kind < 1.5) { float r = length(vP), an = abs(atan(vP.x, vP.y)); d = min(vB.y - r, (vB.z - an) * max(r, .5)); along = r / vB.y; }
  else if (kind < 2.5) { d = min(vB.y - abs(vP.x), min(vP.y, vB.z - vP.y)); along = vP.y / vB.z; }
  else { float r = length(vP); d = min(vB.y - r, r - vB.z); along = clamp((r - vB.z) / (vB.y - vB.z), 0., 1.); }
  if (d < 0.) discard;
  float line = smoothstep(.0, .06, d) * (1. - smoothstep(.16, .26, d));
  float fill = 1. - smoothstep(k - .02, k + .02, along); float front = smoothstep(.07, .0, abs(along - k)) * step(.02, k);
  float hatch = kind > 1.5 && kind < 2.5 ? smoothstep(.35, .45, abs(fract((vP.y - abs(vP.x)) * .32 - uTime * 1.3) - .5)) * .22 : smoothstep(.42, .48, abs(fract((vP.x + vP.y) * .45) - .5)) * .12;
  float hurry = .75 + .25 * sin(uTime * (10. + 26. * k)) * step(.55, k);
  vec3 hot = mix(vec3(1., .42, .06), vec3(1., .10, .03), k), cool = vec3(.25, .85, 1.), col = mix(hot, cool, vC.y);
  float a = (.13 + fill * .30 + hatch + front * .55 + line * .95 * hurry) * vC.x;
  gl_FragColor = vec4(col * (1. + front * .4), clamp(a, 0., .92));
  #include <colorspace_fragment>
}`;

export class Marks {
  readonly list: Mark[] = [];
  private readonly mesh: THREE.Mesh; private readonly A: THREE.InstancedBufferAttribute; private readonly B: THREE.InstancedBufferAttribute; private readonly C: THREE.InstancedBufferAttribute;
  private readonly uTime = { value: 0 }; private readonly fade = new Float32Array(N); private readonly geo: THREE.InstancedBufferGeometry;
  constructor(scene: THREE.Scene) {
    for (let i = 0; i < N; i++) this.list.push({ kind: 'disc', x: 0, y: 0, z: 0, yaw: 0, a: 1, b: 1, k: 0, on: false, cool: false });
    const q = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), g = (this.geo = new THREE.InstancedBufferGeometry());
    g.index = q.index; g.setAttribute('position', q.getAttribute('position')); g.instanceCount = 0;
    const attr = (n: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(N * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('iA', (this.A = attr(4))); g.setAttribute('iB', (this.B = attr(4))); g.setAttribute('iC', (this.C = attr(2)));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ name: 'warn', vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: this.uTime }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  /** Take a free mark. The caller moves it, fills k and calls drop(). */
  take(kind: MarkKind, x: number, y: number, z: number, a: number, b = 0, yaw = 0, cool = false): Mark {
    let m = this.list.find((v) => !v.on); if (!m) m = this.list[0];
    m.kind = kind; m.x = x; m.y = y; m.z = z; m.a = a; m.b = b; m.yaw = yaw; m.k = 0; m.on = true; m.cool = cool; this.fade[this.list.indexOf(m)] = 0;
    return m;
  }
  drop(m: Mark | null): void { if (m) m.on = false; }
  clear(): void { for (const m of this.list) m.on = false; }
  draw(dt: number): void {
    this.uTime.value += dt; let n = 0;
    for (let i = 0; i < N; i++) {
      const m = this.list[i]; this.fade[i] = clamp(this.fade[i] + (m.on ? dt * 8 : -dt * 6));
      if (this.fade[i] <= 0) continue;
      this.A.setXYZW(n, m.x, m.y + 0.06, m.z, m.yaw); this.B.setXYZW(n, KIND[m.kind], m.a, m.b, clamp(m.k)); this.C.setXY(n, this.fade[i], m.cool ? 1 : 0); n++;
    }
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) { this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true; }
  }
}
