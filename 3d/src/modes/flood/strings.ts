import { defineStrings } from '../../core/i18n';

const ru = {
  iceBomb: 'Ледяная бомба', lavaBucket: 'Ведро лавы', detonator: 'Взрыватель', snowball: 'Снежок',
  tideSoon: 'ЛАВА ИДЁТ', tideSoonSub: 'Красная линия покажет, докуда', tideIn: 'Прилив', tideNow: 'Прилив!', again: 'Ой, горячо! Попробуй ещё', giftCoins: 'Подарок: +{n} монет', giftHeart: 'Подарок: сердце', giftItems: 'Подарок: {what} ×{n}',
  rowTime: 'Время', rowSaved: 'Спасено', rowHouses: 'Домов уцелело', rowGems: 'Кристаллов найдено', rowCrystals: 'Кристаллы', rowGifts: 'Подарков уцелело', rowWave: 'Волна', rowHeight: 'Высота', rowTnt: 'Динамита потрачено', rowArk: 'Ковчег цел на', rowFoes: 'Скелетов прогнано', rowPlace: 'Место',
  kDig: 'ЛКМ — копать', kPlace: 'ПКМ — ставить', kView: 'T — вид из глаз', skip: 'Пробел — дальше',
  winT: 'ПОБЕДА!', loseT: 'ЛАВА ПОБЕДИЛА', loseSub: 'В этот раз. Попробуешь ещё?', perfect: 'Все три кристалла. Мастер!', well: 'Отлично сработано!', nextL: 'Следующий уровень', retry: 'Ещё раз',
  nKuzma: 'Кузьма', nMira: 'Мира', nTikhon: 'Тихон', nYana: 'Яна', nFoma: 'Фома', nKing: 'Король Базальт', nMagnus: 'Магнус',
  hello1: 'Наконец-то! Веди, я за тобой!', noWay: 'Мне тут не пройти! Построй ступеньки или мостик.', panic: 'Ой-ой, лава! Скорее сюда!', balloon: 'Ладно, я на шарике! Дальше без меня!',
  l1: 'Село у вулкана', l1line: 'Приведи троих соседей к дирижаблю до прилива', l1dig: 'Зажми левую кнопку и прокопай завал', l1place: 'Правая кнопка ставит блок. Засыпь лаву!', l1afraid: 'Я через лаву не прыгаю! Засыпь её блоками!', l1stopped: 'Лава встала! Дорога свободна', l1kuzma: 'Вот это да! Лава тебя слушается!', l1mira: 'Я в погреб упала! Вытащи меня!', l1tikhon: 'Мостик! Настоящий мостик!',
  l1fetch: 'Забери соседа', l1pit: 'Мира в погребе. Прокопай ей ступеньки', l1bridge: 'Тихон за рекой. Построй мост', l1up: 'Все за тобой! Веди наверх, к дирижаблю', l1lost: 'Все улетели на шариках без дирижабля',
};
const en: Record<keyof typeof ru, string> = {
  iceBomb: 'Ice bomb', lavaBucket: 'Lava bucket', detonator: 'Detonator', snowball: 'Snowball',
  tideSoon: 'LAVA IS COMING', tideSoonSub: 'The red line shows how far', tideIn: 'Tide', tideNow: 'Tide!', again: 'Ouch, hot! Try again', giftCoins: 'Present: +{n} coins', giftHeart: 'Present: a heart', giftItems: 'Present: {what} ×{n}',
  rowTime: 'Time', rowSaved: 'Saved', rowHouses: 'Houses standing', rowGems: 'Crystals found', rowCrystals: 'Crystals', rowGifts: 'Presents kept', rowWave: 'Wave', rowHeight: 'Height', rowTnt: 'TNT used', rowArk: 'Ark health', rowFoes: 'Skeletons sent home', rowPlace: 'Place',
  kDig: 'Left button: dig', kPlace: 'Right button: build', kView: 'T: first person', skip: 'Space — go on',
  winT: 'VICTORY!', loseT: 'THE LAVA WON', loseSub: 'This time. Try again?', perfect: 'All three crystals. A master!', well: 'Great work!', nextL: 'Next level', retry: 'Again',
  nKuzma: 'Kuzma', nMira: 'Mira', nTikhon: 'Tikhon', nYana: 'Yana', nFoma: 'Foma', nKing: 'King Basalt', nMagnus: 'Magnus',
  hello1: 'At last! Lead on, I am with you!', noWay: 'I cannot get through! Build me steps or a bridge.', panic: 'Oh no, lava! Over here, quick!', balloon: 'Fine, I will take the balloon! Go on without me!',
  l1: 'Village by the volcano', l1line: 'Bring three neighbours to the airship before the tide', l1dig: 'Hold the left button and dig through the landslide', l1place: 'The right button puts a block. Fill in the lava!', l1afraid: 'I do not jump over lava! Cover it with blocks!', l1stopped: 'The lava has stopped! The road is free', l1kuzma: 'Wow! The lava does as you say!', l1mira: 'I fell into the cellar! Get me out!', l1tikhon: 'A bridge! A real bridge!',
  l1fetch: 'Fetch your neighbour', l1pit: 'Mira is in the cellar. Dig her some steps', l1bridge: 'Tikhon is across the river. Build a bridge', l1up: 'Everyone is with you! Lead them up to the airship', l1lost: 'They all left by balloon, without the airship',
};
export const s = defineStrings({ ru, en });
export type Key = keyof typeof ru;
