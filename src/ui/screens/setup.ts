import { launchMode } from '../../app/launcher';
import { navigate, registerScreen } from '../../app/router';
import type { ScreenInstance, ScreenParams } from '../../app/router';
import { t } from '../../core/i18n';
import { DifficultyLevel } from '../../game/types/game.types';
import { getMode } from '../../modes/registry';
import { MODE_CATEGORIES } from '../../modes/types';
import type { ModeDescriptor, ModeId, SetupValues } from '../../modes/types';
import { btn } from '../components/button';
import { field, stepper } from '../components/controls';
import { h } from '../dom';
import { FocusScope } from '../focus';

const DIFFICULTY_ORDER: DifficultyLevel[] = [
  DifficultyLevel.VERY_EASY,
  DifficultyLevel.EASY,
  DifficultyLevel.NORMAL,
  DifficultyLevel.HARD,
  DifficultyLevel.HARDCORE,
  DifficultyLevel.EXTREME,
];

interface SegmentedValue {
  value: string;
  label: string;
}

function segmentedControl(options: {
  label: string;
  values: SegmentedValue[];
  value: string;
  onChange: (value: string) => void;
}): HTMLDivElement {
  let current = options.value;
  const buttons: Array<{ value: string; el: HTMLButtonElement }> = [];

  function refresh(): void {
    for (const { value, el } of buttons) {
      el.setAttribute('aria-pressed', value === current ? 'true' : 'false');
    }
  }

  const el = h(
    'div',
    { class: 'el-segmented', role: 'group', 'aria-label': options.label },
    ...options.values.map((option) => {
      const button = h(
        'button',
        {
          type: 'button',
          'aria-pressed': option.value === current ? 'true' : 'false',
          onClick: () => {
            current = option.value;
            refresh();
            options.onChange(option.value);
          },
        },
        option.label,
      );
      buttons.push({ value: option.value, el: button });
      return button;
    }),
  );
  return el;
}

function lookupMode(params: ScreenParams): ModeDescriptor | null {
  const modeId = params.modeId;
  if (typeof modeId !== 'string' || !modeId) return null;
  try {
    return getMode(modeId as ModeId);
  } catch {
    return null;
  }
}

function createSetupScreen(params: ScreenParams): ScreenInstance {
  const mode = lookupMode(params);

  const goPlay = (): void => {
    navigate('play', mode ? { category: mode.category } : {});
  };

  const backButton = btn({
    variant: 'secondary',
    iconName: 'arrow-left',
    label: t('nav.back'),
    onClick: () => goPlay(),
  });

  if (!mode) {
    const emptyEl = h(
      'section',
      { class: 'el-screen', 'aria-label': t('setup.title') },
      h(
        'header',
        { class: 'el-screen__header' },
        h('h1', { class: 'el-title' }, t('setup.title')),
      ),
      h(
        'div',
        { class: 'el-screen__body' },
        h(
          'div',
          { class: 'el-screen__inner' },
          h('p', { class: 'el-body' }, t('common.empty')),
        ),
      ),
      h('footer', { class: 'el-screen__footer' }, backButton),
    );
    const emptyScope = new FocusScope(emptyEl, {
      initialFocus: backButton,
      onBack: () => goPlay(),
    });
    return {
      el: emptyEl,
      mount(): void {
        emptyScope.attach();
      },
      unmount(): void {
        emptyScope.detach();
      },
    };
  }

  const values: SetupValues = {};
  const fieldEls: HTMLElement[] = [];

  for (const option of mode.setup) {
    switch (option.kind) {
      case 'difficulty': {
        values.difficulty = DifficultyLevel.NORMAL;
        fieldEls.push(
          field({
            labelText: t('setup.difficulty'),
            control: segmentedControl({
              label: t('setup.difficulty'),
              values: DIFFICULTY_ORDER.map((level) => ({
                value: level,
                label: t(`difficulty.${level}`),
              })),
              value: DifficultyLevel.NORMAL,
              onChange: (value) => {
                values.difficulty = value;
              },
            }),
          }),
        );
        break;
      }
      case 'segmented': {
        values[option.key] = option.default;
        fieldEls.push(
          field({
            labelText: t(option.labelKey),
            control: segmentedControl({
              label: t(option.labelKey),
              values: option.values.map((entry) => ({
                value: entry.value,
                label: t(entry.labelKey),
              })),
              value: option.default,
              onChange: (value) => {
                values[option.key] = value;
              },
            }),
          }),
        );
        break;
      }
      case 'stepper': {
        values[option.key] = option.default;
        const handle = stepper({
          value: option.default,
          min: option.min,
          max: option.max,
          ariaLabel: t(option.labelKey),
          onChange: (value) => {
            values[option.key] = value;
          },
        });
        fieldEls.push(field({ labelText: t(option.labelKey), control: handle.el }));
        break;
      }
    }
  }

  const startButton = btn({
    variant: 'primary',
    size: 'lg',
    primary: true,
    iconName: 'play',
    label: t('setup.start'),
    onClick: () => launchMode(mode.id, { ...values }),
  });

  const category = MODE_CATEGORIES.find((c) => c.id === mode.category);

  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t(mode.titleKey) },
    h(
      'header',
      { class: 'el-screen__header' },
      h(
        'div',
        { class: 'el-stack el-stack--sm' },
        ...(category ? [h('p', { class: 'el-overline' }, t(category.titleKey))] : []),
        h('h1', { class: 'el-title' }, t(mode.titleKey)),
        h('p', { class: 'el-caption' }, t(mode.descriptionKey)),
      ),
    ),
    h(
      'div',
      { class: 'el-screen__body' },
      h('div', { class: 'el-screen__inner el-stack' }, ...fieldEls),
    ),
    h(
      'footer',
      { class: 'el-screen__footer' },
      h('div', { class: 'el-screen__inner el-row el-row--between' }, backButton, startButton),
    ),
  );

  const scope = new FocusScope(el, {
    initialFocus: startButton,
    onBack: () => goPlay(),
  });

  return {
    el,
    mount(): void {
      scope.attach();
    },
    unmount(): void {
      scope.detach();
    },
  };
}

export function register(): void {
  registerScreen('setup', (params) => createSetupScreen(params));
}
