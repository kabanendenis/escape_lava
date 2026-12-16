import { back, refresh, registerScreen, type ScreenInstance } from '../../app/router';
import { getLang, setLang, t, type Lang } from '../../core/i18n';
import { getSettings, updateSettings, type PlayerSettings } from '../../core/profile';
import { btn } from '../components/button';
import { field, sliderField, toggle } from '../components/controls';
import { h } from '../dom';
import { FocusScope } from '../focus';

function segmented<T extends string>(options: {
  ariaLabel: string;
  current: T;
  entries: Array<{ value: T; label: string }>;
  onSelect: (value: T) => void;
}): HTMLDivElement {
  const buttons: HTMLButtonElement[] = [];
  const el = h('div', { class: 'el-segmented', role: 'group', 'aria-label': options.ariaLabel });
  for (const entry of options.entries) {
    const button = h(
      'button',
      {
        type: 'button',
        'aria-pressed': entry.value === options.current ? 'true' : 'false',
        onClick: (event: Event) => {
          const target = event.currentTarget as HTMLButtonElement;
          for (const item of buttons) item.setAttribute('aria-pressed', 'false');
          target.setAttribute('aria-pressed', 'true');
          options.onSelect(entry.value);
        },
      },
      entry.label,
    );
    buttons.push(button);
    el.append(button);
  }
  return el;
}

function createSettingsScreen(): ScreenInstance {
  const settings = getSettings();

  const backButton = btn({
    variant: 'ghost',
    iconName: 'arrow-left',
    label: t('nav.back'),
    onClick: () => back(),
  });

  const languageField = field({
    labelText: t('settings.language'),
    hint: t('settings.languageHint'),
    control: segmented({
      ariaLabel: t('settings.language'),
      current: getLang(),
      entries: [
        { value: 'ru' as Lang, label: t('settings.language.ru') },
        { value: 'en' as Lang, label: t('settings.language.en') },
      ],
      onSelect: (lang) => {
        if (lang === getLang()) return;
        setLang(lang);
        updateSettings({ lang });
        refresh();
      },
    }),
  });

  const themeField = field({
    labelText: t('settings.theme'),
    control: segmented({
      ariaLabel: t('settings.theme'),
      current: settings.theme,
      entries: [
        { value: 'obsidian' as PlayerSettings['theme'], label: t('settings.theme.obsidian') },
        { value: 'bright' as PlayerSettings['theme'], label: t('settings.theme.bright') },
      ],
      onSelect: (theme) => updateSettings({ theme }),
    }),
  });

  const reduceMotion = h(
    'div',
    { class: 'el-stack el-stack--sm' },
    toggle({
      labelText: t('settings.reduceMotion'),
      checked: settings.reduceMotion,
      onChange: (checked) => updateSettings({ reduceMotion: checked }),
    }),
    h('p', { class: 'el-caption' }, t('settings.reduceMotionHint')),
  );

  const musicSlider = sliderField({
    labelText: t('settings.musicVolume'),
    min: 0,
    max: 100,
    step: 5,
    value: Math.round(settings.musicVolume * 100),
    onInput: (value) => updateSettings({ musicVolume: value / 100 }),
  });

  const sfxSlider = sliderField({
    labelText: t('settings.sfxVolume'),
    min: 0,
    max: 100,
    step: 5,
    value: Math.round(settings.sfxVolume * 100),
    onInput: (value) => updateSettings({ sfxVolume: value / 100 }),
  });

  // No danger zone: profile/storage expose no safe progress-reset API.
  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t('settings.title') },
    h(
      'header',
      { class: 'el-screen__header' },
      h(
        'div',
        null,
        h('p', { class: 'el-overline' }, t('app.title')),
        h('h1', { class: 'el-title' }, t('settings.title')),
      ),
    ),
    h(
      'div',
      { class: 'el-screen__body' },
      h('div', { class: 'el-stack' }, languageField, themeField, reduceMotion, musicSlider, sfxSlider),
    ),
    h('footer', { class: 'el-screen__footer' }, backButton),
  );

  const scope = new FocusScope(el, { initialFocus: backButton, onBack: () => back() });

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
  registerScreen('settings', () => createSettingsScreen());
}
