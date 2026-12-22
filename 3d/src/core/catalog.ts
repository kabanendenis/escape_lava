// Everything a player can own, in one typed table. Owner: ui. No Three.js here: looks are plain numbers and names,
// `game/character.ts` turns a skin into materials, `game/combat.ts` reads the weapon numbers, the slope reads the boards.
//
// Ids from the old 2D game are kept as they were, so a save from there simply fits. Ids are unique across all kinds.
import { getLang } from './i18n';

export type HeroId = 'knight' | 'barbarian' | 'mage' | 'rogue' | 'rogue_hooded' | 'ranger' | 'engineer' | 'druid'
  | 'skeleton_warrior' | 'skeleton_rogue' | 'skeleton_minion' | 'skeleton_mage' | 'necromancer' | 'barbarian_large' | 'golem';

export type ItemKind = 'skin' | 'decoration' | 'weapon' | 'board';
export type DecorSlot = 'hat' | 'garland' | 'trail' | 'aura';
export type Text2 = { ru: string; en: string };
/** The text in the current language. */
export const tr = (t: Text2): string => t[getLang()];

interface Item { id: string; name: Text2; desc: Text2; price: number }

// ---------------------------------------------------------------------------------------------------- heroes and skins

/** Small models or shapes put on the hero's bones. Whoever builds the character draws them. */
export type AccessoryId = 'visor' | 'scarf' | 'flame_plume' | 'headband' | 'cat_ears' | 'space_helmet' | 'glow_eyes'
  | 'wings_fire' | 'headphones' | 'basalt_shoulders' | 'surf_goggles' | 'obsidian_crown' | 'cape' | 'crater_horns' | 'frost_crown';

export interface SkinLook {
  /** Repaints the hero's texture: dark parts go to secondary, light and saturated ones to primary, trims to accent. */
  primary: string; secondary: string; accent: string;
  /** 0 = the hero's own colours, 1 = fully repainted. */
  tint: number;
  roughness: number; metalness: number;
  /** Glowing trims. Left out = nothing glows. */
  emissive?: { color: string; strength: number };
  /** Colour of the dash and jump ribbon. */
  trail: string;
  accessories: AccessoryId[];
}
export interface SkinDef extends Item { kind: 'skin'; hero: HeroId; look: SkinLook; plain: boolean }

const look = (primary: string, secondary: string, accent: string, trail: string, roughness: number, metalness: number, accessories: AccessoryId[], emissive?: SkinLook['emissive'], tint = 0.85): SkinLook =>
  ({ primary, secondary, accent, tint, roughness, metalness, trail, accessories, ...(emissive ? { emissive } : {}) });
const skin = (id: string, hero: HeroId, price: number, name: Text2, desc: Text2, l: SkinLook, plain = false): SkinDef => ({ kind: 'skin', id, hero, price, name, desc, look: l, plain });
const plain = (hero: HeroId, price: number, name: Text2, desc: Text2, a: string, b: string, c: string): SkinDef =>
  skin(`hero_${hero}`, hero, price, name, desc, look(a, b, c, c, 0.8, 0.05, [], undefined, 0), true);

export const SKINS = [
  plain('knight', 0, { ru: 'Рыцарь', en: 'Knight' }, { ru: 'Стальной шлем и доброе сердце', en: 'A steel helmet and a kind heart' }, '#9fb4c7', '#3f4a5c', '#d9534a'),
  plain('barbarian', 0, { ru: 'Варвар', en: 'Barbarian' }, { ru: 'Сначала бьёт, потом думает', en: 'Hits first, thinks later' }, '#c98a4b', '#5a3a26', '#e8c27a'),
  plain('mage', 0, { ru: 'Маг', en: 'Mage' }, { ru: 'Знает сто заклинаний. Помнит три', en: 'Knows a hundred spells. Remembers three' }, '#4d7fc4', '#27324f', '#f0c65a'),
  plain('rogue', 0, { ru: 'Разбойник', en: 'Rogue' }, { ru: 'Тихий, быстрый, хитрый', en: 'Quiet, quick and sly' }, '#5f9a68', '#2c3b31', '#d8c08a'),
  plain('ranger', 40, { ru: 'Следопыт', en: 'Ranger' }, { ru: 'Найдёт дорогу даже в дыму', en: 'Finds the way even in smoke' }, '#7a9a4a', '#3d3a26', '#e0b060'),
  plain('skeleton_minion', 60, { ru: 'Костян', en: 'Bones' }, { ru: 'Лава ему не страшна. Почти', en: 'Not afraid of lava. Almost' }, '#e8e2d0', '#6a6458', '#8fd0c0'),
  plain('druid', 90, { ru: 'Друид', en: 'Druid' }, { ru: 'Дружит с деревьями и драконами', en: 'Friend of trees and dragons' }, '#8a6a42', '#35452f', '#9ad06a'),
  plain('engineer', 130, { ru: 'Инженер', en: 'Engineer' }, { ru: 'Починит всё, что сам сломал', en: 'Fixes everything he broke' }, '#e0a040', '#3d4654', '#58b8c8'),
  plain('rogue_hooded', 180, { ru: 'Тень', en: 'Shadow' }, { ru: 'Капюшон, под которым темно', en: 'A hood with darkness inside' }, '#4a5a56', '#22282c', '#b8c8c0'),
  plain('skeleton_warrior', 260, { ru: 'Костяной воин', en: 'Bone Warrior' }, { ru: 'Старые доспехи и новые планы', en: 'Old armour, new plans' }, '#d8d0bc', '#5c5148', '#c06a3a'),
  plain('necromancer', 480, { ru: 'Некромант', en: 'Necromancer' }, { ru: 'Скелеты зовут его дедушкой', en: 'Skeletons call him grandpa' }, '#4f8a72', '#23282c', '#c8f0a0'),

  skin('cyber', 'rogue_hooded', 0, { ru: 'Кибер-раннер', en: 'Cyber Runner' }, { ru: 'Светящийся визор и быстрый шарф', en: 'A glowing visor and a fast scarf' },
    look('#00f5d4', '#1d243b', '#38bdf8', '#00f5d4', 0.35, 0.55, ['visor', 'scarf'], { color: '#38e8e0', strength: 1.6 })),
  skin('magma', 'knight', 25, { ru: 'Магма-рыцарь', en: 'Magma Knight' }, { ru: 'Обсидиановая броня и огненный шлем', en: 'Obsidian armour and a helmet on fire' },
    look('#ff5e1a', '#2b1414', '#ffb703', '#ff5e1a', 0.45, 0.4, ['flame_plume'], { color: '#ff7a1a', strength: 1.8 })),
  skin('ninja', 'rogue', 50, { ru: 'Неон-ниндзя', en: 'Neon Ninja' }, { ru: 'Тень башни с алой повязкой', en: 'A shadow with a scarlet headband' },
    look('#c77dff', '#161026', '#ff2a6d', '#c77dff', 0.6, 0.1, ['headband', 'glow_eyes'], { color: '#ff2a6d', strength: 1.4 })),
  skin('astro_cat', 'engineer', 80, { ru: 'Астро-кот', en: 'Astro Cat' }, { ru: 'Космошлем с ушками. Мяу-полёт!', en: 'A space helmet with ears. Meow-off!' },
    look('#ffd166', '#e2e8f0', '#38bdf8', '#ffd166', 0.3, 0.3, ['space_helmet', 'cat_ears'], { color: '#ffd98a', strength: 0.9 })),
  skin('skeleton', 'skeleton_warrior', 120, { ru: 'Ретро-скелет', en: 'Retro Skeleton' }, { ru: 'Легенда самой первой игры', en: 'A legend of the very first game' },
    look('#39ff14', '#f1f5f9', '#22c55e', '#39ff14', 0.7, 0, ['glow_eyes'], { color: '#39ff14', strength: 1.5 }, 0.5)),
  skin('phoenix', 'mage', 200, { ru: 'Феникс', en: 'Phoenix' }, { ru: 'Сияющие крылья и солнечное пламя', en: 'Shining wings and the fire of the sun' },
    look('#ffbe0b', '#fff3c4', '#ff006e', '#ffbe0b', 0.5, 0.2, ['wings_fire'], { color: '#ffb020', strength: 1.7 })),
  skin('basslava', 'barbarian', 3000, { ru: 'Баслава', en: 'Basslava' }, { ru: 'Глубокий бас и неоновый ритм', en: 'Deep bass and a neon beat' },
    look('#7c3aed', '#1e1b4b', '#22d3ee', '#22d3ee', 0.35, 0.4, ['headphones', 'visor'], { color: '#22d3ee', strength: 2 })),
  skin('basalt_guardian', 'knight', 3200, { ru: 'Базальтовый страж', en: 'Basalt Guardian' }, { ru: 'Тяжёлая броня из тёмного базальта', en: 'Heavy armour of dark basalt' },
    look('#57534e', '#1c1917', '#f97316', '#fb923c', 0.9, 0.05, ['basalt_shoulders'], { color: '#ff6a1a', strength: 1.5 })),
  skin('lava_surfer', 'ranger', 3500, { ru: 'Лавовый сёрфер', en: 'Lava Surfer' }, { ru: 'Ловит волну там, где горячо', en: 'Catches waves where it is hot' },
    look('#2dd4bf', '#134e4a', '#ff5e1a', '#2dd4bf', 0.4, 0.15, ['surf_goggles', 'scarf'], { color: '#ff5e1a', strength: 1.4 })),
  skin('obsidian_monarch', 'necromancer', 4000, { ru: 'Обсидиановый монарх', en: 'Obsidian Monarch' }, { ru: 'Корона из чёрного стекла', en: 'A crown of black glass' },
    look('#312e81', '#0b0b12', '#a855f7', '#6366f1', 0.12, 0.35, ['obsidian_crown', 'cape'], { color: '#a855f7', strength: 1.6 })),
  skin('crater_keeper', 'druid', 4500, { ru: 'Хранитель кратера', en: 'Crater Keeper' }, { ru: 'Страж огненного кратера', en: 'Guards the burning crater' },
    look('#d97706', '#451a03', '#fbbf24', '#d97706', 0.65, 0.25, ['crater_horns', 'basalt_shoulders'], { color: '#f59e0b', strength: 1.8 })),
  skin('crater_phoenix', 'mage', 5000, { ru: 'Феникс кратера', en: 'Crater Phoenix' }, { ru: 'Пламя, рождённое в кратере', en: 'A flame born in the crater' },
    look('#dc2626', '#450a0a', '#fb923c', '#dc2626', 0.45, 0.25, ['wings_fire', 'flame_plume'], { color: '#ff6b35', strength: 2.2 })),
  skin('abyss_champion', 'barbarian', 5000, { ru: 'Чемпион бездны', en: 'Abyss Champion' }, { ru: 'Холодное свечение глубокой бездны', en: 'The cold glow of the deep abyss' },
    look('#2563eb', '#172554', '#38bdf8', '#2563eb', 0.25, 0.5, ['frost_crown', 'cape'], { color: '#7dd3fc', strength: 2 })),
] as const satisfies readonly SkinDef[];

// --------------------------------------------------------------------------------------------------------- decorations

export type Season = 'evergreen' | 'winter' | 'halloween' | 'summer';
export interface DecorDef extends Item { kind: 'decoration'; slot: DecorSlot; season: Season; primary: string; secondary: string; accent: string; glow: string }
const decor = (id: string, slot: DecorSlot, season: Season, price: number, name: Text2, desc: Text2, primary: string, secondary: string, accent: string, glow: string): DecorDef =>
  ({ kind: 'decoration', id, slot, season, price, name, desc, primary, secondary, accent, glow });

/** Seasons only sort the shelf and add a tag: everything can be bought all year round. */
export const DECORATIONS = [
  decor('ember_beanie', 'hat', 'evergreen', 800, { ru: 'Тёплая шапка', en: 'Ember Beanie' }, { ru: 'С угольком вместо помпона', en: 'With an ember for a pompom' }, '#ff5e1a', '#7c2d12', '#ffb703', '#ff8800'),
  decor('frost_hat', 'hat', 'winter', 1200, { ru: 'Морозная шапка', en: 'Frost Hat' }, { ru: 'С помпоном и снежинкой', en: 'With a pompom and a snowflake' }, '#e0f2fe', '#0369a1', '#38bdf8', '#7dd3fc'),
  decor('pumpkin_hat', 'hat', 'halloween', 1500, { ru: 'Тыквенная шапка', en: 'Pumpkin Hat' }, { ru: 'Тыква со светящейся улыбкой', en: 'A pumpkin with a glowing grin' }, '#f97316', '#166534', '#fde68a', '#ffb703'),
  decor('beach_hat', 'hat', 'summer', 1200, { ru: 'Пляжная шляпа', en: 'Beach Hat' }, { ru: 'Соломенная, для жарких забегов', en: 'Straw, for very hot runs' }, '#fde68a', '#b45309', '#f97316', '#fbbf24'),
  decor('new_year_garland', 'garland', 'winter', 1500, { ru: 'Новогодняя гирлянда', en: 'New Year Lights' }, { ru: 'Тёплые огоньки к Новому году', en: 'Warm lights for New Year' }, '#fbbf24', '#14532d', '#ef4444', '#fde68a'),
  decor('witch_garland', 'garland', 'halloween', 1400, { ru: 'Паутинная гирлянда', en: 'Spooky Garland' }, { ru: 'Паутина и летучие мыши', en: 'Cobwebs and tiny bats' }, '#a855f7', '#181026', '#e9d5ff', '#c084fc'),
  decor('sun_garland', 'garland', 'summer', 1300, { ru: 'Солнечная гирлянда', en: 'Sun Lights' }, { ru: 'Яркие огоньки летнего вечера', en: 'Bright lights of a summer evening' }, '#fb923c', '#9a3412', '#fde68a', '#fdba74'),
  decor('ember_trail', 'trail', 'evergreen', 1200, { ru: 'Угольный след', en: 'Ember Trail' }, { ru: 'Тёмный след с искрами', en: 'A dark trail full of sparks' }, '#991b1b', '#450a0a', '#f97316', '#f97316'),
  decor('snow_trail', 'trail', 'winter', 1800, { ru: 'Снежный след', en: 'Snow Trail' }, { ru: 'Снег летит следом за тобой', en: 'Snow flies behind you' }, '#f8fafc', '#cbd5e1', '#93c5fd', '#dbeafe'),
  decor('ghost_trail', 'trail', 'halloween', 1800, { ru: 'Призрачный след', en: 'Ghost Trail' }, { ru: 'Кто-то прозрачный бежит следом', en: 'Someone see-through runs behind' }, '#e2e8f0', '#475569', '#f8fafc', '#f8fafc'),
  decor('solar_trail', 'trail', 'summer', 1700, { ru: 'Солнечный след', en: 'Solar Trail' }, { ru: 'Тёплый след летнего солнца', en: 'A warm trail of summer sun' }, '#fbbf24', '#92400e', '#fef3c7', '#fcd34d'),
  decor('guardian_aura', 'aura', 'evergreen', 2000, { ru: 'Обсидиановая аура', en: 'Obsidian Aura' }, { ru: 'Спокойное сияние стража', en: 'The calm glow of a guardian' }, '#7c3aed', '#2e1065', '#c084fc', '#a855f7'),
  decor('winter_aura', 'aura', 'winter', 2500, { ru: 'Аура снегопада', en: 'Snowfall Aura' }, { ru: 'Свой маленький снегопад', en: 'Your own little snowfall' }, '#7dd3fc', '#0c4a6e', '#e0f2fe', '#bae6fd'),
  decor('phantom_aura', 'aura', 'halloween', 2600, { ru: 'Фантомная аура', en: 'Phantom Aura' }, { ru: 'Свечение ночного охотника', en: 'The glow of a night hunter' }, '#c084fc', '#3b0764', '#f0abfc', '#e879f9'),
  decor('solar_aura', 'aura', 'summer', 2400, { ru: 'Солнечная аура', en: 'Solar Aura' }, { ru: 'Золотое сияние жаркого дня', en: 'The golden shine of a hot day' }, '#f59e0b', '#78350f', '#fff7ed', '#fbbf24'),
] as const satisfies readonly DecorDef[];

/** Same windows as the old game. */
export function seasonNow(date = new Date()): Season {
  const d = (date.getMonth() + 1) * 100 + date.getDate();
  return d >= 1201 || d <= 115 ? 'winter' : d >= 1015 && d <= 1105 ? 'halloween' : d >= 601 && d <= 831 ? 'summer' : 'evergreen';
}

// ------------------------------------------------------------------------------------------------------------- weapons

export type WeaponClass = 'fists' | 'sword' | 'axe' | 'hammer' | 'spear';
export interface WeaponDef extends Item {
  kind: 'weapon'; class: WeaponClass;
  /** Points off a 100-point health bar. */
  damage: number;
  /** Swings per second. */
  speed: number;
  /** Metres from the middle of the hero. */
  reach: number;
  /** 1 = a sword's push. A trophy axe throws a rival clean off the platform. */
  knockback: number;
  element?: 'fire' | 'ice';
  /** Only the championship gives it. Never for sale. */
  trophy?: true;
  /** KayKit model in the hand, '' for bare fists. */
  model: string;
  color: string; glow?: string;
}
const weapon = (id: string, cls: WeaponClass, price: number, name: Text2, desc: Text2, n: [damage: number, speed: number, reach: number, knockback: number], model: string, color: string, more: Partial<Pick<WeaponDef, 'element' | 'trophy' | 'glow'>> = {}): WeaponDef =>
  ({ kind: 'weapon', id, class: cls, price, name, desc, damage: n[0], speed: n[1], reach: n[2], knockback: n[3], model, color, ...more });

export const WEAPONS = [
  weapon('none', 'fists', 0, { ru: 'Кулаки', en: 'Fists' }, { ru: 'Всегда с собой', en: 'Always with you' }, [6, 2.2, 1.6, 0.9], '', '#c9a184'),
  weapon('copper', 'sword', 30, { ru: 'Медный меч', en: 'Copper Sword' }, { ru: 'Первый меч каждого героя', en: 'Every hero starts with one' }, [10, 1.7, 2.2, 1], 'sword_A', '#ea7c3c'),
  weapon('iron', 'sword', 75, { ru: 'Железный меч', en: 'Iron Sword' }, { ru: 'Острый и надёжный', en: 'Sharp and reliable' }, [13, 1.8, 2.3, 1], 'sword_B', '#e2e8f0'),
  weapon('mithril', 'sword', 140, { ru: 'Мифриловый меч', en: 'Mithril Sword' }, { ru: 'Лёгкий, как перо', en: 'Light as a feather' }, [16, 2, 2.4, 1.05], 'sword_C', '#38bdf8'),
  weapon('obsidian', 'sword', 240, { ru: 'Обсидиановый меч', en: 'Obsidian Sword' }, { ru: 'Отбивает огненные шары', en: 'Bats fireballs away' }, [20, 2.1, 2.6, 1.15], 'sword_D', '#c084fc'),
  weapon('axe_copper', 'axe', 55, { ru: 'Медный топор', en: 'Copper Axe' }, { ru: 'Медленный, зато толкает', en: 'Slow, but it shoves' }, [15, 1.2, 2.2, 1.4], 'axe_A', '#f97316'),
  weapon('axe_iron', 'axe', 120, { ru: 'Железный топор', en: 'Iron Axe' }, { ru: 'Широкий замах', en: 'A wide swing' }, [19, 1.25, 2.3, 1.5], 'axe_B', '#e2e8f0'),
  weapon('axe_mithril', 'axe', 210, { ru: 'Мифриловый топор', en: 'Mithril Axe' }, { ru: 'Бьёт с ударной волной', en: 'Strikes with a shock wave' }, [24, 1.35, 2.5, 1.65], 'axe_C', '#38bdf8'),
  weapon('axe_obsidian', 'axe', 360, { ru: 'Обсидиановый топор', en: 'Obsidian Axe' }, { ru: 'Легенда старой арены', en: 'A legend of the old arena' }, [30, 1.45, 2.6, 1.8], 'axe_D', '#c084fc'),
  weapon('spear_scout', 'spear', 450, { ru: 'Копьё разведчика', en: 'Scout Spear' }, { ru: 'Достаёт издалека', en: 'Reaches from far away' }, [16, 1.6, 3.4, 1.1], 'spear_A', '#9fd8b8'),
  weapon('hammer_basalt', 'hammer', 600, { ru: 'Базальтовый молот', en: 'Basalt Hammer' }, { ru: 'Один удар, и соперник летит', en: 'One hit and they fly' }, [34, 0.9, 2.4, 2.1], 'hammer_A', '#8a8178', { glow: '#ff6a1a' }),
  weapon('trident_deep', 'spear', 1400, { ru: 'Трезубец глубин', en: 'Deep Trident' }, { ru: 'Самый длинный на острове', en: 'The longest on the island' }, [22, 1.5, 3.6, 1.3], 'spear_B', '#2dd4bf', { glow: '#2dd4bf' }),
  weapon('sword_flame', 'sword', 2500, { ru: 'Пламенный меч', en: 'Flame Sword' }, { ru: 'После удара ещё и горячо', en: 'It stings, then it burns' }, [24, 1.9, 2.7, 1.2], 'sword_E', '#ff7a1a', { element: 'fire', glow: '#ff7a1a' }),
  weapon('sword_ice', 'sword', 2500, { ru: 'Ледяной меч', en: 'Ice Sword' }, { ru: 'Замедляет соперника', en: 'Slows a rival down' }, [22, 1.9, 2.7, 1.1], 'sword_F', '#8fe9ff', { element: 'ice', glow: '#6fe3f2' }),
  weapon('axe_obsidian_kb1', 'axe', 0, { ru: 'Топор чемпиона I', en: 'Champion Axe I' }, { ru: 'Трофей чемпионата. Мощный толчок', en: 'Championship trophy. A mighty shove' }, [30, 1.5, 2.7, 2.2], 'axe_D', '#a855f7', { trophy: true, glow: '#a855f7' }),
  weapon('axe_obsidian_kb2', 'axe', 0, { ru: 'Топор чемпиона II', en: 'Champion Axe II' }, { ru: 'Трофей чемпионата. Толчок ещё сильнее', en: 'Championship trophy. An even bigger shove' }, [30, 1.55, 2.8, 2.6], 'axe_D', '#e879f9', { trophy: true, glow: '#e879f9' }),
  weapon('axe_obsidian_kb3', 'axe', 0, { ru: 'Топор чемпиона III', en: 'Champion Axe III' }, { ru: 'Трофей чемпионата. Соперник улетает', en: 'Championship trophy. Rivals fly away' }, [30, 1.6, 2.9, 3], 'axe_D', '#f59e0b', { trophy: true, glow: '#f59e0b' }),
] as const satisfies readonly WeaponDef[];

// -------------------------------------------------------------------------------------------------------------- boards

export interface BoardDef extends Item {
  kind: 'board';
  /** Multipliers around 1. Small on purpose: the rider wins the race, not the wallet. */
  speed: number; turn: number; boost: number; weight: number;
  primary: string; secondary: string; glow: string;
}
const board = (id: string, price: number, name: Text2, desc: Text2, n: [speed: number, turn: number, boost: number, weight: number], primary: string, secondary: string, glow: string): BoardDef =>
  ({ kind: 'board', id, price, name, desc, speed: n[0], turn: n[1], boost: n[2], weight: n[3], primary, secondary, glow });

export const BOARDS = [
  board('board_basalt', 0, { ru: 'Базальт', en: 'Basalt' }, { ru: 'Крепкая доска на все случаи', en: 'A solid board for everything' }, [1, 1, 1, 1], '#5b5552', '#2a2624', '#ff7a1a'),
  board('board_wave', 300, { ru: 'Волна', en: 'Wave' }, { ru: 'Лучше всех входит в повороты', en: 'The best one in tight turns' }, [0.98, 1.1, 1, 0.94], '#2dd4bf', '#134e4a', '#5eead4'),
  board('board_ember', 700, { ru: 'Уголёк', en: 'Ember' }, { ru: 'Ускорение длится дольше', en: 'Boosts last longer' }, [1, 0.98, 1.1, 1], '#ff5e1a', '#4a1408', '#ffb03a'),
  board('board_boulder', 1200, { ru: 'Валун', en: 'Boulder' }, { ru: 'Тяжёлый, его не столкнёшь', en: 'Heavy. Nobody pushes it around' }, [1.02, 0.93, 0.98, 1.2], '#8a7a68', '#3a2f28', '#ffd08a'),
  board('board_frost', 2200, { ru: 'Иней', en: 'Frost' }, { ru: 'Лёгкий и скользкий', en: 'Light and slippery' }, [1.03, 1.05, 1.02, 0.92], '#bfeaff', '#1c5a7a', '#6fe3f2'),
  board('board_comet', 3500, { ru: 'Комета', en: 'Comet' }, { ru: 'Самая быстрая. Держись крепче', en: 'The fastest. Hold on tight' }, [1.06, 0.97, 1.05, 0.98], '#ffd23d', '#5a2a08', '#fff0a8'),
] as const satisfies readonly BoardDef[];

// ------------------------------------------------------------------------------------------------------ endless armour

export interface ArmourTier { from: number; id: string; name: Text2; color: string; trim: string }
/** A new look now and then, but the number never stops. The first five are the old game's armours. */
export const ARMOUR_TIERS: readonly ArmourTier[] = [
  { from: 0, id: 'none', name: { ru: 'Без брони', en: 'No armour' }, color: '#6b625c', trim: '#a0958c' },
  { from: 1, id: 'paper', name: { ru: 'Бумажная броня', en: 'Paper Armour' }, color: '#e6dfd0', trim: '#a79d8a' },
  { from: 3, id: 'copper', name: { ru: 'Медная броня', en: 'Copper Armour' }, color: '#ea7c3c', trim: '#fdba74' },
  { from: 6, id: 'iron', name: { ru: 'Железная броня', en: 'Iron Armour' }, color: '#b9c4cf', trim: '#f8fafc' },
  { from: 10, id: 'mithril', name: { ru: 'Мифриловая броня', en: 'Mithril Armour' }, color: '#38bdf8', trim: '#bae6fd' },
  { from: 15, id: 'obsidian', name: { ru: 'Обсидиановая броня', en: 'Obsidian Armour' }, color: '#6d4a9c', trim: '#d8b4fe' },
  { from: 25, id: 'dragon', name: { ru: 'Драконья броня', en: 'Dragon Armour' }, color: '#2f9e6e', trim: '#b6f5c8' },
  { from: 40, id: 'magma', name: { ru: 'Магмовая броня', en: 'Magma Armour' }, color: '#e8481a', trim: '#ffc247' },
  { from: 70, id: 'star', name: { ru: 'Звёздная броня', en: 'Star Armour' }, color: '#ffd23d', trim: '#fffbe0' },
];
export const armourTier = (level: number): ArmourTier => { let t = ARMOUR_TIERS[0]; for (const a of ARMOUR_TIERS) if (level >= a.from) t = a; return t; };
/** Price of the step from `level` to `level + 1`: 60, 140, 240, 340 … 1070 at 9, 2540 at 19, 7990 at 49. Never stops, never explodes. */
export const armourPrice = (level: number): number => Math.round((60 * Math.pow(level + 1, 1.25)) / 10) * 10;
/** Shield points on top of 100 health: 12 at level 1, 60 at 10, 185 at 50, 300 at 100. Always grows, slower and slower. */
export const armourShield = (level: number): number => Math.round(12 * Math.pow(Math.max(0, level), 0.7));

// ------------------------------------------------------------------------------------------------------------- look-ups

export type AnyItem = SkinDef | DecorDef | WeaponDef | BoardDef;
const all = new Map<string, AnyItem>();
for (const list of [SKINS, DECORATIONS, WEAPONS, BOARDS] as readonly (readonly AnyItem[])[]) for (const it of list) all.set(it.id, it);

export const itemById = (id: string): AnyItem | undefined => all.get(id);
const find = <T extends AnyItem>(kind: ItemKind, id: string | null | undefined, fallback: T): T => { const it = id ? all.get(id) : undefined; return it?.kind === kind ? (it as T) : fallback; };
export const skinById = (id: string | null | undefined): SkinDef => find<SkinDef>('skin', id, SKINS[0]);
export const weaponById = (id: string | null | undefined): WeaponDef => find<WeaponDef>('weapon', id, WEAPONS[0]);
export const boardById = (id: string | null | undefined): BoardDef => find<BoardDef>('board', id, BOARDS[0]);
export const decorById = (id: string | null | undefined): DecorDef | null => { const it = id ? all.get(id) : undefined; return it?.kind === 'decoration' ? it : null; };
/** Owned from the first minute. */
export const STARTERS: readonly string[] = [...all.values()].filter((i) => i.price === 0 && !(i.kind === 'weapon' && i.trophy)).map((i) => i.id);
export const TROPHIES: readonly WeaponDef[] = (WEAPONS as readonly WeaponDef[]).filter((w) => w.trophy);
