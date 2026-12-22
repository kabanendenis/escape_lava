// What a hand can hold. Blocks keep their own id; everything thrown or switched has an id above 255.
import { B, blockName } from '../../voxel';
import { s } from './strings';

export const ICE = 300, LAVA = 301, BOOM = 302, SNOWBALL = 303, METEOR = 304;
export interface Slot { id: number; /** Infinity = never runs out. */ n: number }
export const slot = (id: number, n = Infinity): Slot => ({ id, n });
export const isBlock = (id: number): boolean => id > 0 && id < 256;
export const itemName = (id: number): string => id === ICE ? s('iceBomb') : id === LAVA ? s('lavaBucket') : id === BOOM ? s('detonator') : id === SNOWBALL ? s('snowball') : blockName(id);
/** The palette of free building, in the order a child looks for things. */
export const PALETTE: readonly number[] = [
  B.grass, B.dirt, B.stone, B.cobble, B.stone_bricks, B.mossy_bricks, B.basalt, B.basalt_bricks, B.plaster, B.roof, B.planks, B.planks_dark, B.log, B.pine_log, B.glass, B.gold_block, B.crystal, B.lantern, B.torch, B.ladder_px,
  B.wool_white, B.wool_red, B.wool_orange, B.wool_yellow, B.wool_green, B.wool_teal, B.wool_blue, B.wool_black, B.leaves, B.leaves_pine, B.leaves_cherry, B.gift, B.target, B.sand, B.gravel, B.snow, B.ice, B.sponge, B.obsidian, B.magma, B.gold_ore, B.crystal_ore,
  B.tall_grass, B.fern, B.flower_red, B.flower_yellow, B.flower_blue, B.mushroom, B.water, B.tnt, LAVA, ICE, BOOM,
];
