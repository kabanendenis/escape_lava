import { afterAll, describe, expect, it, vi } from 'vitest';
import { ru } from '../../locales/ru';
import { en } from '../../locales/en';
import { formatNumber, getLang, onLangChange, setLang, t } from './index';
import { MENU_KEYS, cycleMenuLanguage, getMenuLanguage, menuText } from '../../game/ui/menuLanguage';
import { MODES } from '../../modes/registry';
import { MODE_CATEGORIES } from '../../modes/types';
import { SKINS } from '../../game/config/SkinsConfig';
import { DECORATIONS } from '../../game/config/DecorationsConfig';

afterAll(() => {
  setLang('ru');
});

describe('locale parity', () => {
  it('ru and en key sets are identical', () => {
    const ruKeys = Object.keys(ru).sort();
    const enKeys = Object.keys(en).sort();
    const missingInEn = ruKeys.filter((key) => !(key in en));
    const missingInRu = enKeys.filter((key) => !(key in ru));
    expect(missingInRu, `keys missing in ru: ${missingInRu.join(', ')}`).toEqual([]);
    expect(missingInEn, `keys missing in en: ${missingInEn.join(', ')}`).toEqual([]);
    expect(enKeys).toEqual(ruKeys);
  });

  it('has no empty values and no forbidden branding', () => {
    for (const [localeName, dict] of [
      ['ru', ru],
      ['en', en],
    ] as const) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value.trim(), `${localeName} ${key} is empty`).not.toBe('');
        expect(`${key} ${value}`.toLowerCase(), `${localeName} ${key} has forbidden branding`).not.toContain('skibidi');
      }
    }
  });

  it('covers every registry mode, category and setup key in both locales', () => {
    const required = new Set<string>(['app.title']);
    for (const category of MODE_CATEGORIES) {
      required.add(category.titleKey);
      required.add(category.descriptionKey);
    }
    for (const mode of MODES) {
      required.add(mode.titleKey);
      required.add(mode.descriptionKey);
      for (const option of mode.setup) {
        if ('labelKey' in option) {
          required.add(option.labelKey);
          if (option.kind === 'segmented') {
            for (const value of option.values) required.add(value.labelKey);
          }
        }
      }
    }
    for (const key of required) {
      expect(ru[key], `ru missing ${key}`).toBeTypeOf('string');
      expect(en[key], `en missing ${key}`).toBeTypeOf('string');
    }
  });

  it('covers every skin and decoration nameKey in both locales', () => {
    const skinKeys = SKINS.flatMap((skin) =>
      skin.nameKey && skin.descriptionKey ? [skin.nameKey, skin.descriptionKey] : [],
    );
    const decorKeys = DECORATIONS.flatMap((decor) => [decor.nameKey, decor.descriptionKey]);
    for (const key of [...skinKeys, ...decorKeys]) {
      expect(ru[key], `ru missing ${key}`).toBeTypeOf('string');
      expect(en[key], `en missing ${key}`).toBeTypeOf('string');
    }
  });
});

describe('language switching', () => {
  it('switches hub strings, placeholders and numbers fully', () => {
    setLang('ru');
    expect(getLang()).toBe('ru');
    expect(t('nav.play')).toBe('Играть');
    expect(t('profile.achievementsProgress', { unlocked: 3, total: 10 })).toBe('3 из 10');
    expect(formatNumber(1024)).toMatch(/\s/);

    setLang('en');
    expect(getLang()).toBe('en');
    expect(t('nav.play')).toBe('Play');
    expect(t('profile.achievementsProgress', { unlocked: 3, total: 10 })).toBe('3 of 10');
    expect(formatNumber(1024)).toContain(',');
  });

  it('notifies listeners and supports unsubscribe', () => {
    const listener = vi.fn();
    setLang('ru');
    const off = onLangChange(listener);
    setLang('en');
    expect(listener).toHaveBeenCalledWith('en');
    off();
    setLang('ru');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('legacy menu bridge resolves every key in both languages', () => {
    for (const key of MENU_KEYS) {
      expect(ru[`menu.${key}`], `ru missing menu.${key}`).toBeTypeOf('string');
      expect(en[`menu.${key}`], `en missing menu.${key}`).toBeTypeOf('string');
    }
    setLang('ru');
    expect(menuText('shop', 'Магазин')).toBe('Магазин');
    setLang('en');
    expect(menuText('shop', 'Магазин')).toBe('Shop');
    expect(getMenuLanguage()).toBe('en');
    cycleMenuLanguage();
    expect(getMenuLanguage()).toBe('ru');
    expect(menuText('aiTipLegends', 'fallback')).not.toBe('fallback');
  });
});
