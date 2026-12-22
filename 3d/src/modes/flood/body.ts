// Pictures of people. In a test there is no document and no model: then everybody is a quiet stand-in, and the rules run the same.
import type { Ctx } from '../../core/types';
import { Character, type CharacterOptions } from '../../game/character';

export const HEADLESS = typeof document === 'undefined';
/** Swallows any call, any property: a stand-in for things that only draw. */
export function nothing<T>(): T { const f: unknown = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : f), apply: () => f, construct: () => f as object, set: () => true }); return f as T; }
export const makeBody = (ctx: Ctx, o: CharacterOptions): Character => (HEADLESS ? nothing<Character>() : new Character(ctx, { marker: false, ...o }));
