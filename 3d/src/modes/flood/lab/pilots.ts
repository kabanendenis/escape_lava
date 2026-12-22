import { B } from '../../../voxel';
import type { Script } from '../pilot';

/** One way through every level. */
export const WINS: Record<number, Script> = {
  *1(p) {
    yield* p.go(64, 13, 99, 0); yield* p.dig(64, 14, 96); yield* p.dig(64, 13, 96); yield* p.dig(64, 14, 95); yield* p.dig(64, 13, 95);
    yield* p.go(64, 13, 92, 0); for (const z of [90, 89]) for (const x of [63, 64, 65]) for (const y of [11, 12]) yield* p.put(x, y, z, B.cobble);
    yield* p.go(64, 13, 86, 1); yield* p.wait(0.4);
    // Mira: steps into the wall of the cellar.
    yield* p.go(44, 13, 82, 0); for (const [x, y] of [[43, 12], [44, 12], [43, 11]]) yield* p.dig(x, y, 82); yield* p.wait(1.2);
    yield* p.go(84, 13, 72, 2); yield* p.bridge(92, 72, B.planks); yield* p.wait(0.6);
    yield* p.go(66, 34, 27, 2, 60); yield* p.wait(40);
  },
};
