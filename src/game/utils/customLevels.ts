import { CustomLevelData, CustomLevelObject } from '../types';

export const CUSTOM_GRID_SIZE = 32;
export function gridColToX(col: number): number {
  return col * CUSTOM_GRID_SIZE + CUSTOM_GRID_SIZE / 2;
}
export function gridRowToY(row: number): number {
  return 600 - CUSTOM_GRID_SIZE - row * CUSTOM_GRID_SIZE;
}

const obj = (
  type: CustomLevelObject['type'],
  col: number,
  row: number,
  width?: number
): CustomLevelObject => ({ type, col, row, width });
function zigzagPlatforms(
  targetFloors: number,
  width = 4,
  overrides: Record<number, CustomLevelObject['type']> = {}
): CustomLevelObject[] {
  const objects: CustomLevelObject[] = [];
  const columns = [8, 15, 22, 14];
  const finalRow = targetFloors * 4 - 2;
  for (let row = 3, index = 0; row < finalRow; row += 3, index += 1) {
    objects.push(obj(overrides[row] ?? 'platform', columns[index % columns.length], row, width));
  }
  objects.push(obj('platform', 15, finalRow, 5));
  return objects;
}

export const BUILTIN_CUSTOM_LEVELS: CustomLevelData[] = [
  {
    id: 'training-zombies',
    name: 'Тренировка с зомби',
    author: 'Эрик & Папа',
    targetFloors: 10,
    biome: 'magma',
    lavaSpeed: 18,
    hearts: 6,
    createdAt: '2026-01-01T00:00:00.000Z',
    builtin: true,
    objects: [
      ...zigzagPlatforms(10, 4),
      obj('zombie', 8, 4),
      obj('coin', 9, 4),
      obj('coin', 15, 7),
      obj('zombie', 22, 10),
      obj('heart', 14, 13),
      obj('zombie', 8, 16),
      obj('coin', 15, 19),
      obj('powerup', 22, 22),
      obj('zombie_armored', 14, 25),
      obj('heart', 8, 28),
      obj('coin', 15, 31),
    ],
  },
  {
    id: 'bouncy-parkour',
    name: 'Батутный паркур',
    author: 'Escape Lava',
    targetFloors: 12,
    biome: 'crystal',
    lavaSpeed: 25,
    hearts: 5,
    createdAt: '2026-01-01T00:00:00.000Z',
    builtin: true,
    objects: [
      ...zigzagPlatforms(12, 4, { 9: 'moving', 15: 'bouncy', 27: 'moving', 33: 'bouncy' }),
      obj('portal', 8, 24),
      obj('coin', 15, 10),
      obj('coin', 22, 16),
      obj('coin', 14, 22),
      obj('heart', 8, 31),
      obj('powerup', 15, 37),
    ],
  },
  {
    id: 'obsidian-fortress',
    name: 'Крепость Обсидиана',
    author: 'Мастер',
    targetFloors: 14,
    biome: 'fortress',
    lavaSpeed: 34,
    hearts: 4,
    createdAt: '2026-01-01T00:00:00.000Z',
    builtin: true,
    objects: [
      ...zigzagPlatforms(14, 4, { 3: 'crumbling', 9: 'crumbling', 21: 'crumbling' }),
      obj('zombie_armored', 8, 4),
      obj('powerup', 15, 7),
      obj('zombie_armored', 22, 10),
      obj('heart', 14, 13),
      obj('zombie_armored', 8, 16),
      obj('powerup', 15, 19),
      obj('zombie_boss', 22, 22),
      obj('heart', 14, 25),
      obj('zombie_armored', 8, 28),
      obj('powerup', 15, 31),
    ],
  },
];

type Packed = {
  v: 1;
  n: string;
  a: string;
  f: number;
  b: string;
  s: number;
  h: number;
  o: CustomLevelObject[];
  id?: string;
  c?: string;
  bt?: 1;
};

const OBJECT_TYPES = new Set<CustomLevelObject['type']>([
  'platform',
  'crumbling',
  'moving',
  'bouncy',
  'ladder',
  'portal',
  'coin',
  'heart',
  'powerup',
  'zombie',
  'zombie_armored',
  'zombie_boss',
]);

function encodeUtf8Base64(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function decodeUtf8Base64(encoded: string): string {
  const base64 = encoded.replaceAll('-', '+').replaceAll('_', '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function cleanObject(raw: unknown): CustomLevelObject | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<CustomLevelObject>;
  if (!value.type || !OBJECT_TYPES.has(value.type)) return null;
  return {
    type: value.type,
    col: Math.max(1, Math.min(28, Math.round(Number(value.col) || 1))),
    row: Math.max(1, Math.min(400, Math.round(Number(value.row) || 1))),
    width:
      value.width === undefined
        ? undefined
        : Math.max(1, Math.min(8, Math.round(Number(value.width) || 1))),
    height:
      value.height === undefined
        ? undefined
        : Math.max(1, Math.min(8, Math.round(Number(value.height) || 1))),
  };
}

export function encodeCustomLevel(level: CustomLevelData): string {
  const packed: Packed = {
    v: 1,
    n: level.name,
    a: level.author,
    f: level.targetFloors,
    b: level.biome,
    s: level.lavaSpeed,
    h: level.hearts,
    o: level.objects,
    id: level.id,
    c: level.createdAt,
    bt: level.builtin ? 1 : undefined,
  };
  return encodeUtf8Base64(JSON.stringify(packed));
}

export function decodeCustomLevel(encoded: string): CustomLevelData | null {
  try {
    const packed = JSON.parse(decodeUtf8Base64(encoded)) as Packed;
    if (packed.v !== 1) return null;
    const maxRow = Math.max(20, Math.round((Number(packed.f) || 10) * 4));
    const objects = (Array.isArray(packed.o) ? packed.o : [])
      .map(cleanObject)
      .filter((object): object is CustomLevelObject => object !== null && object.row <= maxRow)
      .slice(0, 500);
    return {
      id:
        String(packed.id ?? 'shared')
          .replace(/[^a-zA-Z0-9_-]/g, '')
          .slice(0, 40) || 'shared',
      name: String(packed.n).slice(0, 40) || 'Пользовательский уровень',
      author: String(packed.a).slice(0, 30) || 'Игрок',
      targetFloors: Math.max(5, Math.min(100, Math.round(Number(packed.f) || 10))),
      biome: ['magma', 'fortress', 'crystal', 'sky'].includes(packed.b)
        ? (packed.b as CustomLevelData['biome'])
        : 'magma',
      lavaSpeed: Math.max(5, Math.min(100, Number(packed.s) || 20)),
      hearts: Math.max(1, Math.min(10, Math.round(Number(packed.h) || 5))),
      objects,
      createdAt: String(packed.c ?? new Date().toISOString()),
      builtin: packed.bt === 1,
    };
  } catch {
    return null;
  }
}

export function buildShareUrl(level: CustomLevelData): string {
  return `${window.location.origin}${window.location.pathname}?level=${encodeCustomLevel(level)}`;
}
export function getSharedLevelFromUrl(): CustomLevelData | null {
  const encoded = new URLSearchParams(window.location.search).get('level');
  return encoded ? decodeCustomLevel(encoded) : null;
}
