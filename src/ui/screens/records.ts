import { back, registerScreen, type ScreenInstance } from '../../app/router';
import { formatNumber, t } from '../../core/i18n';
import { getRecords, type RecordEntry } from '../../core/profile';
import { formatTime } from '../../game/utils/storage';
import { MODES } from '../../modes/registry';
import type { ModeDescriptor } from '../../modes/types';
import { btn } from '../components/button';
import { h, icon } from '../dom';
import { FocusScope } from '../focus';

function formatRecordValue(mode: ModeDescriptor, entry: RecordEntry): string {
  switch (mode.recordFormat) {
    case 'time':
      return formatTime(entry.value);
    case 'distance':
      return `${formatNumber(entry.value)} ${t('common.meters')}`;
    case 'floor':
      return `${formatNumber(entry.value)} ${t('common.floors')}`;
    case 'placement':
      return `#${entry.value}`;
    default:
      return String(entry.value);
  }
}

function modeSection(mode: ModeDescriptor): HTMLElement {
  const entries = getRecords(mode.recordsKey, 10);
  const body: HTMLElement =
    entries.length === 0
      ? h(
          'div',
          { class: 'el-stack el-stack--sm' },
          h('p', { class: 'el-muted' }, t('records.noScores')),
          h('p', { class: 'el-caption' }, t('records.emptyHint')),
        )
      : h(
          'div',
          { class: 'el-list' },
          ...entries.map((entry, index) =>
            h(
              'div',
              { class: index === 0 ? 'el-list__row el-list__row--highlight' : 'el-list__row' },
              h('span', { class: 'el-list__rank' }, String(index + 1)),
              h('span', { class: 'el-list__name' }, entry.name),
              h('span', { class: 'el-caption' }, entry.date),
              h('span', { class: 'el-list__value' }, formatRecordValue(mode, entry)),
            ),
          ),
        );

  return h(
    'section',
    { class: 'el-stack el-stack--sm' },
    h(
      'div',
      { class: 'el-row' },
      icon(mode.icon, 20),
      h('h2', { class: 'el-subtitle' }, t(mode.titleKey)),
    ),
    body,
  );
}

function createRecordsScreen(): ScreenInstance {
  const backButton = btn({
    variant: 'ghost',
    iconName: 'arrow-left',
    label: t('nav.back'),
    onClick: () => back(),
  });

  const el = h(
    'section',
    { class: 'el-screen', 'aria-label': t('records.title') },
    h(
      'header',
      { class: 'el-screen__header' },
      h(
        'div',
        null,
        h('p', { class: 'el-overline' }, t('app.title')),
        h('h1', { class: 'el-title' }, t('records.title')),
      ),
    ),
    h(
      'div',
      { class: 'el-screen__body' },
      h(
        'div',
        { class: 'el-stack el-stack--lg' },
        h('p', { class: 'el-muted' }, t('records.subtitle')),
        ...MODES.filter((mode) => mode.recordFormat !== 'none' && !mode.hidden).map(modeSection),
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
  registerScreen('records', () => createRecordsScreen());
}
