// Painted ground: vertex colours for the big shapes, fine grain in the shader so that nothing looks like plastic up close.
import * as THREE from 'three';
import { patchMaterial } from '../../fx/materials';
/** Pools of lamp light on the ground: x, z, radius, strength. Real lights would cost every pixel on the island. */
export const LAMPS = 14;
export const lamps = { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 1, 0)) };
export function groundMaterial(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  patchMaterial(m, { snow: false });
  const before = m.onBeforeCompile.bind(m), key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    before(sh, r); sh.uniforms.gLamp = lamps;
    sh.vertexShader = 'varying vec3 gW; varying float gUp; varying vec2 gN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n gW = (modelMatrix * vec4(position, 1.)).xyz; gUp = normal.y; gN = normal.xz;');
    sh.fragmentShader = /* glsl */`varying vec3 gW; varying float gUp; varying vec2 gN; uniform vec4 gLamp[${LAMPS}];
      float gh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
      float gn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+1.),f.x),f.y); }
      // Broken stone: distance to the nearest crack between irregular blocks, and a tone of its own for every block.
      vec2 gc(vec2 p){ vec2 i=floor(p),f=fract(p); float a=8.,b=8.,id=0.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=vec2(gh(i+g),gh(i+g+31.7)); float d=length((g+o-f)*vec2(.8,1.25)); if(d<a){b=a;a=d;id=gh(i+g+9.1);} else if(d<b) b=d; } return vec2(b-a,id); }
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
        float wall = 1. - smoothstep(.62, .86, gUp); float lay = gn(vec2(gW.y * 1.7 + gn(p * .35) * 3., dot(p, vec2(.12)))); vec3 rock = base * mix(.62, 1.25, lay * .7 + a * .3);
        if (wall > .01) { vec2 n2 = abs(normalize(gN + 1e-4)); vec2 rp = vec2(n2.x > n2.y ? gW.z : gW.x, gW.y); rp += (gn(rp * .6) - .5) * .5;
          vec2 big = gc(rp * vec2(.34, .5)), small = gc(rp * vec2(1.1, 1.5) + 5.); float edge = smoothstep(.0, .09, big.x), edge2 = smoothstep(.0, .12, small.x);
          float lit = gn(rp * vec2(1.6, 2.4)) - gn(rp * vec2(1.6, 2.4) + vec2(.0, .28)); // top edges catch the light
          rock *= mix(1., mix(.58, 1., edge) * mix(.74, 1.32, big.y) * mix(1., mix(.82, 1.05, edge2) * mix(.9, 1.14, small.y), near), .55 + .45 * near); rock *= 1. + lit * .9; rock += vec3(.028, .026, .034) * edge * near; }
        earth = mix(earth, rock, wall);
        vec3 snowy = base * mix(.94, 1.03, a) + vec3(.35) * step(.985, gh(floor(p * 22.))) * near * .5;
        diffuseColor.rgb = mix(mix(earth, grass, green * (1. - wall)), snowy, white);
      }`).replace('#include <emissivemap_fragment>', /* glsl */`#include <emissivemap_fragment>
      { float l = 0.; for (int i = 0; i < ${LAMPS}; i++) { vec2 d = (gW.xz - gLamp[i].xy) / gLamp[i].z; float q = max(0., 1. - dot(d, d)); l += q * q * gLamp[i].w; } totalEmissiveRadiance += (diffuseColor.rgb + .015) * vec3(1., .56, .2) * l; }`);
  };
  m.customProgramCacheKey = () => key() + '|ground';
  return m;
}
