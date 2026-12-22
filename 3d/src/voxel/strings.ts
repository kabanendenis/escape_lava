import { defineStrings } from '../core/i18n';
import { B, DEFS, isLadder, isTorch } from './blocks';

const S = defineStrings({
  ru: {
    bedrock: 'Коренная порода', stone: 'Камень', basalt: 'Базальт', magma: 'Магма', dirt: 'Земля', grass: 'Трава', sand: 'Песок', gravel: 'Гравий', snow: 'Снег', snowy_dirt: 'Заснеженная земля', ice: 'Лёд', obsidian: 'Обсидиан',
    log: 'Бревно', pine_log: 'Сосновое бревно', planks: 'Доски', planks_dark: 'Тёмные доски', leaves: 'Листва', leaves_pine: 'Хвоя', leaves_cherry: 'Цветущая вишня', cobble: 'Булыжник', stone_bricks: 'Каменный кирпич', mossy_bricks: 'Мшистый кирпич', basalt_bricks: 'Базальтовый кирпич', glass: 'Стекло',
    gold_ore: 'Золотая руда', crystal_ore: 'Кристальная руда', gold_block: 'Золотой блок', crystal: 'Кристалл', wool_white: 'Белая шерсть', wool_red: 'Красная шерсть', wool_orange: 'Оранжевая шерсть', wool_yellow: 'Жёлтая шерсть', wool_green: 'Зелёная шерсть', wool_teal: 'Бирюзовая шерсть', wool_blue: 'Синяя шерсть', wool_black: 'Чёрная шерсть',
    tnt: 'Динамит', sponge: 'Губка', torch: 'Факел', ladder: 'Лестница', ash: 'Пепел', scorched: 'Обожжённая земля', charred: 'Тлеющий уголь', water: 'Вода', roof: 'Черепица', lantern: 'Фонарь', gift: 'Подарок', plaster: 'Штукатурка',
    tall_grass: 'Высокая трава', fern: 'Папоротник', flower_red: 'Красный цветок', flower_yellow: 'Жёлтый цветок', flower_blue: 'Синий цветок', mushroom: 'Светящийся гриб', sprout_snow: 'Росток в снегу', target: 'Мишень',
  },
  en: {
    bedrock: 'Bedrock', stone: 'Stone', basalt: 'Basalt', magma: 'Magma', dirt: 'Dirt', grass: 'Grass', sand: 'Sand', gravel: 'Gravel', snow: 'Snow', snowy_dirt: 'Snowy dirt', ice: 'Ice', obsidian: 'Obsidian',
    log: 'Log', pine_log: 'Pine log', planks: 'Planks', planks_dark: 'Dark planks', leaves: 'Leaves', leaves_pine: 'Pine needles', leaves_cherry: 'Cherry blossom', cobble: 'Cobblestone', stone_bricks: 'Stone bricks', mossy_bricks: 'Mossy bricks', basalt_bricks: 'Basalt bricks', glass: 'Glass',
    gold_ore: 'Gold ore', crystal_ore: 'Crystal ore', gold_block: 'Gold block', crystal: 'Crystal', wool_white: 'White wool', wool_red: 'Red wool', wool_orange: 'Orange wool', wool_yellow: 'Yellow wool', wool_green: 'Green wool', wool_teal: 'Teal wool', wool_blue: 'Blue wool', wool_black: 'Black wool',
    tnt: 'TNT', sponge: 'Sponge', torch: 'Torch', ladder: 'Ladder', ash: 'Ash', scorched: 'Scorched earth', charred: 'Embers', water: 'Water', roof: 'Roof tiles', lantern: 'Lantern', gift: 'Gift', plaster: 'Plaster',
    tall_grass: 'Tall grass', fern: 'Fern', flower_red: 'Red flower', flower_yellow: 'Yellow flower', flower_blue: 'Blue flower', mushroom: 'Glowing mushroom', sprout_snow: 'Snowy sprout', target: 'Target',
  },
});
/** Name of a block in the player's language; '' for air. */
export function blockName(id: number): string { if (id === B.air || !DEFS[id]) return ''; const k = isTorch(id) ? 'torch' : isLadder(id) ? 'ladder' : DEFS[id].name; return S(k as Parameters<typeof S>[0]); }
