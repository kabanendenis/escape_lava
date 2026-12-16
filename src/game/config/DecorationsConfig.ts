import { DecorationDefinition, DecorationId, DecorationSeason } from '../types';

export type { DecorationDefinition, DecorationId, DecorationKind, DecorationSeason } from '../types';

/**
 * Equipable cosmetic overlays (coins only, no ads / real money).
 * Seasonal sets are shown in the shop during their window and stay owned forever.
 * Names/descriptions resolve via `nameKey`/`descriptionKey` (`decor.<id>.title|desc`);
 * `nameRu`/`descriptionRu` are the fallback text with the same RU wording.
 */
export const DECORATIONS: DecorationDefinition[] = [
  // --- Evergreen starter set (always available) ---
  {
    id: 'ember_beanie',
    season: 'evergreen',
    kind: 'hat',
    nameKey: 'decor.ember_beanie.title',
    descriptionKey: 'decor.ember_beanie.desc',
    nameRu: 'Тёплая шапка',
    descriptionRu: 'Шапка с угольком для первых забегов',
    price: 800,
    primaryColor: '#ff5e1a',
    secondaryColor: '#7c2d12',
    accentColor: '#ffb703',
    trailColor: 0xff5e1a,
    glowColor: 0xff8800,
  },
  {
    id: 'ember_trail',
    season: 'evergreen',
    kind: 'trail',
    nameKey: 'decor.ember_trail.title',
    descriptionKey: 'decor.ember_trail.desc',
    nameRu: 'Угольный след',
    descriptionRu: 'Тёмный след с тлеющими искрами',
    price: 1200,
    primaryColor: '#991b1b',
    secondaryColor: '#450a0a',
    accentColor: '#f97316',
    trailColor: 0xdc2626,
    glowColor: 0xf97316,
  },
  {
    id: 'guardian_aura',
    season: 'evergreen',
    kind: 'aura',
    nameKey: 'decor.guardian_aura.title',
    descriptionKey: 'decor.guardian_aura.desc',
    nameRu: 'Обсидиановая аура',
    descriptionRu: 'Спокойное фиолетовое свечение стража',
    price: 2000,
    primaryColor: '#7c3aed',
    secondaryColor: '#2e1065',
    accentColor: '#c084fc',
    trailColor: 0x8b5cf6,
    glowColor: 0xa855f7,
  },
  // --- Winter / New Year set ---
  {
    id: 'frost_hat',
    season: 'winter',
    kind: 'hat',
    nameKey: 'decor.frost_hat.title',
    descriptionKey: 'decor.frost_hat.desc',
    nameRu: 'Морозная шапка',
    descriptionRu: 'Шапка с помпоном и снежинкой',
    price: 1200,
    primaryColor: '#e0f2fe',
    secondaryColor: '#0369a1',
    accentColor: '#38bdf8',
    trailColor: 0xbae6fd,
    glowColor: 0x7dd3fc,
  },
  {
    id: 'new_year_garland',
    season: 'winter',
    kind: 'garland',
    nameKey: 'decor.new_year_garland.title',
    descriptionKey: 'decor.new_year_garland.desc',
    nameRu: 'Новогодняя гирлянда',
    descriptionRu: 'Тёплые огоньки к Новому году',
    price: 1500,
    primaryColor: '#fbbf24',
    secondaryColor: '#14532d',
    accentColor: '#ef4444',
    trailColor: 0xfbbf24,
    glowColor: 0xfde68a,
  },
  {
    id: 'snow_trail',
    season: 'winter',
    kind: 'trail',
    nameKey: 'decor.snow_trail.title',
    descriptionKey: 'decor.snow_trail.desc',
    nameRu: 'Снежный след',
    descriptionRu: 'Лёгкий след белого снега',
    price: 1800,
    primaryColor: '#f8fafc',
    secondaryColor: '#cbd5e1',
    accentColor: '#93c5fd',
    trailColor: 0xf1f5f9,
    glowColor: 0xdbeafe,
  },
  {
    id: 'winter_aura',
    season: 'winter',
    kind: 'aura',
    nameKey: 'decor.winter_aura.title',
    descriptionKey: 'decor.winter_aura.desc',
    nameRu: 'Аура снегопада',
    descriptionRu: 'Холодное сияние вокруг героя',
    price: 2500,
    primaryColor: '#7dd3fc',
    secondaryColor: '#0c4a6e',
    accentColor: '#e0f2fe',
    trailColor: 0x38bdf8,
    glowColor: 0xbae6fd,
  },
  // --- Halloween set ---
  {
    id: 'pumpkin_hat',
    season: 'halloween',
    kind: 'hat',
    nameKey: 'decor.pumpkin_hat.title',
    descriptionKey: 'decor.pumpkin_hat.desc',
    nameRu: 'Тыквенная шапка',
    descriptionRu: 'Тыква со светящейся улыбкой',
    price: 1500,
    primaryColor: '#f97316',
    secondaryColor: '#166534',
    accentColor: '#fde68a',
    trailColor: 0xf97316,
    glowColor: 0xffb703,
  },
  {
    id: 'witch_garland',
    season: 'halloween',
    kind: 'garland',
    nameKey: 'decor.witch_garland.title',
    descriptionKey: 'decor.witch_garland.desc',
    nameRu: 'Паутинная гирлянда',
    descriptionRu: 'Паутина и маленькие летучие мыши',
    price: 1400,
    primaryColor: '#a855f7',
    secondaryColor: '#181026',
    accentColor: '#e9d5ff',
    trailColor: 0xa855f7,
    glowColor: 0xc084fc,
  },
  {
    id: 'ghost_trail',
    season: 'halloween',
    kind: 'trail',
    nameKey: 'decor.ghost_trail.title',
    descriptionKey: 'decor.ghost_trail.desc',
    nameRu: 'Призрачный след',
    descriptionRu: 'Полупрозрачный след привидения',
    price: 1800,
    primaryColor: '#e2e8f0',
    secondaryColor: '#475569',
    accentColor: '#f8fafc',
    trailColor: 0xe2e8f0,
    glowColor: 0xf8fafc,
  },
  {
    id: 'phantom_aura',
    season: 'halloween',
    kind: 'aura',
    nameKey: 'decor.phantom_aura.title',
    descriptionKey: 'decor.phantom_aura.desc',
    nameRu: 'Фантомная аура',
    descriptionRu: 'Мистическое свечение ночного охотника',
    price: 2600,
    primaryColor: '#c084fc',
    secondaryColor: '#3b0764',
    accentColor: '#f0abfc',
    trailColor: 0xa855f7,
    glowColor: 0xe879f9,
  },
  // --- Summer set ---
  {
    id: 'beach_hat',
    season: 'summer',
    kind: 'hat',
    nameKey: 'decor.beach_hat.title',
    descriptionKey: 'decor.beach_hat.desc',
    nameRu: 'Пляжная шляпа',
    descriptionRu: 'Соломенная шляпа для жарких забегов',
    price: 1200,
    primaryColor: '#fde68a',
    secondaryColor: '#b45309',
    accentColor: '#f97316',
    trailColor: 0xfcd34d,
    glowColor: 0xfbbf24,
  },
  {
    id: 'sun_garland',
    season: 'summer',
    kind: 'garland',
    nameKey: 'decor.sun_garland.title',
    descriptionKey: 'decor.sun_garland.desc',
    nameRu: 'Солнечная гирлянда',
    descriptionRu: 'Яркие огоньки летнего вечера',
    price: 1300,
    primaryColor: '#fb923c',
    secondaryColor: '#9a3412',
    accentColor: '#fde68a',
    trailColor: 0xfb923c,
    glowColor: 0xfdba74,
  },
  {
    id: 'solar_trail',
    season: 'summer',
    kind: 'trail',
    nameKey: 'decor.solar_trail.title',
    descriptionKey: 'decor.solar_trail.desc',
    nameRu: 'Солнечный след',
    descriptionRu: 'Тёплый след летнего солнца',
    price: 1700,
    primaryColor: '#fbbf24',
    secondaryColor: '#92400e',
    accentColor: '#fef3c7',
    trailColor: 0xf59e0b,
    glowColor: 0xfcd34d,
  },
  {
    id: 'solar_aura',
    season: 'summer',
    kind: 'aura',
    nameKey: 'decor.solar_aura.title',
    descriptionKey: 'decor.solar_aura.desc',
    nameRu: 'Солнечная аура',
    descriptionRu: 'Золотое сияние жаркого дня',
    price: 2400,
    primaryColor: '#f59e0b',
    secondaryColor: '#78350f',
    accentColor: '#fff7ed',
    trailColor: 0xf59e0b,
    glowColor: 0xfbbf24,
  },
];

export function getDecorationById(id: DecorationId): DecorationDefinition {
  return DECORATIONS.find((d) => d.id === id) ?? DECORATIONS[0];
}

export function getDecorationsBySeason(season: DecorationSeason): DecorationDefinition[] {
  return DECORATIONS.filter((d) => d.season === season);
}

/**
 * Annual shop windows as inclusive `MM-DD` ranges (lexicographic compare works).
 * Winter wraps the year boundary (Dec 1 – Jan 15). Evergreen is always active.
 */
export const SEASON_WINDOWS: Record<Exclude<DecorationSeason, 'evergreen'>, { start: string; end: string }> = {
  winter: { start: '12-01', end: '01-15' },
  halloween: { start: '10-15', end: '11-05' },
  summer: { start: '06-01', end: '08-31' },
};

function monthDay(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${mm}-${dd}`;
}

export function isSeasonActive(season: DecorationSeason, date: Date = new Date()): boolean {
  if (season === 'evergreen') return true;
  const { start, end } = SEASON_WINDOWS[season];
  const today = monthDay(date);
  // Window wraps the new year (start > end), e.g. winter 12-01..01-15.
  return start <= end ? today >= start && today <= end : today >= start || today <= end;
}

/** Active seasons for a date; evergreen is always present and first. */
export function getActiveSeasons(date: Date = new Date()): DecorationSeason[] {
  const seasons: DecorationSeason[] = ['evergreen'];
  if (isSeasonActive('winter', date)) seasons.push('winter');
  if (isSeasonActive('halloween', date)) seasons.push('halloween');
  if (isSeasonActive('summer', date)) seasons.push('summer');
  return seasons;
}

/** The seasonal (non-evergreen) set active on a date, or 'evergreen' outside every window. */
export function getActiveSeason(date: Date = new Date()): DecorationSeason {
  if (isSeasonActive('winter', date)) return 'winter';
  if (isSeasonActive('halloween', date)) return 'halloween';
  if (isSeasonActive('summer', date)) return 'summer';
  return 'evergreen';
}

/** Decorations the shop should offer on a date: evergreen plus the active seasonal set. */
export function getAvailableDecorations(date: Date = new Date()): DecorationDefinition[] {
  const active = new Set(getActiveSeasons(date));
  return DECORATIONS.filter((d) => active.has(d.season));
}
