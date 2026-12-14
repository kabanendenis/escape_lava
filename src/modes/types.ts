// Shared mode contracts for Escape Lava 4.0. Owned by the orchestrator — do not change shapes without approval.

export type ModeCategory = 'solo' | 'arcade' | 'versus' | 'workshop';

export type ModeId =
  | 'tower'
  | 'daily'
  | 'endless-tower'
  | 'slope'
  | 'run25d'
  | 'quick-match'
  | 'championship'
  | 'race25d'
  | 'local-versus'
  | 'workshop';

export type IconName =
  | 'building-2'
  | 'calendar-days'
  | 'infinity'
  | 'mountain'
  | 'zap'
  | 'swords'
  | 'trophy'
  | 'flag'
  | 'users'
  | 'hammer';

/** Option shown on the Match Setup screen. */
export type SetupOption =
  | { kind: 'difficulty'; key: 'difficulty' }
  | { kind: 'segmented'; key: string; labelKey: string; values: Array<{ value: string; labelKey: string }>; default: string }
  | { kind: 'stepper'; key: string; labelKey: string; min: number; max: number; default: number };

export type SetupValues = Record<string, string | number>;

export interface ModeDescriptor {
  id: ModeId;
  category: ModeCategory;
  icon: IconName;
  /** i18n keys */
  titleKey: string;
  descriptionKey: string;
  /** Options rendered on the Setup screen. Empty = start immediately from the mode card. */
  setup: SetupOption[];
  /** Key used by core/profile records (`getPersonalBest(recordsKey)`). */
  recordsKey: string;
  /** How a record is displayed. */
  recordFormat: 'time' | 'distance' | 'floor' | 'placement' | 'none';
  engine: 'phaser' | 'three' | 'editor';
  /** Hidden modes are kept in the registry but not shown as cards. */
  hidden?: boolean;
}

export const MODE_CATEGORIES: Array<{ id: ModeCategory; titleKey: string; descriptionKey: string }> = [
  { id: 'solo', titleKey: 'category.solo.title', descriptionKey: 'category.solo.desc' },
  { id: 'arcade', titleKey: 'category.arcade.title', descriptionKey: 'category.arcade.desc' },
  { id: 'versus', titleKey: 'category.versus.title', descriptionKey: 'category.versus.desc' },
  { id: 'workshop', titleKey: 'category.workshop.title', descriptionKey: 'category.workshop.desc' },
];
