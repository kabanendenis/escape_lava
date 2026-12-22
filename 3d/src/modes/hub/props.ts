// What stands on the island: woods, rocks, grass, and a small stage around every portal.
import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { Rng } from '../../core/math';
import type { Kit } from '../../game/kit';
import { patchMaterial } from '../../fx/materials';
import { heightAt, noise, pathAt, snowAt, toLine } from './terrain';
import { lamps } from './ground';
import { FIELD, JETTY, NEST, PADS, PLAZA, PORTALS, RAIL, RECORDS, RIVER, SHOP, TREE, VOLCANO } from './layout';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), _l = { d: 0, t: 0 };
const loop = [...RAIL, RAIL[0]];
const free = (x: number, z: number, pad: number, path: number): boolean => {
  if (pathAt(x, z) > path) return false;
  for (const p of PADS) if (Math.hypot(x - p.x, z - p.z) < p.r + pad) return false;
  return toLine(x, z, loop, _l).d > 2.6 && toLine(x, z, RIVER, _l).d > 7.5;
};

function scatter(ctx: Ctx, names: string[], count: number, rng: Rng, spot: (x: number, z: number, h: number) => boolean, o: { min: number; max: number; solid?: number; sink?: number; shadow?: boolean; area?: number }): THREE.InstancedMesh[] {
  const lists = names.map(() => [] as THREE.Matrix4[]);
  for (let i = 0, made = 0; i < count * 14 && made < count; i++) {
    const a = o.area ?? 62, x = rng.range(-a, a), z = rng.range(-52, 100); if (z > 50 && o.solid && Math.hypot(x - VOLCANO.x, z - VOLCANO.z) < 30) continue;
    const h = heightAt(x, z); if (!spot(x, z, h)) continue;
    const k = rng.range(o.min, o.max), slope = Math.hypot(heightAt(x + 1, z) - h, heightAt(x, z + 1) - h); if (slope > 0.75) continue;
    _q.setFromAxisAngle(Y, rng.range(0, 6.28)); _m.compose(_p.set(x, h - (o.sink ?? 0) * k, z), _q, _s.set(k, k * rng.range(0.9, 1.15), k)); lists[made % names.length].push(_m.clone()); made++;
    if (o.solid) ctx.physics.cylinder({ x, y: h + 2.4, z }, o.solid * k, 5, { surface: 'wood', noGrab: true });
  }
  return names.map((n, i) => { const im = ctx.assets.instanced(n, Math.max(1, lists[i].length)); lists[i].forEach((m, j) => im.setMatrixAt(j, m)); im.count = lists[i].length; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.castShadow = o.shadow !== false; ctx.scene.add(im); return im; });
}

/** Lantern posts round the square and along the way to the jetty. */
const POSTS: readonly (readonly [number, number])[] = [[-9.5, -9], [9.5, -9], [-12.5, 3], [12.5, 3], [-3, -24], [3, -24], [-3, -36], [3, -36]];
/** Everything that shines after dark. `dark` 0 = noon, 1 = night. */
export function lights(ctx: Ctx, dark: number): void {
  const { fx } = ctx, warm = '#ffa646', P = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), lamp: THREE.Vector3[] = [], flame: THREE.Vector3[] = [];
  lamps.value.forEach((v) => v.set(0, 0, 1, 0)); let n = 0;
  const pool = (x: number, z: number, r: number, k: number): void => { if (n < lamps.value.length) lamps.value[n++].set(x, z, r, k * dark); };
  for (const [x, z] of POSTS) { const a = Math.atan2(-x, -z), lx = x + Math.sin(a) * 1.28, lz = z + Math.cos(a) * 1.28; lamp.push(P(lx, heightAt(x, z) + 2.5, lz)); pool(lx, lz, 5.2, 1.0); }
  const f = Math.atan2(-SHOP.x, -SHOP.z), sx = SHOP.x + Math.sin(f) * 1.6, sz = SHOP.z + Math.cos(f) * 1.6; pool(sx, sz, 6.5, 1.4);
  for (const p of PORTALS) for (const k of [-1, 1]) flame.push(P(p.x + Math.cos(p.yaw) * k * 4.6 + Math.sin(p.yaw) * 0.8, p.h + 2.35, p.z - Math.sin(p.yaw) * k * 4.6 + Math.cos(p.yaw) * 0.8));
  for (const p of PORTALS) pool(p.x + Math.sin(p.yaw) * 2, p.z + Math.cos(p.yaw) * 2, 7, 0.9);
  if (dark > 0) { fx.glows(lamp, warm, 2.6, { power: 0.75 * dark, twinkle: 0.12, speed: 3 }); fx.glows(lamp, '#ffd08a', 0.7, { power: 1.6 * dark, twinkle: 0.15, speed: 5 }); }
  fx.glows(flame, '#ff8a30', 1.5, { power: 0.5 + 0.7 * dark, twinkle: 0.45, speed: 6 });
  // A garland that winds up the New Year tree.
  const wire: THREE.Vector3[] = [], y0 = heightAt(TREE.x, TREE.z);
  for (let i = 0; i < 84; i++) { const t = i / 84, a = t * Math.PI * 2 * 6.5, tier = 1 - ((t * 3.02) % 1) * 0.28, r = (4.7 * (1 - t) + 0.45) * tier; wire.push(P(TREE.x + Math.sin(a) * r, y0 + 2.1 + t * 8.7, TREE.z + Math.cos(a) * r)); }
  fx.glows(wire, ['#ff4a3d', '#ffc83a', '#4cc8ff', '#5dff8a', '#ff7ae0'], 0.55, { power: 0.9 + 0.7 * dark, twinkle: 0.75, speed: 1.4 });
  fx.glows([P(TREE.x, y0 + 12.1, TREE.z)], '#ffe28a', 2.4, { power: 0.8 + 0.8 * dark, twinkle: 0.2 });
}
/** Leaves right in front of the camera melt away, so a tree never hides the hero. */
function seeThrough(mesh: THREE.InstancedMesh): void {
  const mat = (mesh.material as THREE.Material).clone(), src = mesh.material as THREE.Material, key = src.customProgramCacheKey.bind(src), before = src.onBeforeCompile.bind(src);
  mat.onBeforeCompile = (sh, r) => { before(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { float nd = smoothstep(2.5, 6.5, length(vViewPosition)); vec2 c = floor(mod(gl_FragCoord.xy, 4.)); float b = fract(dot(c, vec2(.25, .5)) + .5 * fract(dot(floor(c * .5), vec2(.5, .25)) * 2.) + dot(c, vec2(.0625, .1875))); if (nd < b * .98 + .01) discard; }`); };
  mat.customProgramCacheKey = () => key() + '|near'; mesh.material = mat;
}

/** One tuft: seven curved blades, dark at the root and light at the tip. */
function tuft(): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], nor: number[] = [], idx: number[] = [], r = new Rng(5), root = new THREE.Color('#3f7a26'), tip = new THREE.Color('#a5d552'), c = new THREE.Color();
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * 6.28 + r.range(-0.3, 0.3), h = r.range(0.34, 0.72), w = r.range(0.045, 0.075), lean = r.range(0.12, 0.34), ox = Math.sin(a) * 0.09, oz = Math.cos(a) * 0.09, base = pos.length / 3;
    for (const [t, k] of [[0, 1], [0.55, 0.8], [1, 0]] as const) for (const side of k ? [-1, 1] : [0]) {
      const out = lean * t * t; pos.push(ox + Math.sin(a) * out + Math.cos(a) * w * side * k, h * t, oz + Math.cos(a) * out - Math.sin(a) * w * side * k);
      c.copy(root).lerp(tip, t * 0.9); col.push(c.r, c.g, c.b); nor.push(Math.sin(a) * 0.25, 0.95, Math.cos(a) * 0.25);
    }
    idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
/** Meadow in patches. It bends in the wind and steps aside for nobody. */
function lawn(ctx: Ctx, rng: Rng, time: { value: number }, count: number): void {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }); patchMaterial(mat, { snow: false });
  const before = mat.onBeforeCompile.bind(mat), key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    before(sh, r); sh.uniforms.windT = time;
    sh.vertexShader = 'uniform float windT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec2 wp = instanceMatrix[3].xz; float w = sin(windT*1.6+wp.x*.31+wp.y*.2)*.7+sin(windT*3.3+wp.x*1.1)*.3; transformed.xz += vec2(w,w*.6)*.3*position.y*position.y; }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
  };
  mat.customProgramCacheKey = () => key() + '|lawn';
  const mesh = new THREE.InstancedMesh(tuft(), mat, count), c = new THREE.Color(); let n = 0;
  for (let i = 0; i < count * 8 && n < count; i++) {
    const x = rng.range(-60, 60), z = rng.range(-52, 74); if (noise(x * 0.13 + 2, z * 0.13) + noise(x * 0.5, z * 0.5) * 0.5 < 0.02) continue;
    const h = heightAt(x, z); if (h < 1.45 || h > 9 || Math.hypot(x - VOLCANO.x, z - VOLCANO.z) < 43 || snowAt(x, z, h) > 0.12 || pathAt(x, z) > 0.03 || toLine(x, z, loop, _l).d < 1.6) continue;
    const k = rng.range(0.75, 1.5); _q.setFromAxisAngle(Y, rng.range(0, 6.28)); _m.compose(_p.set(x, h - 0.03, z), _q, _s.set(k, k * rng.range(0.8, 1.25), k)); mesh.setMatrixAt(n, _m);
    mesh.setColorAt(n++, c.setHSL(0, 0, rng.range(0.8, 1.05)));
  }
  mesh.count = n; mesh.receiveShadow = true; mesh.computeBoundingSphere(); ctx.scene.add(mesh);
}

export function decorate(ctx: Ctx, kit: Kit, wind: { value: number }): void {
  const rng = new Rng(7), detail = ctx.quality.detail, put = (n: string, x: number, z: number, o: Parameters<Kit['put']>[2] & { y?: number; up?: number } = {}): void => kit.put(n, { x, y: (o.y ?? heightAt(x, z)) + (o.up ?? 0), z }, o);

  // Woods and undergrowth.
  const green = (x: number, z: number, h: number): boolean => h > 1.6 && h < 13 && Math.hypot(x - VOLCANO.x, z - VOLCANO.z) > 38 && snowAt(x, z, h) < 0.3 && noise(x * 0.06 + 9, z * 0.06) > -0.25 && free(x, z, 1.5, 0.02);
  const trees = scatter(ctx, ['Tree_1_A', 'Tree_3_A', 'Tree_3_B', 'Tree_7_A', 'Tree_2_C'], 70, rng, (x, z, h) => green(x, z, h) && pathAt(x + 3, z) + pathAt(x - 3, z) + pathAt(x, z + 3) + pathAt(x, z - 3) < 0.1 && toLine(x, z, loop, _l).d > 4.5, { min: 1.05, max: 1.6, solid: 0.35, sink: 0.05 });
  trees.push(...scatter(ctx, ['Tree_4_A', 'Tree_4_B', 'Tree_4_C'], 34, rng, (x, z, h) => h > 3 && h < 24 && snowAt(x, z, h) > 0.35 && free(x, z, 0.5, 0.02) && Math.hypot(x - TREE.x, z - TREE.z) > 16, { min: 1.1, max: 1.8, solid: 0.35, sink: 0.05 }));
  trees.forEach(seeThrough);
  scatter(ctx, ['Bush_3_A', 'Bush_4_A', 'Bush_2_A', 'Bush_1_D'], Math.round(90 * detail), rng, (x, z, h) => h > 1.4 && h < 10 && snowAt(x, z, h) < 0.2 && noise(x * 0.09, z * 0.09 + 4) > 0.05 && free(x, z, -1, 0.01), { min: 1.1, max: 2, sink: 0.08 });
  lawn(ctx, rng, wind, Math.round(5200 * detail));
  scatter(ctx, ['Rock_1_A', 'Rock_3_A', 'Rock_3_F', 'Rock_1_G'], 60, rng, (x, z, h) => h > 0.2 && free(x, z, 0, 0.02), { min: 0.8, max: 2.1, sink: 0.14 });
  scatter(ctx, ['Rock_3_A', 'Rock_3_F'], 40, rng, (x, z, h) => { const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z); return d > 14 && d < 44 && h > 8 && free(x, z, 1, 0.02); }, { min: 2, max: 5, sink: 0.25 });

  // The square: a New Year tree on snow, presents, lanterns, benches.
  put('christmas_tree_decorated', TREE.x, TREE.z, { scale: 3.1, solid: false }); ctx.physics.cylinder({ x: TREE.x, y: 5, z: TREE.z }, 1.5, 8, { surface: 'wood', noGrab: true });
  const kinds = ['present_A_red', 'present_B_blue', 'present_C_green', 'present_D_yellow', 'present_E_red', 'present_F_white', 'present_sphere_A_red', 'present_sphere_B_blue', 'present_A_yellow', 'present_B_green'];
  for (let i = 0; i < 15; i++) { const a = i * 0.63 + 3.4, r = 3.5 + (i % 3) * 0.85; put(kinds[i % kinds.length], TREE.x + Math.sin(a) * r, TREE.z + Math.cos(a) * r, { scale: 1.5 + (i % 4) * 0.22, rot: a * 3 }); }
  put('snowman_B', -6.8, 11, { scale: 1.35, rot: 2.6 }); put('snowman_A', 7, 12, { scale: 1.3, rot: -2.5 }); put('snowball_pile', -5, 5.5, { scale: 2.2 });
  put('gingerbread_house_decorated', 11.5, 10.5, { scale: 3, rot: -2.3 });
  for (const [x, z] of POSTS) put('post_lantern', x, z, { scale: 1.25, rot: Math.atan2(-x, -z), solid: false });
  for (const [x, z] of [[-10.5, -3.5], [10.5, -3.5]]) put('bench_decorated', x, z, { scale: 1.7, rot: Math.atan2(-x, -z) });
  for (const x of [-4, 4]) put('candycane_large', x, -9.5, { scale: 1.35, rot: x < 0 ? 0 : Math.PI, solid: false });
  void PLAZA;

  // Shop: a stall loaded with things.
  const S = SHOP, sy = S.h, sr = Math.atan2(-S.x, -S.z), at = (dx: number, dz: number): [number, number] => [S.x + Math.cos(sr) * dx + Math.sin(sr) * dz, S.z - Math.sin(sr) * dx + Math.cos(sr) * dz];
  const local = (n: string, dx: number, dz: number, o: Parameters<Kit['put']>[2] & { up?: number } = {}): void => { const [x, z] = at(dx, dz); put(n, x, z, { ...o, rot: sr + (o.rot ?? 0), y: sy }); };
  local('building_market_red', 0, -2.6, { scale: 4.6 }); local('table_long_tablecloth_decorated_A', 0, 1.2, { scale: 1.15, rot: Math.PI / 2 });
  local('chest_gold', -4.6, 0.6, { scale: 1.1, rot: 0.5 }); local('coin_stack_large', -4.4, 2.4, { scale: 0.8 }); local('barrel_large_decorated', 4.7, 0, { scale: 0.9 }); local('box_stacked', 4.9, -2.4, {}); local('shield_square_color', 3.3, 1.4, { scale: 1.2, rot: 0.3, solid: false, up: 0.8 });
  local('Gems_Pile_Large', -2.9, 3, { scale: 0.9, solid: false }); local('lantern_decorated', 3.4, 3.2, { scale: 1.2, solid: false });
  // Records: a shrine to glory.
  const R = RECORDS, rr = Math.atan2(-R.x, -R.z), rt = (dx: number, dz: number): [number, number] => [R.x + Math.cos(rr) * dx + Math.sin(rr) * dz, R.z - Math.sin(rr) * dx + Math.cos(rr) * dz];
  for (const [n, dx, dz, k, up] of [['floor_foundation_allsides', 0, -1, 1, 0], ['pillar_decorated', -4, -2, 1, 0], ['pillar_decorated', 4, -2, 1, 0], ['sword_shield_gold', 0, -1.3, 1.5, 1.6], ['banner_triple_yellow', -4, -0.9, 1, 0.4], ['banner_triple_yellow', 4, -0.9, 1, 0.4], ['coin_stack_medium', -2.4, 1.4, 1, 0], ['trunk_large_B', 2.6, 1.2, 1.2, 0]] as const) { const [x, z] = rt(dx, dz); put(n, x, z, { rot: rr, scale: k, up, y: R.h, solid: n.startsWith('banner') || n.startsWith('sword') ? false : true }); }

  // Around the portals.
  for (const p of PORTALS) {
    const c = Math.cos(p.yaw), n = Math.sin(p.yaw), w = (dx: number, dz: number): [number, number] => [p.x + c * dx + n * dz, p.z - n * dx + c * dz];
    const lp = (name: string, dx: number, dz: number, o: Parameters<Kit['put']>[2] & { up?: number } = {}): void => { const [x, z] = w(dx, dz); put(name, x, z, { ...o, rot: p.yaw + (o.rot ?? 0), y: Math.max(p.h, heightAt(x, z)) }); };
    lp('arch', 0, 0, { scale: 1.62, solid: false });
    for (const k of [-1, 1]) { const [x, z] = w(k * 3, 0); ctx.physics.box({ x, y: p.h + 3, z }, { x: 1.2, y: 6, z: 1.3 }, _q.setFromAxisAngle(Y, p.yaw), { surface: 'stone' }); lp('torch_lit', k * 4.6, 0.8, { scale: 1.5, solid: false, up: 0.6 }); }
    if (p.id === 'tower') {
      lp('building_tower_B_red', 0, -6, { scale: 6.4 }); lp('building_tower_base_red', -7.5, -3, { scale: 5 }); lp('wall_broken', 6.6, -2.2, { rot: -0.5 }); lp('wall_scaffold', -6.4, 2.2, { rot: 0.7 });
      lp('chain_full', 4.4, 2.6, { solid: false, scale: 0.8 }); lp('crates_stacked', 6.2, 1.8); lp('banner_thin_red', -4.3, 0.2, { up: 1, solid: false });
    } else if (p.id === 'slope') {
      lp('building_home_B_red', -7.6, -2.2, { scale: 6.4, rot: 0.5 }); lp('snowman_A', 6.6, 2.4, { scale: 1.2, rot: -0.4 }); lp('platform_slope_4x4x4_blue', 7.4, -3.4, { rot: Math.PI, solid: 'hull' }); lp('snowball_pile', 4.8, 4.2, { scale: 2 });
      for (const k of [-1, 1]) lp('flag_B_blue', k * 5.2, 3.4, { scale: 1.6, solid: false }); lp('signage_arrows_right_blue', -4.8, 4.6, { rot: 0.4, solid: false });
    } else if (p.id === 'arena') {
      for (let i = -3; i <= 3; i++) { if (!i) continue; const a = i * 0.42; lp(Math.abs(i) === 2 ? 'wall_arched' : 'wall_archedwindow_open', Math.sin(a) * 11.5, -Math.cos(a) * 11.5 + 8.6, { rot: -a }); }
      for (const k of [-1, 1]) { lp('banner_patternA_red', k * 4.4, 0.5, { solid: false, up: 0.6 }); lp('pillar_decorated', k * 7.6, 3.4); } lp('building_barracks_red', -10.5, -1.5, { scale: 5, rot: 1 });
    } else if (p.id === 'flood') {
      // A corner of the block world has leaked through.
      const B = 1, col = (x: number, z: number, list: string[]): void => list.forEach((b, i) => lp(b, x, z, { up: B + i * 2 }));
      col(-6, -2, ['stone', 'dirt', 'dirt_with_grass']); col(-6, -4, ['stone_dark', 'stone_with_gold', 'dirt', 'dirt_with_grass']); col(-4, -4, ['stone', 'dirt_with_grass']); col(-8, -2, ['dirt_with_grass']); col(-8, -4, ['stone', 'dirt_with_grass']); col(-6, 0, ['sand_A']);
      col(6, -2, ['bricks_A', 'bricks_A', 'glass']); col(6, -4, ['wood', 'wood', 'wood']); col(8, -4, ['bricks_A', 'glass']); col(8, -2, ['stone_with_copper']); col(4, -4, ['water']); col(6, 0.2, ['crate']); lp('tree', -8, -4, { up: 5 }); lp('dynamite', 8, 0.4, { up: 1 }); lp('chest', -8, 0.4, { up: 1 });
    } else {
      for (const [b, dx, dz, k, r] of [['ribcage', 5, 1.4, 4, 0.4], ['bone_A', -5, 2.4, 3, 1], ['skull', 6.6, 3.6, 1.6, -0.6], ['bone_B', 4, 4, 3, 2]] as const) lp(b, dx, dz, { scale: k, rot: r, up: b === 'ribcage' ? 1.4 : 0.2, solid: false });
      lp('coin_stack_large', -5.6, -1, { scale: 1.3 }); lp('Gems_Pile_Large', -4.4, 0.8, { scale: 1.2, solid: false }); lp('chest_gold', -6.8, 1.2, { scale: 1.1, rot: 0.6 }); lp('Rock_3_A', 7, -2, { scale: 5, solid: 'hull' }); lp('Rock_3_F', -7.4, -3, { scale: 5, solid: 'hull' });
    }
  }
  // The nest: a ring of rocks, open towards the square and the portal, with a dragon's savings in the corners.
  for (let i = 0; i < 9; i++) { const a = -0.62 + i * 0.44, x = NEST.x + Math.sin(a) * 6.6, z = NEST.z + Math.cos(a) * 6.6; put(i % 2 ? 'Rock_3_F' : 'Rock_3_A', x, z, { scale: 2.6 + (i % 3) * 0.5, rot: i * 1.9, y: Math.max(NEST.h, heightAt(x, z)) - 0.3, solid: 'hull' }); }
  for (const [n, a, k] of [['coin_stack_large', -0.3, 1.2], ['Gems_Pile_Large', 0.5, 1.1], ['coin_stack_medium', 1.5, 1.3], ['chest_gold', 2.2, 1]] as const) put(n, NEST.x + Math.sin(a) * 5, NEST.z + Math.cos(a) * 5, { scale: k, rot: a + Math.PI, y: NEST.h, solid: false });
  // Football pitch: two gates and a line of flags.
  const F = FIELD;
  for (const k of [-1, 1]) { put('flag_A_red', F.x + k * 8.4, F.z - 5.5, { scale: 1.2, solid: false }); put('flag_A_red', F.x + k * 8.4, F.z + 5.5, { scale: 1.2, solid: false }); }
  // Jetty into the sea with a chest at its end.
  for (let i = 0; i < 6; i++) kit.put('floor_wood_4x4', { x: JETTY.x, y: 0.95, z: JETTY.z - 4 * i }, { surface: 'wood' });
  for (let i = 0; i < 6; i += 2) for (const k of [-1, 1]) kit.put('strut_vertical', { x: JETTY.x + k * 1.8, y: -1.4, z: JETTY.z - 4 * i }, { solid: false });
  kit.put('barrel_small_stack', { x: -1.2, y: 1.1, z: JETTY.z - 20.5 }, {}); kit.put('keg_decorated', { x: 1.1, y: 1.1, z: JETTY.z - 8 }, { scale: 0.55, rot: 1.57 });
}
