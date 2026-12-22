// The block table. Pure data: used by the main thread, every worker and the tests.
// A block is one byte in the world array. Everything hot is also exported as a flat typed array.

/** Texture array layers, in order. The painter in textures.ts has one recipe per name. */
export const LAYERS = [
  'stone', 'basalt_top', 'basalt_side', 'magma', 'dirt', 'grass_top', 'grass_side', 'sand', 'gravel', 'snow', 'snow_side', 'ice',
  'obsidian', 'bedrock', 'log_side', 'log_top', 'pine_log_side', 'pine_log_top', 'planks', 'planks_dark', 'leaves', 'leaves_pine', 'leaves_cherry',
  'cobble', 'stone_bricks', 'mossy_bricks', 'basalt_bricks', 'glass', 'gold_ore', 'crystal_ore', 'gold_block', 'crystal',
  'wool_white', 'wool_red', 'wool_orange', 'wool_yellow', 'wool_green', 'wool_teal', 'wool_blue', 'wool_black',
  'tnt_side', 'tnt_top', 'sponge', 'torch', 'ladder', 'ash', 'scorched', 'charred', 'water', 'roof', 'lantern', 'lantern_top',
  'gift_side', 'gift_top', 'tall_grass', 'flower_red', 'flower_yellow', 'flower_blue', 'fern', 'mushroom', 'sprout_snow', 'plaster', 'target',
] as const;
export type LayerName = (typeof LAYERS)[number];
export const layerIndex = (n: LayerName): number => LAYERS.indexOf(n);

/** How the fragment shader treats a layer. */
export const KIND = { plain: 0, metal: 1, glow: 2, cold: 3, leaf: 4, grass: 5, crystal: 6, water: 7, glass: 8, ember: 9 } as const;
/** x: random rotation per block (natural materials), y: shader kind, z: wind sway, w: per-block brightness variation. */
export const LAYER_PROPS: Partial<Record<LayerName, [number, number, number, number]>> = {
  stone: [1, 0, 0, 0.1], basalt_top: [1, 0, 0, 0.1], basalt_side: [0, 0, 0, 0.1], magma: [1, KIND.glow, 0, 0.05], dirt: [1, 0, 0, 0.1],
  grass_top: [1, KIND.grass, 0, 0.05], grass_side: [0, KIND.grass, 0, 0.05], sand: [1, 0, 0, 0.05], gravel: [1, 0, 0, 0.08], snow: [1, KIND.cold, 0, 0.02],
  snow_side: [0, KIND.cold, 0, 0.03], ice: [1, KIND.cold, 0, 0.05], obsidian: [1, KIND.cold, 0, 0.08], bedrock: [1, 0, 0, 0.1],
  leaves: [0, KIND.leaf, 1, 0.16], leaves_pine: [0, KIND.leaf, 0.6, 0.14], leaves_cherry: [0, KIND.leaf, 1, 0.12],
  gold_ore: [1, KIND.metal, 0, 0.06], crystal_ore: [1, KIND.crystal, 0, 0.06], gold_block: [0, KIND.metal, 0, 0.02], crystal: [0, KIND.crystal, 0, 0.1],
  torch: [0, KIND.glow, 0, 0], lantern: [0, KIND.glow, 0, 0], lantern_top: [0, KIND.glow, 0, 0], scorched: [1, KIND.ember, 0, 0.08], charred: [0, KIND.ember, 0, 0.1],
  water: [0, KIND.water, 0, 0], glass: [0, KIND.glass, 0, 0], ash: [1, 0, 0, 0.06], cobble: [0, 0, 0, 0.08], stone_bricks: [0, 0, 0, 0.09], mossy_bricks: [0, 0, 0, 0.09],
  basalt_bricks: [0, 0, 0, 0.08], planks: [0, 0, 0, 0.07], planks_dark: [0, 0, 0, 0.07],
  tall_grass: [0, KIND.leaf, 1, 0.12], fern: [0, KIND.leaf, 1, 0.12], flower_red: [0, KIND.leaf, 1, 0.05], flower_yellow: [0, KIND.leaf, 1, 0.05],
  flower_blue: [0, KIND.leaf, 1, 0.05], sprout_snow: [0, KIND.leaf, 0.6, 0.05], mushroom: [0, KIND.leaf, 0, 0.05],
};

export const SHAPE = { none: 0, cube: 1, cross: 2, torch: 3, ladder: 4, water: 5 } as const;
export const PASS = { opaque: 0, cutout: 1, translucent: 2 } as const;
export type BlockSound = 'stone' | 'wood' | 'sand' | 'grass' | 'glass' | 'wool' | 'snow' | 'leaves' | 'metal';

/** What lava does to a block it touches. */
export type LavaReaction =
  | 'none'      // stands forever
  | 'melt'      // disappears after `melt` seconds
  | 'bake'      // natural ground: turns into scorched ground; when the player placed it, it melts instead
  | 'burn'      // catches fire, chars, turns to ash
  | 'freeze'    // cold: turns into obsidian and eats the lava next to it
  | 'soak';     // sponge: drinks lava, then crumbles
export interface BlockDef {
  id: number; name: string;
  shape: number; pass: number;
  /** Texture layers: +y, sides, -y. */
  top: number; side: number; bottom: number;
  /** Stops a body. */
  solid: boolean;
  /** Hides the faces of its neighbours and stops light. */
  opaque: boolean;
  /** Seconds to dig by hand. Infinity: cannot be dug. */
  hardness: number;
  /** 0..1, 1 survives every explosion. */
  blast: number;
  reaction: LavaReaction; melt: number;
  /** Sand, gravel, ash. */
  falls: boolean;
  climb: boolean;
  /** Light it gives, 0..255: warm (fire), cool (crystal), torch (yellow). */
  warm: number; cool: number; torch: number;
  /** Colours of its crumbs, sRGB hex. */
  colors: readonly [number, number];
  sound: BlockSound;
}
type Opt = Partial<Omit<BlockDef, 'id' | 'name' | 'top' | 'side' | 'bottom' | 'shape'>> & { tex: LayerName | [LayerName, LayerName, LayerName]; shape?: keyof typeof SHAPE };

export const DEFS: BlockDef[] = [];
const def = (name: string, o: Opt): number => {
  const [t, s, b] = Array.isArray(o.tex) ? o.tex : [o.tex, o.tex, o.tex];
  const shape = SHAPE[o.shape ?? 'cube'], cube = shape === SHAPE.cube;
  const id = DEFS.length;
  DEFS.push({
    id, name, shape, pass: o.pass ?? (cube ? PASS.opaque : shape === SHAPE.water ? PASS.translucent : PASS.cutout),
    top: layerIndex(t), side: layerIndex(s), bottom: layerIndex(b),
    solid: o.solid ?? cube, opaque: o.opaque ?? (cube && (o.pass ?? 0) === PASS.opaque),
    hardness: o.hardness ?? 0.8, blast: o.blast ?? 0.2, reaction: o.reaction ?? 'melt', melt: o.melt ?? 30, falls: o.falls ?? false, climb: o.climb ?? false,
    warm: o.warm ?? 0, cool: o.cool ?? 0, torch: o.torch ?? 0, colors: o.colors ?? [0x888888, 0x666666], sound: o.sound ?? 'stone',
  });
  return id;
};
DEFS.push({ id: 0, name: 'air', shape: 0, pass: 0, top: 0, side: 0, bottom: 0, solid: false, opaque: false, hardness: 0, blast: 1, reaction: 'none', melt: 0, falls: false, climb: false, warm: 0, cool: 0, torch: 0, colors: [0, 0], sound: 'stone' });

const plant = { shape: 'cross', hardness: 0.05, blast: 0, reaction: 'burn', melt: 0.3, sound: 'leaves' } as const;
const wool = (tex: LayerName, a: number, b: number): Opt => ({ tex, hardness: 0.4, blast: 0.1, reaction: 'burn', melt: 1.5, colors: [a, b], sound: 'wool' });
const torch = { shape: 'torch', tex: 'torch', hardness: 0.05, blast: 0, reaction: 'burn', melt: 0.3, torch: 238, colors: [0xffb347, 0x7a5230], sound: 'wood' } as const;
const ladder = { shape: 'ladder', tex: 'ladder', hardness: 0.3, blast: 0, reaction: 'burn', melt: 1, climb: true, colors: [0xb58450, 0x7d5630], sound: 'wood' } as const;

/** Block ids by name: `B.grass`. */
export const B = {
  air: 0,
  bedrock: def('bedrock', { tex: 'bedrock', hardness: Infinity, blast: 1, reaction: 'none', colors: [0x2b2a2c, 0x1b1a1c] }),
  stone: def('stone', { tex: 'stone', hardness: 1.1, blast: 0.45, reaction: 'bake', melt: 45, colors: [0x8d8880, 0x6b665f] }),
  basalt: def('basalt', { tex: ['basalt_top', 'basalt_side', 'basalt_top'], hardness: 1.3, blast: 0.55, reaction: 'bake', melt: 75, colors: [0x4a474a, 0x2e2c30] }),
  magma: def('magma', { tex: 'magma', hardness: 1, blast: 0.5, reaction: 'none', warm: 150, colors: [0xff6a1a, 0x2e2628] }),
  dirt: def('dirt', { tex: 'dirt', hardness: 0.45, blast: 0.12, reaction: 'bake', melt: 9, colors: [0x8a5a3a, 0x64402a], sound: 'sand' }),
  grass: def('grass', { tex: ['grass_top', 'grass_side', 'dirt'], hardness: 0.5, blast: 0.12, reaction: 'bake', melt: 9, colors: [0x74b03a, 0x7a5236], sound: 'grass' }),
  sand: def('sand', { tex: 'sand', hardness: 0.4, blast: 0.08, reaction: 'bake', melt: 4, falls: true, colors: [0xe9cf96, 0xcdaa6c], sound: 'sand' }),
  gravel: def('gravel', { tex: 'gravel', hardness: 0.5, blast: 0.1, reaction: 'bake', melt: 7, falls: true, colors: [0x8b8480, 0x5f5a58], sound: 'sand' }),
  snow: def('snow', { tex: 'snow', hardness: 0.3, blast: 0.05, reaction: 'freeze', melt: 1.2, colors: [0xf4f9ff, 0xcfe0f2], sound: 'snow' }),
  snowy_dirt: def('snowy_dirt', { tex: ['snow', 'snow_side', 'dirt'], hardness: 0.5, blast: 0.12, reaction: 'bake', melt: 9, colors: [0xf4f9ff, 0x7a5236], sound: 'snow' }),
  ice: def('ice', { tex: 'ice', hardness: 0.6, blast: 0.2, reaction: 'freeze', melt: 2.5, colors: [0xbfeaff, 0x7fc4ea], sound: 'glass' }),
  obsidian: def('obsidian', { tex: 'obsidian', hardness: 4, blast: 1, reaction: 'none', colors: [0x23323a, 0x0c1216], sound: 'glass' }),
  log: def('log', { tex: ['log_top', 'log_side', 'log_top'], hardness: 0.8, blast: 0.2, reaction: 'burn', melt: 6, colors: [0x7d5a3a, 0xc99b62], sound: 'wood' }),
  pine_log: def('pine_log', { tex: ['pine_log_top', 'pine_log_side', 'pine_log_top'], hardness: 0.8, blast: 0.2, reaction: 'burn', melt: 6, colors: [0x5a4030, 0xb08050], sound: 'wood' }),
  planks: def('planks', { tex: 'planks', hardness: 0.7, blast: 0.15, reaction: 'burn', melt: 3, colors: [0xd09a5a, 0xa8743c], sound: 'wood' }),
  planks_dark: def('planks_dark', { tex: 'planks_dark', hardness: 0.7, blast: 0.15, reaction: 'burn', melt: 3, colors: [0x7c5236, 0x583722], sound: 'wood' }),
  leaves: def('leaves', { tex: 'leaves', pass: PASS.cutout, hardness: 0.15, blast: 0.02, reaction: 'burn', melt: 0.8, colors: [0x6fae3a, 0x3d7a2a], sound: 'leaves' }),
  leaves_pine: def('leaves_pine', { tex: 'leaves_pine', pass: PASS.cutout, hardness: 0.15, blast: 0.02, reaction: 'burn', melt: 0.8, colors: [0x2f7a58, 0x1d5240], sound: 'leaves' }),
  leaves_cherry: def('leaves_cherry', { tex: 'leaves_cherry', pass: PASS.cutout, hardness: 0.15, blast: 0.02, reaction: 'burn', melt: 0.8, colors: [0xffc0cf, 0xf08aa4], sound: 'leaves' }),
  cobble: def('cobble', { tex: 'cobble', hardness: 1, blast: 0.4, reaction: 'melt', melt: 50, colors: [0x918b84, 0x635e59] }),
  stone_bricks: def('stone_bricks', { tex: 'stone_bricks', hardness: 1.2, blast: 0.5, reaction: 'melt', melt: 60, colors: [0x9a958c, 0x6e6962] }),
  mossy_bricks: def('mossy_bricks', { tex: 'mossy_bricks', hardness: 1.2, blast: 0.5, reaction: 'melt', melt: 60, colors: [0x7d8c5c, 0x6e6962] }),
  basalt_bricks: def('basalt_bricks', { tex: 'basalt_bricks', hardness: 1.5, blast: 0.6, reaction: 'melt', melt: 95, colors: [0x524e52, 0x302e33] }),
  glass: def('glass', { tex: 'glass', pass: PASS.translucent, hardness: 0.25, blast: 0, reaction: 'melt', melt: 6, colors: [0xdff6ff, 0xa9d8ea], sound: 'glass' }),
  gold_ore: def('gold_ore', { tex: 'gold_ore', hardness: 1.4, blast: 0.45, reaction: 'bake', melt: 45, colors: [0xffc93a, 0x7b756d], sound: 'metal' }),
  crystal_ore: def('crystal_ore', { tex: 'crystal_ore', hardness: 1.5, blast: 0.5, reaction: 'bake', melt: 60, cool: 120, colors: [0x54f0dc, 0x3a383c], sound: 'glass' }),
  gold_block: def('gold_block', { tex: 'gold_block', hardness: 1.4, blast: 0.5, reaction: 'melt', melt: 25, colors: [0xffd24a, 0xd9971a], sound: 'metal' }),
  crystal: def('crystal', { tex: 'crystal', hardness: 0.8, blast: 0.3, reaction: 'melt', melt: 40, cool: 235, colors: [0x7ffbe8, 0x24b8ae], sound: 'glass' }),
  wool_white: def('wool_white', wool('wool_white', 0xf3efe6, 0xd5cfc2)),
  wool_red: def('wool_red', wool('wool_red', 0xd8392c, 0xa12319)),
  wool_orange: def('wool_orange', wool('wool_orange', 0xf08a24, 0xc0650f)),
  wool_yellow: def('wool_yellow', wool('wool_yellow', 0xf6cd3b, 0xcf9f16)),
  wool_green: def('wool_green', wool('wool_green', 0x5ea63a, 0x3c7a22)),
  wool_teal: def('wool_teal', wool('wool_teal', 0x22b3a4, 0x138075)),
  wool_blue: def('wool_blue', wool('wool_blue', 0x3a78cf, 0x21529b)),
  wool_black: def('wool_black', wool('wool_black', 0x3b3a40, 0x232227)),
  tnt: def('tnt', { tex: ['tnt_top', 'tnt_side', 'tnt_top'], hardness: 0.15, blast: 0, reaction: 'none', colors: [0xe0402c, 0xf4ead6], sound: 'wood' }),
  sponge: def('sponge', { tex: 'sponge', hardness: 0.3, blast: 0.05, reaction: 'soak', melt: 0.3, colors: [0xf2d04c, 0xc89a24], sound: 'wool' }),
  torch: def('torch', { ...torch }),
  /** Torches on a wall; the letter is where the wall is. */
  torch_px: def('torch_px', { ...torch }), torch_nx: def('torch_nx', { ...torch }), torch_pz: def('torch_pz', { ...torch }), torch_nz: def('torch_nz', { ...torch }),
  /** Ladders; the letter is where the wall is. */
  ladder_px: def('ladder_px', { ...ladder }), ladder_nx: def('ladder_nx', { ...ladder }), ladder_pz: def('ladder_pz', { ...ladder }), ladder_nz: def('ladder_nz', { ...ladder }),
  ash: def('ash', { tex: 'ash', hardness: 0.1, blast: 0, reaction: 'melt', melt: 0.4, falls: true, colors: [0xa8a29c, 0x6f6a66], sound: 'sand' }),
  scorched: def('scorched', { tex: 'scorched', hardness: 0.7, blast: 0.25, reaction: 'none', colors: [0x3a3230, 0x211c1c] }),
  charred: def('charred', { tex: 'charred', hardness: 0.1, blast: 0, reaction: 'none', warm: 190, colors: [0xff7a22, 0x241c1a], sound: 'wood' }),
  water: def('water', { tex: 'water', shape: 'water', hardness: Infinity, blast: 0.3, reaction: 'freeze', melt: 0.5, colors: [0x5fd0d8, 0x2f8fb0] }),
  roof: def('roof', { tex: 'roof', hardness: 0.9, blast: 0.3, reaction: 'melt', melt: 30, colors: [0xc65a36, 0x8e3a22] }),
  lantern: def('lantern', { tex: ['lantern_top', 'lantern', 'lantern_top'], hardness: 0.4, blast: 0.1, reaction: 'melt', melt: 15, torch: 255, colors: [0xffdc8a, 0x5a4632], sound: 'glass' }),
  gift: def('gift', { tex: ['gift_top', 'gift_side', 'gift_side'], hardness: 0.2, blast: 0, reaction: 'burn', melt: 2, colors: [0xd63b34, 0xffd766], sound: 'wool' }),
  plaster: def('plaster', { tex: 'plaster', hardness: 0.7, blast: 0.25, reaction: 'melt', melt: 20, colors: [0xf0e4cc, 0xd0bfa0] }),
  tall_grass: def('tall_grass', { ...plant, tex: 'tall_grass', colors: [0x7dbb3f, 0x4c8a2c] }),
  fern: def('fern', { ...plant, tex: 'fern', colors: [0x4f9a4a, 0x2f6e3a] }),
  flower_red: def('flower_red', { ...plant, tex: 'flower_red', colors: [0xe8402f, 0x4c8a2c] }),
  flower_yellow: def('flower_yellow', { ...plant, tex: 'flower_yellow', colors: [0xffd23a, 0x4c8a2c] }),
  flower_blue: def('flower_blue', { ...plant, tex: 'flower_blue', colors: [0x5aa0f0, 0x4c8a2c] }),
  mushroom: def('mushroom', { ...plant, tex: 'mushroom', cool: 60, colors: [0x5ce0d0, 0xe8e0d0] }),
  sprout_snow: def('sprout_snow', { ...plant, tex: 'sprout_snow', colors: [0xe8f2fa, 0x4a7a5a] }),
  /** Practice target, also a goal marker. */
  target: def('target', { tex: 'target', hardness: 0.6, blast: 0.2, reaction: 'burn', melt: 3, colors: [0xf3efe6, 0xd8392c], sound: 'wool' }),
};
export type BlockName = keyof typeof B;

const table = <T extends Uint8Array | Float32Array>(a: T, f: (d: BlockDef) => number): T => { for (const d of DEFS) a[d.id] = f(d); return a; };
export const SOLID = table(new Uint8Array(256), (d) => +d.solid);
export const OPAQUE = table(new Uint8Array(256), (d) => +d.opaque);
export const SHAPES = table(new Uint8Array(256), (d) => d.shape);
export const PASSES = table(new Uint8Array(256), (d) => d.pass);
export const FALLS = table(new Uint8Array(256), (d) => +d.falls);
export const HARDNESS = table(new Float32Array(256), (d) => d.hardness);
export const WARM = table(new Uint8Array(256), (d) => d.warm);
export const COOL = table(new Uint8Array(256), (d) => d.cool);
export const TORCH = table(new Uint8Array(256), (d) => d.torch);
/** Lava may enter: air, plants, torches, ladders. Water reacts first. */
export const FLOODABLE = table(new Uint8Array(256), (d) => +(!d.solid && d.id !== B.water));
/** Layer per face, 6 per block: +x -x +y -y +z -z. */
export const FACE_LAYER = new Uint8Array(256 * 6);
for (const d of DEFS) FACE_LAYER.set([d.side, d.side, d.top, d.bottom, d.side, d.side], d.id * 6);
export const REACTIONS = { none: 0, melt: 1, bake: 2, burn: 3, freeze: 4, soak: 5 } as const;
export const REACTION = table(new Uint8Array(256), (d) => REACTIONS[d.reaction]);
export const MELT = table(new Float32Array(256), (d) => d.melt);
export const isTorch = (id: number): boolean => id >= B.torch && id <= B.torch_nz;
export const isLadder = (id: number): boolean => id >= B.ladder_px && id <= B.ladder_nz;
