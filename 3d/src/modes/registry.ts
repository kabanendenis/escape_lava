// Modes are loaded on demand: a mode that does not compile or crash never takes the others with it.
import type { GameMode, ModeId } from '../core/types';
const files = import.meta.glob<{ create(): GameMode }>('./*/index.ts');
export const hasMode = (id: ModeId): boolean => `./${id}/index.ts` in files;
export async function loadMode(id: ModeId): Promise<GameMode> {
  const f = files[`./${id}/index.ts`];
  if (!f) throw new Error(`Mode "${id}" is not built yet`);
  return (await f()).create();
}
