// From the scene to the screen: one HDR image for one or two views, bloom, heat haze, film curve and grade.
import * as THREE from 'three';
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, Pass } from 'postprocessing';
import type { QualitySettings, View } from '../core/types';
import { GLSL_TONEMAP, armDepth, depth, dropDepth, env, grade, lavaUniforms, setRenderer, setupDepth } from './shared';

export interface PulseOptions { /** White-out 0..1. */ flash?: number; /** Colour split, 0..1. */ chroma?: number; /** Darkens or tints the border, 0..1. */ vignette?: number; color?: THREE.ColorRepresentation }

const FRAG = /* glsl */`
uniform vec4 uGrade; uniform vec3 uShadows, uHighlights; uniform vec4 uPulse; uniform vec3 uPulseCol; uniform vec4 uHeat; uniform sampler2D uNoise; uniform sampler2D uBloom; uniform float uBloomK;
uniform mat4 uInv[2]; uniform vec3 uEye[2]; uniform vec4 uRect[2]; uniform float uViews; uniform float uT; uniform highp sampler2D uDepth; uniform vec2 uNF; uniform float uDepthOn;
${GLSL_TONEMAP}
float hazeAt(vec2 uv, out vec4 r) {
  int v = uViews > 1.5 && (uv.x < uRect[0].x || uv.x > uRect[0].x + uRect[0].z || uv.y < uRect[0].y || uv.y > uRect[0].y + uRect[0].w) ? 1 : 0;
  r = uRect[v]; vec2 q = (uv - r.xy) / r.zw; if (uHeat.x <= 0.0) return 0.0;
  vec4 h = uInv[v] * vec4(q * 2.0 - 1.0, 0.5, 1.0); vec3 ro = uEye[v], d = normalize(h.xyz / h.w - ro);
  float z = 400.0; if (uDepthOn > 0.5) { float dd = texture2D(uDepth, uv).r; z = uNF.x * uNF.y / (uNF.y - dd * (uNF.y - uNF.x)); }
  // how far this ray runs through the hot air over the lava before it hits something
  float top = uHeat.y + uHeat.z, iy = 1.0 / (abs(d.y) < 1e-3 ? 1e-3 : d.y); float a = (uHeat.y - ro.y) * iy, b = (top - ro.y) * iy; float t0 = max(min(a, b), 0.0), t1 = min(max(a, b), z);
  float far = smoothstep(3.0, 16.0, t1); return uHeat.x * far * smoothstep(0.0, 24.0, t1 - t0);
}
void mainUv(inout vec2 uv) {
  vec4 r; float h = hazeAt(uv, r); if (h < 0.004) return;
  vec2 a = vec2(aspect, 1.0); vec2 n = texture2D(uNoise, uv * a * 0.95 + vec2(0.0, -uT * 0.055)).rg + texture2D(uNoise, uv * a * 2.3 + vec2(0.31, -uT * 0.12)).gr - 1.0;
  uv = clamp(uv + n * vec2(0.0045, 0.0075) * h, r.xy + 0.001, r.xy + r.zw - 0.001);
}
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb; vec4 r = uRect[0];
  if (uViews > 1.5 && (uv.x > r.x + r.z || uv.y > r.y + r.w || uv.x < r.x || uv.y < r.y)) r = uRect[1];
  vec2 q = (uv - r.xy) / r.zw - 0.5;
  if (uPulse.y > 0.001) { vec2 o = q * uPulse.y * 0.035; c.r = texture2D(inputBuffer, uv + o).r; c.b = texture2D(inputBuffer, uv - o).b; }
  c = c * (1.0 - 0.12 * uBloomK) + texture2D(uBloom, uv).rgb * uBloomK;
  float v = dot(q, q) * 2.0; float vig = 1.0 - uGrade.w * smoothstep(0.15, 1.1, v);
  c = elTonemap(c * uGrade.x * vig);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= mix(uShadows, uHighlights, smoothstep(0.0, 0.7, l)); c = mix(vec3(l), c, uGrade.z);
  c = clamp((c - 0.18) * uGrade.y + 0.18, 0.0, 1.0);
  c = mix(c, uPulseCol, clamp(uPulse.z * smoothstep(0.10, 0.95, v) + uPulse.x, 0.0, 1.0));
  if (uViews > 1.5) { vec2 e = min(uv - r.xy, r.xy + r.zw - uv); vec2 px = texelSize * 1.5; bool ex = e.x < px.x && uv.x > 0.01 && uv.x < 0.99, ey = e.y < px.y && uv.y > 0.01 && uv.y < 0.99; if (ex || ey) c = vec3(0.004); }
  outputColor = vec4(c, 1.0);
}`;

class ViewsPass extends Pass {
  scene3: THREE.Scene | null = null; views: readonly View[] = [];
  constructor() { super('ViewsPass'); this.needsSwap = false; }
  override render(r: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget): void {
    if (this.scene3) drawViews(r, this.scene3, this.views, input);
  }
}
const black = new THREE.Color(0, 0, 0);
function drawViews(r: THREE.WebGLRenderer, scene: THREE.Scene, views: readonly View[], rt: THREE.WebGLRenderTarget | null): void {
  const auto = r.shadowMap.autoUpdate, clear = r.autoClear, W = rt ? rt.width : r.domElement.width, H = rt ? rt.height : r.domElement.height;
  r.autoClear = false; r.setClearColor(black, 1);
  for (let i = 0; i < views.length; i++) {
    const v = views[i], x = Math.round(v.x * W), y = Math.round(v.y * H), w = Math.round((v.x + v.w) * W) - x, h = Math.round((v.y + v.h) * H) - y;
    const aspect = w / Math.max(h, 1); if (Math.abs(v.camera.aspect - aspect) > 1e-3) { v.camera.aspect = aspect; v.camera.updateProjectionMatrix(); }
    if (rt) { rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h); rt.scissorTest = views.length > 1; r.setRenderTarget(rt); armDepth(v.camera); }
    else { const p = r.getPixelRatio(); r.setRenderTarget(null); r.setViewport(x / p, y / p, w / p, h / p); r.setScissor(x / p, y / p, w / p, h / p); r.setScissorTest(views.length > 1); }
    r.clear(); r.render(scene, v.camera);
    r.shadowMap.autoUpdate = false; // both views share one shadow map
  }
  r.shadowMap.autoUpdate = auto; r.autoClear = clear;
  if (rt) { rt.viewport.set(0, 0, W, H); rt.scissor.set(0, 0, W, H); rt.scissorTest = false; } else { const p = r.getPixelRatio(); r.setViewport(0, 0, W / p, H / p); r.setScissorTest(false); }
}

class GradeEffect extends Effect {
  constructor(readonly u: Map<string, THREE.Uniform>) { super('GradeEffect', FRAG, { blendFunction: BlendFunction.SRC, uniforms: u }); }
}

export class Post {
  /** 0..1: how much the air over the lava shimmers. */
  heat = 0;
  private composer: EffectComposer | null = null; private viewsPass: ViewsPass | null = null; private bloom: BloomEffect | null = null; private effectPass: EffectPass | null = null;
  private u: Map<string, THREE.Uniform> | null = null;
  private w = 1; private h = 1; private pr = 1; private t = 0;
  private pulseT = 0; private pulseLen = 1; private readonly pulseV = new THREE.Vector3(); private readonly pulseCol = new THREE.Color(1, 1, 1);
  private overlay: { scene: THREE.Scene; cam: THREE.Camera; mat: THREE.ShaderMaterial } | null = null;

  constructor(readonly renderer: THREE.WebGLRenderer, private quality: QualitySettings) {
    const s = renderer.getSize(new THREE.Vector2()); this.w = s.x; this.h = s.y; this.pr = renderer.getPixelRatio();
    renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
    setRenderer(renderer); this.setQuality(quality);
  }
  setSize(w: number, h: number, pixelRatio = this.pr): void {
    this.w = w; this.h = h; this.pr = Math.min(pixelRatio, this.quality.maxPixelRatio);
    this.renderer.setPixelRatio(this.pr); this.renderer.setSize(w, h, false);
    if (this.composer) { this.composer.setSize(w, h, false); const b = this.composer.inputBuffer; setupDepth(b.width, b.height); }
  }
  setQuality(q: QualitySettings): void {
    this.quality = q; this.renderer.shadowMap.enabled = q.shadows; this.free();
    if (q.tier !== 'low') this.build(q); else this.renderer.toneMapping = THREE.CustomToneMapping;
    this.setSize(this.w, this.h, this.pr);
  }
  private build(q: QualitySettings): void {
    const r = this.renderer; r.toneMapping = THREE.NoToneMapping;
    // Two samples are enough below ultra: with four, edges look the same at 1080p and the frame costs 1.5 ms more.
    const c = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: q.tier === 'ultra' ? q.msaa : Math.min(q.msaa, 2) });
    this.viewsPass = new ViewsPass(); c.addPass(this.viewsPass);
    // only things brighter than sunlit white feed the bloom: lava, fire, magic, the sun itself
    const b = new BloomEffect({ blendFunction: BlendFunction.SKIP, luminanceThreshold: 1.35, luminanceSmoothing: 0.9, mipmapBlur: true, radius: 0.72, levels: q.tier === 'medium' ? 5 : 6, intensity: 1 });
    b.luminancePass.resolution.scale = 0.5;
    // One broken pixel (NaN) anywhere in the scene would grow into a black rectangle in the bloom: stop it at the door.
    const lm = b.luminanceMaterial, fetch = 'vec4 texel=texture2D(inputBuffer,vUv);'; if (!lm.fragmentShader.includes(fetch)) console.warn('fx: bloom guard not installed');
    lm.fragmentShader = lm.fragmentShader.replace(fetch, `${fetch}if(any(isnan(texel))||any(isinf(texel)))texel=vec4(0.0);texel=min(texel,vec4(64.0));`); this.bloom = q.bloom ? b : null;
    const m2 = [new THREE.Matrix4(), new THREE.Matrix4()], v2 = [new THREE.Vector3(), new THREE.Vector3()], r2 = [new THREE.Vector4(0, 0, 1, 1), new THREE.Vector4(0, 0, 1, 1)];
    this.u = new Map<string, THREE.Uniform>(Object.entries({
      uGrade: new THREE.Vector4(1, 1, 1, 0), uShadows: new THREE.Vector3(1, 1, 1), uHighlights: new THREE.Vector3(1, 1, 1), uPulse: new THREE.Vector4(), uPulseCol: this.pulseCol, uHeat: new THREE.Vector4(0, 0, 3.2, 0),
      uNoise: env.noise.value, uBloom: q.bloom ? b.texture : null, uBloomK: 0, uInv: m2, uEye: v2, uRect: r2, uViews: 1, uT: 0, uDepth: null, uNF: new THREE.Vector2(0.1, 1000), uDepthOn: 0,
    }).map(([k, v]) => [k, new THREE.Uniform(v)]));
    const g = new GradeEffect(this.u); this.effectPass = q.bloom ? new EffectPass(undefined, b, g) : new EffectPass(undefined, g); this.effectPass.dithering = true;
    if (!q.bloom) b.dispose();
    c.addPass(this.effectPass); this.composer = c;
    if (q.tier !== 'ultra') for (const t of [c.inputBuffer.texture, c.outputBuffer.texture]) {
      // 32 instead of 64 bits per sample, still HDR: saves 1.8 ms at 1080p with 4x MSAA on an Adreno X1-45
      t.format = THREE.RGBFormat; t.type = THREE.UnsignedInt101111Type; t.internalFormat = 'R11F_G11F_B10F';
    }
  }
  private free(): void { this.composer?.dispose(); this.composer = null; this.viewsPass = null; this.effectPass = null; this.bloom = null; this.u = null; dropDepth(); }

  /** A blow: everything jumps to the given strength and fades over `seconds`. */
  pulse(o: PulseOptions, seconds = 0.25): void { this.pulseV.set(o.flash ?? 0, o.chroma ?? 0, o.vignette ?? 0); this.pulseCol.set(o.color ?? '#ffffff'); this.pulseT = this.pulseLen = Math.max(seconds, 0.01); }

  render(scene: THREE.Scene, views: readonly View[], dt: number): void {
    const r = this.renderer; r.info.reset(); this.t += dt; this.pulseT = Math.max(0, this.pulseT - dt); const k = (this.pulseT / this.pulseLen) ** 1.6, p = this.pulseV;
    if (!this.composer || !this.u) {
      r.toneMappingExposure = grade.exposure; drawViews(r, scene, views, null);
      if (k > 0 && p.x + p.z > 0) this.drawOverlay(p.x * k, p.z * k);
      return;
    }
    const u = this.u, g = grade; (u.get('uGrade')!.value as THREE.Vector4).set(g.exposure, g.contrast, g.saturation, g.vignette);
    const sh = g.shadows, hi = g.highlights; (u.get('uShadows')!.value as THREE.Vector3).set(sh.r, sh.g, sh.b); (u.get('uHighlights')!.value as THREE.Vector3).set(hi.r, hi.g, hi.b);
    (u.get('uPulse')!.value as THREE.Vector4).set(p.x * k, p.y * k, p.z * k, 0); (u.get('uHeat')!.value as THREE.Vector4).set(lavaUniforms.strength.value > 0 ? this.heat : 0, lavaUniforms.level.value, 3.2, 0);
    u.get('uNoise')!.value = env.noise.value; u.get('uBloomK')!.value = this.bloom ? g.bloom : 0; u.get('uViews')!.value = views.length; u.get('uT')!.value = this.t;
    this.viewsPass!.scene3 = scene; this.viewsPass!.views = views;
    for (let i = 0; i < Math.min(2, views.length); i++) {
      const v = views[i], c = v.camera; (u.get('uRect')!.value as THREE.Vector4[])[i].set(v.x, v.y, v.w, v.h);
      c.updateMatrixWorld(); (u.get('uInv')!.value as THREE.Matrix4[])[i].copy(c.matrixWorld).multiply(c.projectionMatrixInverse); (u.get('uEye')!.value as THREE.Vector3[])[i].setFromMatrixPosition(c.matrixWorld);
    }
    u.get('uDepth')!.value = depth.tex.value; (u.get('uNF')!.value as THREE.Vector2).set(views[0].camera.near, views[0].camera.far); u.get('uDepthOn')!.value = depth.tex.value ? 1 : 0;
    this.composer.render(dt);
  }
  private drawOverlay(flash: number, vig: number): void {
    if (!this.overlay) {
      const mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { p: { value: new THREE.Vector2() }, c: { value: this.pulseCol } }, vertexShader: 'varying vec2 q; void main() { q = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 q; uniform vec2 p; uniform vec3 c; void main() { gl_FragColor = linearToOutputTexel(vec4(c, 1.0)); gl_FragColor.a = clamp(p.x + p.y * smoothstep(0.1, 0.95, dot(q, q) * 0.5), 0.0, 1.0); }' });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; const scene = new THREE.Scene(); scene.add(m); this.overlay = { scene, cam: new THREE.Camera(), mat };
    }
    (this.overlay.mat.uniforms.p.value as THREE.Vector2).set(flash, vig); const a = this.renderer.autoClear; this.renderer.autoClear = false; this.renderer.render(this.overlay.scene, this.overlay.cam); this.renderer.autoClear = a;
  }
  dispose(): void { this.free(); }
}
