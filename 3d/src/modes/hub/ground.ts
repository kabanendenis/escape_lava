// Painted ground: vertex colours for the big shapes, fine grain in the shader so that nothing looks like plastic up close.
import * as THREE from 'three';
import { patchMaterial } from '../../fx/materials';
export function groundMaterial(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  patchMaterial(m, { snow: false });
  const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    before(sh, r);
    sh.vertexShader = 'varying vec3 gW; varying float gUp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gW = (modelMatrix * vec4(position, 1.)).xyz; gUp = normal.y;');
    sh.fragmentShader = /* glsl */`varying vec3 gW; varying float gUp;
      float gh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+1.),f.x),f.y); }
      ` + sh.fragmentShader.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      { vec3 base = diffuseColor.rgb; float green = clamp((base.g - max(base.r, base.b)) * 5., 0., 1.); float white = smoothstep(.62, .85, min(base.r, min(base.g, base.b)));
        float near = 1. - smoothstep(18., 70., distance(cameraPosition, gW));
        vec2 p = gW.xz; float a = gn(p * .7) * .55 + gn(p * 2.3) * .3 + gn(p * 7.) * .15;
        // Grass: soft patches and short strokes, like a painted lawn.
        vec2 q = p * vec2(9., 3.4); q.x += gn(p * 1.5) * 4.; float blades = gn(q) * .6 + gn(p.yx * vec2(8., 3.1) + 7.) * .4;
        vec3 grass = base * mix(.80, 1.18, a) * mix(1., mix(.78, 1.24, blades), near * .85); grass += vec3(.05, .045, -.01) * smoothstep(.62, .8, gn(p * .33 + 3.));
        // Earth and sand: grain and a few pebbles.
        float peb = smoothstep(.80, .86, gn(p * 3.1 + 11.)) * near; vec3 earth = base * mix(.84, 1.12, a) * mix(1., mix(.9, 1.1, gn(p * 21.)), near); earth = mix(earth, base * 1.35 + .02, peb * .5);
        // Rock on steep walls: layers.
        float wall = 1. - smoothstep(.62, .86, gUp); float lay = gn(vec2(gW.y * 1.7 + gn(p * .35) * 3., dot(p, vec2(.12)))); earth = mix(earth, base * mix(.62, 1.25, lay * .7 + a * .3), wall);
        vec3 snowy = base * mix(.94, 1.03, a) + vec3(.35) * step(.985, gh(floor(p * 22.))) * near * .5;
        diffuseColor.rgb = mix(mix(earth, grass, green * (1. - wall)), snowy, white);
      }`);
  };
  m.customProgramCacheKey = () => key() + '|ground';
  return m;
}
