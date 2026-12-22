import { defineStrings } from '../../core/i18n';

export const s = defineStrings({
  ru: {
    go: 'ПОЕХАЛИ!', start: 'СТАРТ', finish: 'ФИНИШ', t1: 'Пепельный спуск', t2: 'Ледяной хребет', t3: 'Золотая шахта', endless: 'Без конца', sub1: 'Из кратера на закатный пляж', sub2: 'Лёд, снег и северное сияние', sub3: 'Рельсы, пилы и большое колесо', subE: 'Уйди от лавы как можно дальше', m: 'м', player2: 'Игрок 2',
    flip: 'Сальто', backflip: 'Сальто назад', spinL: 'Винт', spinR: 'Винт', grab: 'Хват', combo: 'Серия ×{n}!', perfect: 'Идеальный старт!', good: 'Хороший старт!', swallowed: 'Лава проглотила!', spat: 'И выплюнула!', oops: 'Мимо доски!', lost: 'Доска ушла без тебя',
    slapped: 'Шлёпанцем по затылку!', slap: 'Точно в цель!', hen: 'Куры! Сделай трюк!', dodge: 'Увернулся!', wake: 'В потоке!', lastS: 'Лава рядом!', bridge: 'Доски падают!',
    place1: '1-е место!', place2: '2-е место!', place3: '3-е место!', placeN: '{n}-е место',
    winT: 'ПОБЕДА!', podT: 'НА ПЬЕДЕСТАЛЕ!', endT: 'ФИНИШ!', outT: 'ЛАВА ДОГНАЛА', outS: 'Ты ушёл от неё на {m} м', p2win: 'Победа за тобой, {name}!', time: 'Время', best: 'Лучший отрезок', leg: '{t} ({n}-й)', tricks: 'Лучший трюк', noTrick: 'без трюков', speed: 'Самая большая скорость', kmh: '{n} км/ч', dist: 'Дистанция', coins: 'Монеты', overs: 'Обгоны', again: 'Ещё круче: {rank}', next: 'Дальше: {name}', yourPlace: 'Место',
    hintMove: '{a} — рулить', hintJump: '{a} — прыжок, держи и отпусти', hintJumpT: 'Прыжок: держи и отпусти', hintDrift: '{a} — занос: искры дают рывок', hintTrick: 'В воздухе {a} и стрелка: трюк', hintItem: '{a} — пустить подарок в дело', hintStart: 'Зажми {a} на счёт «1»',
    keysMove: 'A/D', keysJump: 'Пробел', keysDrift: 'Shift', keysItem: 'E', stick: 'Джойстик', touchJump: 'Прыжок', touchDrift: 'Рывок', touchItem: 'Рука',
  },
  en: {
    go: 'GO!', start: 'START', finish: 'FINISH', t1: 'Ash Descent', t2: 'Ice Ridge', t3: 'Gold Mine', endless: 'Endless', sub1: 'From the crater to a sunset beach', sub2: 'Ice, snow and northern lights', sub3: 'Rails, saws and the giant wheel', subE: 'Get as far from the lava as you can', m: 'm', player2: 'Player 2',
    flip: 'Flip', backflip: 'Backflip', spinL: 'Spin', spinR: 'Spin', grab: 'Grab', combo: 'Combo ×{n}!', perfect: 'Perfect start!', good: 'Good start!', swallowed: 'Swallowed by lava!', spat: 'And spat out!', oops: 'Missed the board!', lost: 'The board left without you',
    slapped: 'Slapped by a flip-flop!', slap: 'Bullseye!', hen: 'Hens! Do a trick!', dodge: 'Dodged!', wake: 'Slipstream!', lastS: 'Lava is close!', bridge: 'The planks are falling!',
    place1: '1st place!', place2: '2nd place!', place3: '3rd place!', placeN: 'Place {n}',
    winT: 'VICTORY!', podT: 'ON THE PODIUM!', endT: 'FINISH!', outT: 'THE LAVA GOT YOU', outS: 'You kept ahead of it for {m} m', p2win: 'Victory is yours, {name}!', time: 'Time', best: 'Best stretch', leg: '{t} (no. {n})', tricks: 'Best trick', noTrick: 'no tricks', speed: 'Top speed', kmh: '{n} km/h', dist: 'Distance', coins: 'Coins', overs: 'Overtakes', again: 'Tougher: {rank}', next: 'Next: {name}', yourPlace: 'Place',
    hintMove: '{a} — steer', hintJump: '{a} — jump: hold, then let go', hintJumpT: 'Jump: hold, then let go', hintDrift: '{a} — drift: sparks give a boost', hintTrick: 'In the air {a} and a direction: trick', hintItem: '{a} — use your gift', hintStart: 'Hold {a} when it says “1”',
    keysMove: 'A/D', keysJump: 'Space', keysDrift: 'Shift', keysItem: 'E', stick: 'Stick', touchJump: 'Jump', touchDrift: 'Dash', touchItem: 'Hand',
  },
});
export type Key = Parameters<typeof s>[0];
