import * as THREE from 'three';
import type { Ctx, GameMode, ModeSetup } from '../../core/types';
import { Rng } from '../../core/math';
import { Kit } from '../../game/kit';
import { Combat } from '../../game/combat';
import { Ring } from './arenas/ring';
import { Ship } from './arenas/ship';
import { Frost } from './arenas/frost';
import { Gears } from './arenas/gears';
import type { Arena } from './arenas/base';
class A implements GameMode { id='arena' as const; ar!: Arena; cam=new THREE.PerspectiveCamera(60,1,0.1,900); a=0; ctx!: Ctx;
 async init(ctx: Ctx, s: ModeSetup, p:(n:number)=>void){ this.ctx=ctx; const K={ring:Ring,ship:Ship,frost:Frost,gears:Gears}[String(s.arena??'ring') as 'ring']; await ctx.assets.load(K.packs,p); 0; const kit=new Kit(ctx), combat=new Combat(ctx); this.ar=new K({ctx,kit,combat,rng:new Rng(1),crowd:4,level:3}); ctx.fx.environment(this.ar.env as never, (this.ar as unknown as {sky?:object}).sky as never); this.ar.build(); this.ar.reset(); ctx.engine.setViews([this.cam]); }
 start(){} fixedUpdate(dt:number){ this.ar.step(dt,true); }
 update(dt:number){ this.ar.draw(dt); this.cam.position.set(0,9,17); this.cam.lookAt(0,1,0); this.ctx.fx.followShadow(new THREE.Vector3()); }
 dispose(){ this.ar.dispose(); } debugState(){ return { t:this.ar.t }; } }
export const create=():GameMode=>new A();
