import { AchievementDefinition, AchievementId, SkinDefinition, SkinId } from '../types';

export const SKINS: SkinDefinition[] = [
  {
    id: 'cyber',
    nameRu: 'Кибер-раннер',
    descriptionRu: 'Неоновый визор и плазменный шарф',
    price: 0,
    primaryColor: '#00f5d4',
    secondaryColor: '#1d243b',
    accentColor: '#38bdf8',
    trailColor: 0x00f5d4,
    glowColor: 0x38bdf8,
  },
  {
    id: 'magma',
    nameRu: 'Магма-рыцарь',
    descriptionRu: 'Обсидиановая броня и огненный шлем',
    price: 25,
    primaryColor: '#ff5e1a',
    secondaryColor: '#2b1414',
    accentColor: '#ffb703',
    trailColor: 0xff5e1a,
    glowColor: 0xff8800,
  },
  {
    id: 'ninja',
    nameRu: 'Неон-ниндзя',
    descriptionRu: 'Тень башни с алой повязкой',
    price: 50,
    primaryColor: '#c77dff',
    secondaryColor: '#161026',
    accentColor: '#ff2a6d',
    trailColor: 0xc77dff,
    glowColor: 0xff2a6d,
  },
  {
    id: 'astro_cat',
    nameRu: 'Астро-кот',
    descriptionRu: 'Космо-шлем с ушками и реактивный след',
    price: 80,
    primaryColor: '#ffd166',
    secondaryColor: '#e2e8f0',
    accentColor: '#38bdf8',
    trailColor: 0xffd166,
    glowColor: 0xffe699,
  },
  {
    id: 'skeleton',
    nameRu: 'Ретро-скелет',
    descriptionRu: 'Легенда v1 в неоновом апгрейде!',
    price: 120,
    primaryColor: '#39ff14',
    secondaryColor: '#f1f5f9',
    accentColor: '#22c55e',
    trailColor: 0x39ff14,
    glowColor: 0x4ade80,
  },
  {
    id: 'phoenix',
    nameRu: 'Феникс',
    descriptionRu: 'Сияющие крылья и солнечное пламя',
    price: 200,
    primaryColor: '#ffbe0b',
    secondaryColor: '#fff3c4',
    accentColor: '#ff006e',
    trailColor: 0xffbe0b,
    glowColor: 0xff006e,
  },
];

export function getSkinById(id: SkinId): SkinDefinition {
  return SKINS.find((skin) => skin.id === id) ?? SKINS[0];
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'first_win',
    nameRu: 'Первый побег',
    descriptionRu: 'Впервые доберитесь до вершины башни',
    rewardCoins: 15,
    icon: '🏁',
  },
  {
    id: 'untouchable',
    nameRu: 'Неприкосновенный',
    descriptionRu: 'Пройдите башню без единого урона',
    rewardCoins: 30,
    icon: '🛡️',
  },
  {
    id: 'coin_collector',
    nameRu: 'Коллекционер монет',
    descriptionRu: 'Соберите 20 монет за один забег',
    rewardCoins: 25,
    icon: '🪙',
  },
  {
    id: 'combo_master',
    nameRu: 'Мастер комбо',
    descriptionRu: 'Соберите комбо x8',
    rewardCoins: 25,
    icon: '⚡',
  },
  {
    id: 'sky_climber',
    nameRu: 'Покоритель неба',
    descriptionRu: 'Поднимитесь выше 100 этажа',
    rewardCoins: 35,
    icon: '☁️',
  },
  {
    id: 'hardcore_win',
    nameRu: 'Хардкорная легенда',
    descriptionRu: 'Победите на хардкорной сложности',
    rewardCoins: 60,
    icon: '💀',
  },
  {
    id: 'skin_buyer',
    nameRu: 'Новый образ',
    descriptionRu: 'Купите любой скин в магазине',
    rewardCoins: 15,
    icon: '✨',
  },
  {
    id: 'zombie_slayer',
    nameRu: 'Охотник на зомби',
    descriptionRu: 'Победите 5 зомби за один забег',
    rewardCoins: 25,
    icon: '🧟',
  },
  {
    id: 'extreme_win',
    nameRu: 'Повелитель экстрима',
    descriptionRu: 'Пройдите Экстремальный уровень',
    rewardCoins: 100,
    icon: '🔥',
  },
  {
    id: 'level_creator',
    nameRu: 'Архитектор башни',
    descriptionRu: 'Создайте и сохраните свой уровень',
    rewardCoins: 20,
    icon: '🧱',
  },
  {
    id: 'slope_runner',
    nameRu: 'Покоритель склона',
    descriptionRu: 'Сбегите от лавы по склону горы',
    rewardCoins: 25,
    icon: '🏔️',
  },
  {
    id: 'pvp_champion',
    nameRu: 'Чемпион арены',
    descriptionRu: 'Победите соперника в PvP-бою',
    rewardCoins: 40,
    icon: '⚔️',
  },
  {
    id: 'axe_master',
    nameRu: 'Властелин топора',
    descriptionRu: 'Купите или выбейте любой боевой топор',
    rewardCoins: 30,
    icon: '🪓',
  },
];

export function getAchievementById(id: AchievementId): AchievementDefinition {
  return ACHIEVEMENTS.find((achievement) => achievement.id === id) ?? ACHIEVEMENTS[0];
}
