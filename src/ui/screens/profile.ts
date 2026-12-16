import { back, navigate, registerScreen, type ScreenInstance } from '../../app/router';
import { formatNumber, t } from '../../core/i18n';
import { getProfileSummary } from '../../core/profile';
import { TROPHY_AXES } from '../../game/config/GearConfig';
import { ACHIEVEMENTS, getSkinById } from '../../game/config/SkinsConfig';
import { getAchievements, getSelectedSkin, getUnlockedWeapons } from '../../game/utils/storage';
import { MODES } from '../../modes/registry';
import { btn } from '../components/button';
import { card } from '../components/card';
import { skinPreview } from '../components/skinPreview';
import { progressBar } from '../components/controls';
import { h, icon } from '../dom';
import { FocusScope } from '../focus';

function weaponTitle(id: string, fallback: string): string {
  const key = `weapon.${id}.title`;
  const translated = t(key);
  return translated === key ? fallback : translated;
}

function createProfileScreen(): ScreenInstance {
  const summary = getProfileSummary();
  const unlockedAchievements = new Set(getAchievements());
  const unlockedWeapons = new Set(getUnlockedWeapons());
  const lastMode = summary.lastModeId
    ? MODES.find((mode) => mode.id === summary.lastModeId)
    : undefined;
  const skin = getSkinById(getSelectedSkin());
  const skinNameKey = skin.nameKey ?? `skin.${skin.id}.title`;
  const skinName = t(skinNameKey) !== skinNameKey ? t(skinNameKey) : skin.nameRu;
  const skinDescKey = skin.descriptionKey ?? `skin.${skin.id}.desc`;
  const skinDesc = t(skinDescKey) !== skinDescKey ? t(skinDescKey) : skin.descriptionRu;

  const backButton = btn({
    variant: 'ghost',
    iconName: 'arrow-left',
    label: t('nav.back'),
    onClick: () => back(),
  });

  const xpBar = progressBar(summary.xpToNext > 0 ? summary.xp / summary.xpToNext : 0);

  const achievementCards = ACHIEVEMENTS.map((achievement) => {
    const unlocked = unlockedAchievements.has(achievement.id);
    return card({
      title: t(`achievement.${achievement.id}.title`),
      desc: t(`achievement.${achievement.id}.desc`),
      media: unlocked ? 'medal' : 'lock',
      locked: !unlocked,
      badge: unlocked
        ? { text: t('common.owned'), variant: 'success' }
        : { text: t('common.locked'), variant: 'neutral' },
    });
  });

  const trophyCards = TROPHY_AXES.map((axe) => {
    const owned = unlockedWeapons.has(axe.id);
    return card({
      title: weaponTitle(axe.id, axe.nameRu),
      media: 'axe',
      locked: !owned,
      badge: owned
        ? { text: t('common.owned'), variant: 'success' }
        : { text: t('common.locked'), variant: 'neutral' },
    });
  });

  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t('profile.title') },
    h(
      'header',
      { class: 'el-screen__header' },
      h(
        'div',
        null,
        h('p', { class: 'el-overline' }, t('app.title')),
        h('h1', { class: 'el-title' }, t('profile.title')),
      ),
    ),
    h(
      'div',
      { class: 'el-screen__body' },
      h(
        'div',
        { class: 'el-stack el-stack--lg' },
        h(
          'div',
          { class: 'el-stack el-stack--sm' },
          h('h2', { class: 'el-title' }, summary.name.trim() || t('profile.unnamed')),
          h(
            'div',
            { class: 'el-row' },
            h('span', null, `${t('profile.level')} ${summary.level}`),
            h(
              'span',
              { class: 'el-row' },
              icon('coins', 18),
              h('span', { class: 'el-num' }, formatNumber(summary.coins)),
              h('span', { class: 'el-muted' }, t('common.coins')),
            ),
          ),
          xpBar.el,
          h(
            'p',
            { class: 'el-caption' },
            `${t('profile.xp')}: ${formatNumber(summary.xp)} / ${formatNumber(summary.xpToNext)}`,
          ),
        ),
        h(
          'section',
          { class: 'el-stack el-stack--sm' },
          h('h2', { class: 'el-subtitle' }, t('profile.currentSkin')),
          h(
            'div',
            { class: 'el-row' },
            h(
              'div',
              {
                style:
                  'width:9rem;flex:none;border-radius:var(--el-radius-md);background:var(--el-surface-2);display:flex;align-items:center;justify-content:center;padding:var(--el-space-2);',
              },
              skinPreview(skin, '6rem'),
            ),
            h(
              'div',
              { class: 'el-stack el-stack--sm' },
              h('p', { class: 'el-title' }, skinName),
              h('p', { class: 'el-caption' }, skinDesc),
              btn({
                variant: 'secondary',
                size: 'sm',
                iconName: 'shirt',
                label: t('profile.changeSkin'),
                onClick: () => navigate('arsenal', { tab: 'skins' }),
              }),
            ),
          ),
        ),
        h(
          'section',
          { class: 'el-stack el-stack--sm' },
          h(
            'div',
            { class: 'el-row el-row--between' },
            h('h2', { class: 'el-subtitle' }, t('profile.achievements')),
            h(
              'span',
              { class: 'el-caption' },
              t('profile.achievementsProgress', {
                unlocked: summary.achievementsUnlocked,
                total: summary.achievementsTotal,
              }),
            ),
          ),
          h('div', { class: 'el-grid' }, ...achievementCards),
        ),
        h(
          'section',
          { class: 'el-stack el-stack--sm' },
          h('h2', { class: 'el-subtitle' }, t('menu.trophyAxes')),
          h('div', { class: 'el-grid' }, ...trophyCards),
        ),
        h(
          'section',
          { class: 'el-stack el-stack--sm' },
          h('h2', { class: 'el-subtitle' }, t('profile.lastMode')),
          h('p', { class: 'el-body' }, lastMode ? t(lastMode.titleKey) : t('common.empty')),
        ),
      ),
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
  registerScreen('profile', () => createProfileScreen());
}
