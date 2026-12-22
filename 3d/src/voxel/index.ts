// Public face of the block world. Modes import from here only.
export { VoxelWorld, type VoxelOptions, type VoxelCallbacks, type VoxelStats } from './world';
export { B, DEFS, FALLS, HARDNESS, SOLID, isLadder, isTorch, type BlockDef, type BlockName } from './blocks';
export { blockName } from './strings';
export { blockGeometry } from './cursor';
export { crumbColor } from './entities';
export { newMoveResult, newRayHit, type MoveResult, type RayHit, type Vec } from './physics';
export type { StampName } from './stamps';
export type { TerrainOptions, TerrainResult, ThemeName } from './terrain';
export { boxBlocked, solidAt } from './physics';
