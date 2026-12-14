import { ModeDescriptor, ModeId } from './types';

const AI_LEVELS = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), labelKey: `setup.ai.level${n}` }));

/** Single source of truth for every playable mode. The hub renders ONLY from this list. */
export const MODES: ModeDescriptor[] = [
  {
    id: 'tower',
    category: 'solo',
    icon: 'building-2',
    titleKey: 'mode.tower.title',
    descriptionKey: 'mode.tower.desc',
    setup: [{ kind: 'difficulty', key: 'difficulty' }],
    recordsKey: 'tower',
    recordFormat: 'time',
    engine: 'phaser',
  },
  {
    id: 'daily',
    category: 'solo',
    icon: 'calendar-days',
    titleKey: 'mode.daily.title',
    descriptionKey: 'mode.daily.desc',
    setup: [],
    recordsKey: 'daily',
    recordFormat: 'time',
    engine: 'phaser',
  },
  {
    id: 'endless-tower',
    category: 'solo',
    icon: 'infinity',
    titleKey: 'mode.endlessTower.title',
    descriptionKey: 'mode.endlessTower.desc',
    setup: [{ kind: 'difficulty', key: 'difficulty' }],
    recordsKey: 'endless-tower',
    recordFormat: 'floor',
    engine: 'phaser',
  },
  {
    id: 'slope',
    category: 'arcade',
    icon: 'mountain',
    titleKey: 'mode.slope.title',
    descriptionKey: 'mode.slope.desc',
    setup: [{ kind: 'difficulty', key: 'difficulty' }],
    recordsKey: 'slope',
    recordFormat: 'time',
    engine: 'phaser',
  },
  {
    id: 'run25d',
    category: 'arcade',
    icon: 'zap',
    titleKey: 'mode.run25d.title',
    descriptionKey: 'mode.run25d.desc',
    setup: [],
    recordsKey: 'run25d',
    recordFormat: 'distance',
    engine: 'three',
  },
  {
    id: 'quick-match',
    category: 'versus',
    icon: 'swords',
    titleKey: 'mode.quickMatch.title',
    descriptionKey: 'mode.quickMatch.desc',
    setup: [
      {
        kind: 'segmented',
        key: 'matchType',
        labelKey: 'setup.matchType',
        values: [
          { value: 'arena', labelKey: 'setup.matchType.arena' },
          { value: 'race', labelKey: 'setup.matchType.race' },
        ],
        default: 'arena',
      },
      { kind: 'stepper', key: 'allies', labelKey: 'setup.allies', min: 1, max: 4, default: 1 },
      { kind: 'stepper', key: 'enemies', labelKey: 'setup.enemies', min: 1, max: 4, default: 1 },
      { kind: 'segmented', key: 'aiLevel', labelKey: 'setup.aiLevel', values: AI_LEVELS, default: '2' },
    ],
    recordsKey: 'quick-match',
    recordFormat: 'none',
    engine: 'phaser',
  },
  {
    id: 'championship',
    category: 'versus',
    icon: 'trophy',
    titleKey: 'mode.championship.title',
    descriptionKey: 'mode.championship.desc',
    setup: [
      {
        kind: 'segmented',
        key: 'matchType',
        labelKey: 'setup.matchType',
        values: [
          { value: 'arena', labelKey: 'setup.matchType.arena' },
          { value: 'race', labelKey: 'setup.matchType.race' },
        ],
        default: 'arena',
      },
      {
        kind: 'segmented',
        key: 'format',
        labelKey: 'setup.format',
        values: [
          { value: 'cup', labelKey: 'setup.format.cup' },
          { value: 'custom', labelKey: 'setup.format.custom' },
        ],
        default: 'cup',
      },
      { kind: 'stepper', key: 'allies', labelKey: 'setup.allies', min: 1, max: 4, default: 1 },
      { kind: 'stepper', key: 'enemies', labelKey: 'setup.enemies', min: 1, max: 4, default: 1 },
      { kind: 'segmented', key: 'aiLevel', labelKey: 'setup.aiLevel', values: AI_LEVELS, default: '3' },
    ],
    recordsKey: 'championship',
    recordFormat: 'placement',
    engine: 'phaser',
  },
  {
    id: 'race25d',
    category: 'versus',
    icon: 'flag',
    titleKey: 'mode.race25d.title',
    descriptionKey: 'mode.race25d.desc',
    setup: [],
    recordsKey: 'race25d',
    recordFormat: 'placement',
    engine: 'three',
  },
  {
    id: 'local-versus',
    category: 'versus',
    icon: 'users',
    titleKey: 'mode.localVersus.title',
    descriptionKey: 'mode.localVersus.desc',
    setup: [
      {
        kind: 'segmented',
        key: 'matchType',
        labelKey: 'setup.matchType',
        values: [
          { value: 'arena', labelKey: 'setup.matchType.arena' },
          { value: 'race', labelKey: 'setup.matchType.race' },
        ],
        default: 'arena',
      },
    ],
    recordsKey: 'local-versus',
    recordFormat: 'none',
    engine: 'phaser',
  },
  {
    id: 'workshop',
    category: 'workshop',
    icon: 'hammer',
    titleKey: 'mode.workshop.title',
    descriptionKey: 'mode.workshop.desc',
    setup: [],
    recordsKey: 'workshop',
    recordFormat: 'none',
    engine: 'editor',
  },
];

export function getMode(id: ModeId): ModeDescriptor {
  const mode = MODES.find((m) => m.id === id);
  if (!mode) throw new Error(`Unknown mode ${id}`);
  return mode;
}

export function getModesByCategory(category: ModeDescriptor['category']): ModeDescriptor[] {
  return MODES.filter((m) => m.category === category && !m.hidden);
}
