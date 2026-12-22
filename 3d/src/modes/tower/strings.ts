// Every word of the tower, in both languages.
import { defineStrings } from '../../core/i18n';
export const s = defineStrings({
  ru: {
    c1: 'Подвал великана', c2: 'Ледяные часы', c3: 'Небесный сад', c4: 'Сердце машины',
    l1: 'Первые ступени', l2: 'Молоты и блины', l3: 'Рука из стены',
    l4: 'Полдень на снегу', l5: 'Большие стрелки', l6: 'Лестница падает',
    l7: 'Грибы и ветер', l8: 'Лавовые шторы', l9: 'Сад дрожит',
    l10: 'Шестерёнки', l11: 'Полный ход', l12: 'Последний бросок',
    endless: 'Бесконечная башня', daily: 'Забег дня',
    goals: 'Приди первым и найди 3 тайника!', goalsAlone: 'Успей за {t} и найди 3 тайника!', mercy: 'Держи лишнее сердце. Теперь получится!', goalsEndless: 'Лезь, пока лезется',
    magnus: 'Магнус',
    m1: 'КТО ТОПАЕТ ПО МОЕЙ БАШНЕ? Я ТОЛЬКО ЗАСНУЛ!', m2: 'БР-Р! ЗАКРОЙТЕ ОКНО! ИЛИ Я ЗАТОПЛЮ ВСЁ ЛАВОЙ!', m3: 'МОИ ЦВЕТОЧКИ! НЕ ТОПТАТЬ!', m4: 'РУКИ ПРОЧЬ ОТ МОИХ ШЕСТЕРЁНОК!', mFinale: 'НУ ВСЁ. СЕЙЧАС ПРИХЛОПНУ!', mEscape: 'СТОЙ! ВЕРНИ МОЮ БАШНЮ!', mEndless: 'НАВЕРХУ НИЧЕГО НЕТ! ЧЕСТНО!',
    hJump: '{k} — прыжок', hDouble: '{k} — ещё прыжок прямо в воздухе', hDash: '{k} — рывок, можно и в полёте', hHit: '{k} — пнуть соперника', hSecret: 'Блестит в стороне? Это тайник!', hJet: '{k} — держи, чтобы лететь', hSteer: 'Рули и собирай монеты!',
    ice: 'Ледяная бомба: лава застыла!', boots: 'Пружинные сапоги!', magnet: 'Магнит для монет!', shield: 'Щит!', jetpack: 'Реактивный ранец!',
    pants: 'Штаны дымятся!', pants2: 'Горячо! Очень горячо!', pants3: 'Пятки поджарились!', last: 'Последнее сердце!', heal: '{n} монет — и сердце снова бьётся!', surge: 'ЛАВА ПРЁТ!', hand: 'ОН ПРОСНУЛСЯ!', crystal: 'Тайник {n} из {m}', finish: 'ФИНИШ!', place1: 'Ты первый!', placeN: '{n}-е место', height: '{n} м!', rivalHome: '{n} уже наверху!',
    won: 'ПОБЕГ УДАЛСЯ!', wonDaily: 'ЗАБЕГ ДНЯ ПРОЙДЕН!', lost: 'ЛАВА ДОГНАЛА', lostSub: 'До крыши оставалось {n} м', endTitle: 'ВЫСОТА {n} М', endSub: 'Лава всё равно не наелась',
    time: 'Время', place: 'Место', placeOf: '{a} из {b}', secrets: 'Тайники', third: '1-е место или быстрее {t}', thirdAlone: 'Быстрее {t}', yes: 'Есть!', no: 'Ещё нет', climbed: 'Высота', metres: '{n} м', falls: 'Полёты над лавой', next: 'Дальше: {n}',
  },
  en: {
    c1: 'The Giant’s Cellar', c2: 'The Frozen Clock', c3: 'The Sky Garden', c4: 'The Heart of the Machine',
    l1: 'First Steps', l2: 'Hammers and Pancakes', l3: 'Hand in the Wall',
    l4: 'Noon in the Snow', l5: 'The Big Hands', l6: 'Falling Stairs',
    l7: 'Mushrooms and Wind', l8: 'Lava Curtains', l9: 'The Garden Shakes',
    l10: 'Cogs', l11: 'Full Steam', l12: 'The Last Push',
    endless: 'Endless Tower', daily: 'Run of the Day',
    goals: 'Come first and find 3 secrets!', goalsAlone: 'Beat {t} and find 3 secrets!', mercy: 'Here is an extra heart. You can do it!', goalsEndless: 'Climb while you can',
    magnus: 'Magnus',
    m1: 'WHO IS STOMPING ON MY TOWER? I JUST FELL ASLEEP!', m2: 'BRR! SHUT THE WINDOW! OR I FLOOD THE PLACE WITH LAVA!', m3: 'MY FLOWERS! NO STOMPING!', m4: 'HANDS OFF MY COGS!', mFinale: 'THAT’S IT. TIME TO SWAT!', mEscape: 'STOP! GIVE BACK MY TOWER!', mEndless: 'THERE IS NOTHING UP THERE! HONEST!',
    hJump: '{k} — jump', hDouble: '{k} — jump again in mid-air', hDash: '{k} — dash, even in the air', hHit: '{k} — kick a rival', hSecret: 'Something shines off the path? A secret!', hJet: '{k} — hold it to fly', hSteer: 'Steer and grab the coins!',
    ice: 'Ice bomb: the lava froze!', boots: 'Spring boots!', magnet: 'Coin magnet!', shield: 'Shield!', jetpack: 'Jetpack!',
    pants: 'Smoking trousers!', pants2: 'Hot! Very hot!', pants3: 'Toasted heels!', last: 'Last heart!', heal: '{n} coins, and one heart is back!', surge: 'LAVA SURGE!', hand: 'HE IS AWAKE!', crystal: 'Secret {n} of {m}', finish: 'FINISH!', place1: 'You are first!', placeN: 'Place {n}', height: '{n} m!', rivalHome: '{n} is already up there!',
    won: 'ESCAPED!', wonDaily: 'RUN OF THE DAY DONE!', lost: 'THE LAVA GOT YOU', lostSub: '{n} m to the roof', endTitle: '{n} METRES UP', endSub: 'The lava is still hungry',
    time: 'Time', place: 'Place', placeOf: '{a} of {b}', secrets: 'Secrets', third: '1st place or under {t}', thirdAlone: 'Under {t}', yes: 'Got it!', no: 'Not yet', climbed: 'Height', metres: '{n} m', falls: 'Flights over the lava', next: 'Next: {n}',
  },
});
export const levelName = (n: number): string => s(`l${n}` as 'l1');
export const chapterName = (n: number): string => s(`c${n}` as 'c1');
