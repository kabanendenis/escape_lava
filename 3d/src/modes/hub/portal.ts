// Stone arches with a molten mirror inside, and the big readable signs above things.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';

const discs: THREE.ShaderMaterial[] = [];
/** A swirling mirror. `power` 0..1 brightens it when the hero comes near, `veil` 0..1 makes it see-through while it stands between the hero and the camera. */
export function portalDisc(radius: number, color: string, color2: string): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { t: { value: 0 }, power: { value: 0 }, veil: { value: 1 }, a: { value: new THREE.Color(color) }, b: { value: new THREE.Color(color2) } },
    vertexShader: 'varying vec2 u; void main(){ u=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: /* glsl */`
      varying vec2 u; uniform float t,power,veil; uniform vec3 a,b;
      float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      void main(){
        float r=length(u); float ang=atan(u.y,u.x); float tw=ang+3.2*(1.-r)+t*(.5+power*.8);
        vec2 q=vec2(cos(tw),sin(tw))*r;
        float f=n(q*3.+t*.4)*.6+n(q*7.-t*.6)*.4; float arms=.5+.5*sin(tw*3.+f*5.-t*1.6);
        float rim=smoothstep(.72,.98,r)*(1.-smoothstep(.97,1.,r)); float core=smoothstep(.75,0.,r);
        vec3 c=mix(a*.35,a*1.5,arms*f*1.5); c+=b*pow(core,2.4)*(1.1+power*1.3); c+=a*rim*2.6; c+=b*smoothstep(.93,1.,h(floor(q*26.+t*.5)))*.8*(1.-r);
        float al=(1.-smoothstep(.95,1.,r))*mix(.86,1.,power)*veil; gl_FragColor=vec4(c*(1.+power*.5),al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  discs.push(mat);
  const m = new THREE.Mesh(new THREE.CircleGeometry(radius, 40), mat); m.renderOrder = 3; // over the sea
  return m;
}
export const tickDiscs = (t: number): void => { for (const m of discs) m.uniforms.t.value = t; };
export const clearDiscs = (): void => { discs.length = 0; };

/** Text that always faces the camera. Drawn once to a canvas; two lines at most. */
export function sign(title: string, sub: string | null, color: string, width: number): THREE.Sprite {
  const W = 1024, H = sub ? 336 : 230, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  let size = 168; g.font = `${size}px "Dela Gothic One"`; const w = g.measureText(title).width; if (w > W - 90) { size *= (W - 90) / w; g.font = `${size}px "Dela Gothic One"`; }
  const y = sub ? 122 : H / 2;
  g.strokeStyle = 'rgba(24,12,8,.95)'; g.lineWidth = 34; g.strokeText(title, W / 2, y + 6);
  const grad = g.createLinearGradient(0, y - size * 0.45, 0, y + size * 0.45); grad.addColorStop(0, '#fffaf0'); grad.addColorStop(0.55, '#ffe9c4'); grad.addColorStop(1, color);
  g.fillStyle = grad; g.fillText(title, W / 2, y);
  if (sub) { g.font = '700 62px "Onest Variable", sans-serif'; g.lineWidth = 18; g.strokeText(sub, W / 2, 262); g.fillStyle = '#ffffff'; g.fillText(sub, W / 2, 262); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, toneMapped: false })); s.scale.set(width, (width * H) / W, 1); s.renderOrder = 5;
  return s;
}
export function dropSign(s: THREE.Sprite): void { s.material.map?.dispose(); s.material.dispose(); s.removeFromParent(); }

export async function fonts(_ctx?: Ctx): Promise<void> { try { await Promise.all([document.fonts.load('100px "Dela Gothic One"', 'АBя'), document.fonts.load('700 62px "Onest Variable"', 'АBя')]); } catch { /* the fallback font will do */ } }
