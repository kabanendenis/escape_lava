// The map of the island as plain numbers. +z is north, towards the volcano; the player starts in the south and looks north.
export const SEA = 0;
/** Sea bed for wading: a hero is 2.4 tall, so the water ends at the waist. */
export const BED = -1.15;
export const VOLCANO = { x: 4, z: 74, r: 52, h: 52, crater: 9, floor: 40 };

export interface Pad { x: number; z: number; r: number; h: number; soft: number }
export type PortalId = 'tower' | 'slope' | 'arena' | 'flood' | 'dragon';
export interface PortalSite extends Pad { id: PortalId; /** where the arch stands and looks */ px: number; pz: number; yaw: number; color: string; color2: string }
const face = (x: number, z: number, tx = 0, tz = 0): number => Math.atan2(tx - x, tz - z);
const site = (id: PortalId, x: number, z: number, h: number, r: number, color: string, color2: string, o: { tx?: number; tz?: number; soft?: number } = {}): PortalSite =>
  ({ id, x, z, r, h, soft: o.soft ?? 9, px: x, pz: z, yaw: face(x, z, o.tx, o.tz), color, color2 });

export const PORTALS: PortalSite[] = [
  site('flood', -39, -4, 3.2, 8, '#3fd08a', '#d8ff9a'),
  site('tower', -31, 27, 5.5, 8.5, '#ff7a1a', '#ffe08a', { tx: -4, tz: 0 }),
  site('dragon', -6, 43, 15, 7, '#a77bff', '#ffd0f4', { tx: 0, tz: 0, soft: 8 }),
  site('slope', 32, 30, 8.5, 8.5, '#38c8ff', '#eaffff', { tx: 4, tz: 0 }),
  site('arena', 40, -3, 3.2, 9.5, '#ff3b5c', '#ffc2a0'),
];
export const PLAZA: Pad = { x: 0, z: 0, r: 15, h: 2.4, soft: 10 };
export const SHOP: Pad = { x: -17, z: -20, r: 6.5, h: 2.2, soft: 7 };
export const RECORDS: Pad = { x: 17, z: -20, r: 6, h: 2.2, soft: 7 };
export const FIELD: Pad = { x: 40, z: -30, r: 10, h: 1.6, soft: 7 };
/** A ledge by the dragon's portal: where Искра sleeps once she is a friend. */
export const NEST: Pad = { x: 10, z: 45, r: 6, h: 16, soft: 5 };
export const JETTY = { x: 0, z: -44 };
export const TREE = { x: 0, z: 8 };
export const START = { x: 0, z: -15 };
export const PADS: Pad[] = [PLAZA, SHOP, RECORDS, FIELD, NEST, ...PORTALS];

/** Footpaths: polylines, the ground is gently flattened along them. */
export const PATHS: { x: number; z: number }[][] = [
  [{ x: 0, z: -46 }, { x: 0, z: -28 }, { x: 0, z: 0 }],
  [{ x: -39, z: -4 }, { x: -24, z: -5 }, { x: 0, z: 0 }],
  [{ x: 40, z: -3 }, { x: 24, z: -4 }, { x: 0, z: 0 }],
  [{ x: -31, z: 27 }, { x: -20, z: 15 }, { x: 0, z: 0 }],
  [{ x: 32, z: 30 }, { x: 20, z: 16 }, { x: 0, z: 0 }],
  [{ x: 0, z: 0 }, { x: 5, z: 18 }, { x: 14, z: 28 }, { x: 6, z: 35 }, { x: -6, z: 43 }],
  [{ x: -17, z: -20 }, { x: -8, z: -12 }, { x: 0, z: 0 }],
  [{ x: 17, z: -20 }, { x: 8, z: -12 }, { x: 0, z: 0 }],
  [{ x: 17, z: -20 }, { x: 30, z: -26 }, { x: 40, z: -30 }],
];
/** The lava river, from the crater's lip to the sea. */
export const RIVER = [{ x: -3.5, z: 70.5 }, { x: -9, z: 65 }, { x: -20, z: 56 }, { x: -34, z: 47 }, { x: -48, z: 39 }, { x: -62, z: 28 }, { x: -70, z: 24 }];
/** Railway around the plaza, a closed curve. It crosses paths, never portals. */
export const RAIL = [{ x: 0, z: -33 }, { x: 24, z: -31 }, { x: 27, z: -14 }, { x: 25, z: 6 }, { x: 17, z: 19.5 }, { x: -2, z: 24 }, { x: -18, z: 21 }, { x: -25, z: 6 }, { x: -27, z: -14 }, { x: -23, z: -31 }];
