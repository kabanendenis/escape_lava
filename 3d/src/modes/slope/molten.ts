// The roaring kind of lava: a surface that boils by itself. The avalanche, the rivers under the jumps and the geysers use it.
import * as THREE from 'three';
import { GLSL_ENV, envRefs } from '../../fx/shared';

const NOISE = /* glsl */`
float mh(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float mn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mh(i),mh(i+vec2(1,0)),f.x),mix(mh(i+vec2(0,1)),mh(i+1.),f.x),f.y); }`;
/** kind 'flow' takes uv as metres and an attribute `heat`; 'river' paints flat pieces by world place; 'jet' is a geyser; 'water' the same in white and blue. */
export function moltenMaterial(kind: 'flow' | 'river' | 'jet' | 'water'): THREE.ShaderMaterial {
  const jet = kind === 'jet' || kind === 'water';
  return new THREE.ShaderMaterial({
    name: `molten-${kind}`, side: THREE.DoubleSide, transparent: jet, depthWrite: !jet, uniforms: { ...envRefs() }, defines: { [`K_${kind.toUpperCase()}`]: '' },
    vertexShader: /* glsl */`
      varying vec3 vW; varying vec2 vU; varying float vH;
      #ifdef K_FLOW
      attribute float heat;
      #endif
      void main(){ vec4 p=vec4(position,1.); 
      #ifdef USE_INSTANCING
        p=instanceMatrix*p;
      #endif
        p=modelMatrix*p; vW=p.xyz; vU=uv; vH=0.;
      #ifdef K_FLOW
        vH=heat;
      #endif
        gl_Position=projectionMatrix*viewMatrix*p; }`,
    fragmentShader: /* glsl */`
      ${GLSL_ENV}${NOISE}
      varying vec3 vW; varying vec2 vU; varying float vH;
      void main(){
        float t=elTime; vec3 c; float al=1.;
      #ifdef K_FLOW
        // plates of crust carried by the flow, torn apart where it rolls over: dark lumps, bright cracks, a hot foot
        vec2 q=vec2(vU.x*.3, vU.y*.3); q+=(vec2(mn(q*.8+t*.45),mn(q*.8+9.-t*.35))-.5)*1.5; q.y-=t*1.1;
        vec2 cell=floor(q), f=fract(q); float d1=9., d2=9.; vec2 id=vec2(0.);
        for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); float r=mh(cell+g); vec2 o=g+vec2(r,mh(cell+g+7.3))*.82+.09-f; float d=dot(o,o); if(d<d1){ d2=d1; d1=d; id=cell+g; } else if(d<d2) d2=d; }
        float gap=sqrt(d2)-sqrt(d1), e=mn(q*5.), k=mh(id), wide=mix(.13,.42,vH)+(e-.5)*.14;
        float crust=smoothstep(wide*.45,wide+.14,gap)*(1.-smoothstep(.62,.95,vH+k*.25));
        vec3 n=normalize(cross(dFdx(vW),dFdy(vW))); if(dot(n,cameraPosition-vW)<0.) n=-n; float lit=.45+.55*clamp(n.y*.8+.35,0.,1.);
        vec3 hot=elHeat(clamp(.46+vH*.2+(1.-smoothstep(0.,wide,gap))*.2+(e-.5)*.22,.1,.86));
        vec3 plate=mix(vec3(.05,.03,.032),vec3(.17,.085,.065),k*.6+e*.4)*lit*1.5+elHeat(.2+.12*e)*(.35+vH*.8)*(1.-smoothstep(.1,.55,gap));
        c=mix(hot*(.62+.38*lit),plate,crust);
      #endif
      #ifdef K_RIVER
        vec2 p=vW.xz*.16; p+=vec2(mn(p*.8+t*.12),mn(p*.8+7.-t*.1))*1.4; float a=mn(p+vec2(t*.22,0.)), b=mn(p*3.+vec2(t*.4,3.)), e=mn(p*8.);
        float crust=smoothstep(.44,.66,a*.68+b*.32); float seam=pow(1.-abs(a*2.-1.),4.); c=elHeat(clamp(mix(.62+seam*.3,.1+e*.16+b*.08,crust),0.,1.));
      #endif
      #ifdef K_JET
        vec2 p=vec2(vU.x*9.,vU.y*3.4-t*4.6); float a=mn(p)*.6+mn(p*2.6)*.4; float rim=sin(vU.x*6.2832*3.)*.06; al=smoothstep(.0,.16,a+.42-vU.y*vU.y*.75+rim)*(1.-smoothstep(.82,1.,vU.y)); c=elHeat(clamp(.95-vU.y*.42-a*.22,0.,1.)); if(al<.05) discard;
      #endif
      #ifdef K_WATER
        vec2 p=vec2(vU.x*5.,vU.y*1.1+t*2.6); float a=mn(p*vec2(1.6,.5))*.6+mn(p*vec2(5.,1.))*.4; c=mix(vec3(.10,.42,.52),vec3(.92,1.,1.),smoothstep(.35,.72,a))*(elSunColor*.16+elSkyColor*.6+.12); al=.92*smoothstep(0.,.12,vU.x)*smoothstep(1.,.88,vU.x);
      #endif
        c=elFog(c,vW-cameraPosition); gl_FragColor=vec4(c,al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Far below everything: a sea at the foot of the mountain, or a sea of clouds. */
export function seaMaterial(kind: 'water' | 'cloud', deep: string, light: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: `sea-${kind}`, defines: kind === 'cloud' ? { K_CLOUD: '' } : {}, uniforms: { ...envRefs(), deep: { value: new THREE.Color(deep) }, light: { value: new THREE.Color(light) } }, transparent: true, depthWrite: kind === 'water',
    vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */`
      ${GLSL_ENV}${NOISE}
      varying vec3 w; uniform vec3 deep, light;
      float wave(vec2 p){ float t=elTime; return mn(p*.12+vec2(t*.12,t*.08))*.55+mn(p*.34-vec2(t*.18,-t*.14))*.3+mn(p*1.1+vec2(t*.4,-t*.3))*.15; }
      void main(){
        vec3 to=w-cameraPosition; float dist=length(to); vec3 v=-to/dist; vec3 c; float al=1.;
      #ifdef K_CLOUD
        vec2 p=w.xz*.006; p+=vec2(elTime*.004,0.); float a=mn(p)*.5+mn(p*2.3+3.)*.28+mn(p*5.1-elTime*.01)*.15+mn(p*12.)*.07, b=mn((p+elSunDir.xz*.09)*1.)*.5+mn((p+elSunDir.xz*.05)*2.3+3.)*.28+mn((p+elSunDir.xz*.03)*5.1)*.15+.035;
        float lit=clamp(.55+(a-b)*3.2,0.,1.); c=mix(deep,light,lit*.75+a*.35); al=smoothstep(.24,.5,a+.12)*.96;
      #else
        float fade=1./(1.+dist*.008), e=.6, a=wave(w.xz); vec3 n=normalize(vec3((a-wave(w.xz+vec2(e,0)))*3.*fade,1.,(a-wave(w.xz+vec2(0,e)))*3.*fade)); vec3 r=reflect(-v,n);
        vec3 sky=mix(elFogAt(normalize(vec3(r.x,.02,r.z))),elSkyColor,clamp(r.y*1.5,0.,1.)); float fr=pow(1.-max(dot(n,v),0.),4.); c=mix(deep,light,smoothstep(.35,.75,a)*.6); c=mix(c,sky,clamp(fr*.85+.06,0.,.92)); c+=elSunColor*pow(max(dot(r,elSunDir),0.),180.)*1.6; c+=vec3(.8)*smoothstep(.72,.8,wave(w.xz*.6+20.))*.35*fade;
      #endif
        float f=1.-exp(-elFogP.x*elFogP.x*dist*dist*.35); c=mix(c,elFogAt(-v),f*elFogP.z); gl_FragColor=vec4(c,al);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
