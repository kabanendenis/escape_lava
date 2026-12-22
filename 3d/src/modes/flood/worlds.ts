// Saved worlds of free building. IndexedDB, two copies of every world written in turn, so that a crash in the middle of
// writing can never take more than the last few seconds. A small journal in localStorage covers the moment when the tab
// is closed. Blocks are stored with their names: a later version of the game may number them differently.
import { DEFS } from '../../voxel/blocks';
import type { Dims } from '../../voxel/grid';

export interface WorldMeta { id: string; n: number; look: string; made: number; saved: number; rev: number; thumb: string; night: boolean }
export interface WorldBody { rev: number; dims: Dims; sea: number; blocks: Uint8Array; placed: Uint8Array; lava: Uint8Array; pos: [number, number, number]; yaw: number; slots: number[]; fly: boolean }
interface Stored { key: string; rev: number; dims: Dims; sea: number; names: string[]; sums: number[]; blocks: ArrayBuffer; placed: ArrayBuffer; lava: ArrayBuffer; pos: [number, number, number]; yaw: number; slots: string[]; fly: boolean }
export const MAX_WORLDS = 6;
const DB = 'escape-lava-worlds', JOURNAL = 'flood.journal', LAST = 'flood.world';

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (db ??= new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('body', { keyPath: 'key' }); }; r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null; }; ok(r.result); }; r.onerror = () => { db = null; no(r.error ?? new Error('indexedDB')); }; }));
}
const want = <T>(r: IDBRequest<T>): Promise<T> => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error ?? new Error('indexedDB')); });
const through = async (b: Uint8Array | ArrayBuffer, s: CompressionStream | DecompressionStream): Promise<ArrayBuffer> => new Response(new Blob([b as BlobPart]).stream().pipeThrough(s as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer();
const pack = (b: Uint8Array): Promise<ArrayBuffer> => through(b, new CompressionStream('gzip'));
const unpack = async (b: ArrayBuffer): Promise<Uint8Array> => new Uint8Array(await through(b, new DecompressionStream('gzip')));
const sum = (b: Uint8Array): number => { let s = 7; for (let i = 0; i < b.length; i++) s = (Math.imul(s, 31) + b[i]) | 0; return s; };

/** Writes that are under way; loading waits for them. */
let busy: Promise<unknown> = Promise.resolve();
export const settled = (): Promise<unknown> => busy;

export async function listWorlds(): Promise<WorldMeta[]> { await busy; const d = await open(), l = await want(d.transaction('meta').objectStore('meta').getAll() as IDBRequest<WorldMeta[]>); return l.sort((a, b) => b.saved - a.saved); }
export function saveWorld(meta: WorldMeta, body: WorldBody): Promise<void> {
  const job = busy.catch(() => {}).then(async () => {
    const [blocks, placed, lava] = await Promise.all([pack(body.blocks), pack(body.placed), pack(body.lava)]);
    const s: Stored = { key: `${meta.id}:${body.rev & 1}`, rev: body.rev, dims: body.dims, sea: body.sea, names: DEFS.map((d) => d.name), sums: [sum(body.blocks), sum(body.placed), sum(body.lava)], blocks, placed, lava, pos: body.pos, yaw: body.yaw, slots: body.slots.map((i) => (i < 256 ? DEFS[i].name : `#${i}`)), fly: body.fly };
    const t = (await open()).transaction(['meta', 'body'], 'readwrite'); t.objectStore('body').put(s); t.objectStore('meta').put(meta);
    await new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onabort = t.onerror = () => no(t.error ?? new Error('indexedDB')); });
    const j = readJournal(); if (j && j.id === meta.id && j.rev < body.rev) localStorage.removeItem(JOURNAL);
  }); busy = job.catch(() => {}); return job;
}
export async function loadWorld(id: string): Promise<{ meta: WorldMeta; body: WorldBody; /** The journal was needed: save soon. */ late: boolean } | null> {
  await busy; const d = await open(), t = d.transaction(['meta', 'body']), [meta, a, b] = await Promise.all([want(t.objectStore('meta').get(id) as IDBRequest<WorldMeta | undefined>), want(t.objectStore('body').get(`${id}:0`) as IDBRequest<Stored | undefined>), want(t.objectStore('body').get(`${id}:1`) as IDBRequest<Stored | undefined>)]);
  const list = [a, b].filter((q): q is Stored => !!q).sort((p, q) => q.rev - p.rev); if (!meta) return null;
  for (const q of list) try {
    const [blocks, placed, lava] = await Promise.all([unpack(q.blocks), unpack(q.placed), unpack(q.lava)]); if (blocks.length !== q.dims.w * q.dims.h * q.dims.d || sum(blocks) !== q.sums[0] || sum(placed) !== q.sums[1] || sum(lava) !== q.sums[2]) continue;
    const map = q.names.map((n) => { const k = DEFS.findIndex((x) => x.name === n); return k < 0 ? STONE() : k; }); if (map.some((k, i) => k !== i) || q.names.length !== DEFS.length) for (let i = 0; i < blocks.length; i++) blocks[i] = map[blocks[i]] ?? 0;
    const j = readJournal(); if (j && j.id === id && j.rev === q.rev) for (let i = 0; i + 2 < j.e.length; i += 3) { blocks[j.e[i]] = j.e[i + 1]; placed[j.e[i]] = j.e[i + 2]; }
    return { meta, late: !!j && j.id === id && j.rev === q.rev, body: { rev: q.rev, dims: q.dims, sea: q.sea, blocks, placed, lava, pos: j?.id === id && j.rev === q.rev ? j.pos : q.pos, yaw: q.yaw, slots: q.slots.map((n) => (n[0] === '#' ? Number(n.slice(1)) : DEFS.findIndex((x) => x.name === n))).filter((k) => k > 0), fly: q.fly } };
  } catch { /* the other copy */ }
  return null;
}
const STONE = (): number => DEFS.findIndex((x) => x.name === 'stone');
export async function deleteWorld(id: string): Promise<void> { await busy; const t = (await open()).transaction(['meta', 'body'], 'readwrite'); t.objectStore('meta').delete(id); t.objectStore('body').delete(`${id}:0`); t.objectStore('body').delete(`${id}:1`); await new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); }); if (lastWorld() === id) localStorage.removeItem(LAST); }

// ---- the last seconds before a tab closes ----------------------------------------------------------------------------
interface Journal { id: string; rev: number; /** index, block, built by a player */ e: number[]; pos: [number, number, number] }
function readJournal(): Journal | null { try { return JSON.parse(localStorage.getItem(JOURNAL) ?? 'null') as Journal | null; } catch { return null; } }
/** Synchronous: the only thing that is sure to finish in `pagehide`. */
export function writeJournal(id: string, rev: number, touched: ReadonlySet<number>, blocks: Uint8Array, placed: Uint8Array, pos: [number, number, number]): void { const e: number[] = []; for (const i of touched) { e.push(i, blocks[i], placed[i]); if (e.length > 240000) break; } try { localStorage.setItem(JOURNAL, JSON.stringify({ id, rev, e, pos })); } catch { /* full: the last autosave has to do */ } }
export const lastWorld = (): string | null => { try { return localStorage.getItem(LAST); } catch { return null; } };
export const setLast = (id: string): void => { try { localStorage.setItem(LAST, id); } catch { /* private window */ } };
export const newId = (): string => `w${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
