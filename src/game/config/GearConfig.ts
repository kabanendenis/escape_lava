import {
  ArmorDefinition,
  ArmorTier,
  DifficultyLevel,
  WeaponDefinition,
  WeaponTier,
} from '../types';

export const ARMORS: ArmorDefinition[] = [
  {
    id: 'none',
    nameRu: 'Без брони',
    descriptionRu: '',
    price: 0,
    defense: 0,
    colorHex: '#64748b',
    colorNum: 0x64748b,
    trimColor: '#94a3b8',
  },
  {
    id: 'paper',
    nameRu: 'Бумажная броня',
    descriptionRu: 'Самая слабая, но спасёт от 1 удара!',
    price: 15,
    defense: 1,
    colorHex: '#e2e8f0',
    colorNum: 0xe2e8f0,
    trimColor: '#94a3b8',
  },
  {
    id: 'copper',
    nameRu: 'Медная броня',
    descriptionRu: 'Крепче бумажной • Выдержит 2 удара',
    price: 40,
    defense: 2,
    colorHex: '#ea7c3c',
    colorNum: 0xea7c3c,
    trimColor: '#fdba74',
  },
  {
    id: 'iron',
    nameRu: 'Железная броня',
    descriptionRu: 'Надёжная сталь • Выдержит 4 удара',
    price: 85,
    defense: 4,
    colorHex: '#cbd5e1',
    colorNum: 0xcbd5e1,
    trimColor: '#f8fafc',
  },
  {
    id: 'mithril',
    nameRu: 'Мифриловая броня',
    descriptionRu: 'Магический сплав • Выдержит 6 ударов',
    price: 150,
    defense: 6,
    colorHex: '#38bdf8',
    colorNum: 0x38bdf8,
    trimColor: '#bae6fd',
  },
  {
    id: 'obsidian',
    nameRu: 'Обсидиановая броня',
    descriptionRu: 'Самая прочная! Выдержит 10 ударов',
    price: 260,
    defense: 10,
    colorHex: '#a855f7',
    colorNum: 0xa855f7,
    trimColor: '#e9d5ff',
  },
];

export const WEAPONS: WeaponDefinition[] = [
  {
    id: 'none',
    kind: 'none',
    nameRu: 'Без оружия',
    descriptionRu: '',
    price: 0,
    damage: 0,
    range: 0,
    cooldownMs: 0,
    colorHex: '#64748b',
    colorNum: 0x64748b,
  },
  {
    id: 'copper',
    kind: 'sword',
    nameRu: 'Медный меч',
    descriptionRu: 'Базовый клинок • 1 урон по зомби',
    price: 30,
    damage: 1,
    range: 68,
    cooldownMs: 420,
    colorHex: '#ea7c3c',
    colorNum: 0xea7c3c,
  },
  {
    id: 'iron',
    kind: 'sword',
    nameRu: 'Железный меч',
    descriptionRu: 'Острый клинок • 2 урона, шире взмах',
    price: 75,
    damage: 2,
    range: 76,
    cooldownMs: 360,
    colorHex: '#e2e8f0',
    colorNum: 0xe2e8f0,
  },
  {
    id: 'mithril',
    kind: 'sword',
    nameRu: 'Мифриловый меч',
    descriptionRu: 'Быстрый и мощный • 3 урона по зомби',
    price: 140,
    damage: 3,
    range: 84,
    cooldownMs: 300,
    colorHex: '#38bdf8',
    colorNum: 0x38bdf8,
  },
  {
    id: 'obsidian',
    kind: 'sword',
    nameRu: 'Обсидиановый меч',
    descriptionRu: 'Легенда! 4 урона + отбивает файерболы',
    price: 240,
    damage: 4,
    range: 94,
    cooldownMs: 250,
    colorHex: '#c084fc',
    colorNum: 0xc084fc,
    canDeflectFireball: true,
  },
  {
    id: 'axe_copper',
    kind: 'axe',
    nameRu: 'Медный топор',
    descriptionRu: 'Тяжёлый топор • 2 урона и отбрасывание',
    price: 55,
    damage: 2,
    range: 76,
    cooldownMs: 520,
    knockback: 28,
    dropChance: 0.08,
    rarityRu: 'Редкий',
    colorHex: '#f97316',
    colorNum: 0xf97316,
  },
  {
    id: 'axe_iron',
    kind: 'axe',
    nameRu: 'Железный топор',
    descriptionRu: 'Боевой топор • 3 урона, широкий замах',
    price: 120,
    damage: 3,
    range: 84,
    cooldownMs: 470,
    knockback: 36,
    dropChance: 0.04,
    rarityRu: 'Очень редкий',
    colorHex: '#e2e8f0',
    colorNum: 0xe2e8f0,
  },
  {
    id: 'axe_mithril',
    kind: 'axe',
    nameRu: 'Мифриловый топор',
    descriptionRu: 'Мощнейший удар • 5 урона и ударная волна',
    price: 210,
    damage: 5,
    range: 94,
    cooldownMs: 410,
    knockback: 44,
    dropChance: 0.015,
    rarityRu: 'Эпический',
    colorHex: '#38bdf8',
    colorNum: 0x38bdf8,
  },
  {
    id: 'axe_obsidian',
    kind: 'axe',
    nameRu: 'Обсидиановый топор',
    descriptionRu: 'ЛЕГЕНДА! 7 урона + отбивает файерболы',
    price: 360,
    damage: 7,
    range: 104,
    cooldownMs: 360,
    knockback: 56,
    dropChance: 0.005,
    rarityRu: 'Легендарный',
    colorHex: '#c084fc',
    colorNum: 0xc084fc,
    canDeflectFireball: true,
  },
  {
    id: 'axe_obsidian_kb1',
    kind: 'axe',
    nameRu: 'Обсидиановый топор Чемпиона I',
    descriptionRu: 'Трофей Чемпионата • Отбрасывание I • Нельзя купить',
    price: 0,
    damage: 7,
    range: 108,
    cooldownMs: 350,
    knockback: 68,
    knockbackLevel: 1,
    dropChance: 0.45,
    rarityRu: 'Мифический',
    canDeflectFireball: true,
    trophyOnly: true,
    colorHex: '#a855f7',
    colorNum: 0xa855f7,
  },
  {
    id: 'axe_obsidian_kb2',
    kind: 'axe',
    nameRu: 'Обсидиановый топор Чемпиона II',
    descriptionRu: 'Трофей Чемпионата • Отбрасывание II • Нельзя купить',
    price: 0,
    damage: 7,
    range: 112,
    cooldownMs: 340,
    knockback: 80,
    knockbackLevel: 2,
    dropChance: 0.22,
    rarityRu: 'Мифический',
    canDeflectFireball: true,
    trophyOnly: true,
    colorHex: '#e879f9',
    colorNum: 0xe879f9,
  },
  {
    id: 'axe_obsidian_kb3',
    kind: 'axe',
    nameRu: 'Обсидиановый топор Чемпиона III',
    descriptionRu: 'Трофей Чемпионата • Отбрасывание III • Нельзя купить',
    price: 0,
    damage: 7,
    range: 116,
    cooldownMs: 330,
    knockback: 92,
    knockbackLevel: 3,
    dropChance: 0.1,
    rarityRu: 'Мифический',
    canDeflectFireball: true,
    trophyOnly: true,
    colorHex: '#f59e0b',
    colorNum: 0xf59e0b,
  },
];

export function getArmorById(id: ArmorTier): ArmorDefinition {
  return ARMORS.find((a) => a.id === id) ?? ARMORS[0];
}
export function getWeaponById(id: WeaponTier): WeaponDefinition {
  return WEAPONS.find((w) => w.id === id) ?? WEAPONS[0];
}

export const SWORDS = WEAPONS.filter((weapon) => weapon.kind === 'sword');
export const AXES = WEAPONS.filter((weapon) => weapon.kind === 'axe' && !weapon.trophyOnly);
export const TROPHY_AXES = WEAPONS.filter((weapon) => weapon.trophyOnly === true);

export function isAxeWeapon(id: WeaponTier): boolean {
  return id.startsWith('axe_');
}

export function getWeaponTextureKey(id: WeaponTier): string {
  if (id === 'none') return '';
  return id.startsWith('axe_') ? id : `sword_${id}`;
}

export function rollVictoryAxeDrop(
  difficulty: DifficultyLevel,
  ownedWeapons: WeaponTier[],
  bonusMultiplier = 1
): WeaponDefinition | null {
  const multipliers: Record<DifficultyLevel, number> = {
    [DifficultyLevel.VERY_EASY]: 0.6,
    [DifficultyLevel.EASY]: 0.8,
    [DifficultyLevel.NORMAL]: 1,
    [DifficultyLevel.HARD]: 1.3,
    [DifficultyLevel.HARDCORE]: 1.8,
    [DifficultyLevel.EXTREME]: 2.6,
  };
  const diffMult = multipliers[difficulty] ?? 1;
  for (const axe of [...AXES].reverse()) {
    if (axe.trophyOnly) continue;
    if (ownedWeapons.includes(axe.id)) continue;
    if (Math.random() < (axe.dropChance ?? 0) * diffMult * bonusMultiplier) return axe;
  }
  return null;
}

export function rollChampionshipTrophyDrop(
  ownedWeapons: WeaponTier[],
  guaranteedIfUnowned = false
): WeaponDefinition | null {
  for (const axe of [...TROPHY_AXES].reverse()) {
    if (ownedWeapons.includes(axe.id)) continue;
    if (Math.random() < (axe.dropChance ?? 0)) return axe;
  }
  if (guaranteedIfUnowned) {
    return TROPHY_AXES.find((axe) => !ownedWeapons.includes(axe.id)) ?? null;
  }
  return null;
}
