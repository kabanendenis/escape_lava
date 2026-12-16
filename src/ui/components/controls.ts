import { h } from '../dom.ts';

export interface FieldOptions {
  labelText: string;
  hint?: string;
  invalid?: boolean;
  control: Node;
}

/** .el-field column: label + control + optional hint. */
export function field(options: FieldOptions): HTMLDivElement {
  const classes = ['el-field'];
  if (options.invalid) classes.push('el-field--invalid');
  const parts: Array<Node | string> = [
    h('label', { class: 'el-field__label' }, options.labelText),
    options.control,
  ];
  if (options.hint) {
    parts.push(
      h(
        'p',
        { class: 'el-field__hint', 'data-error': options.invalid ? 'true' : undefined },
        options.hint
      )
    );
  }
  return h('div', { class: classes.join(' ') }, ...parts);
}

export interface SliderOptions {
  labelText: string;
  hint?: string;
  min: number;
  max: number;
  value: number;
  step?: number;
  disabled?: boolean;
  onInput: (value: number) => void;
}

/** Labelled range slider. Keeps --el-slider-fill in sync for the filled track. */
export function sliderField(options: SliderOptions): HTMLDivElement {
  const input = h('input', {
    type: 'range',
    class: 'el-slider',
    min: String(options.min),
    max: String(options.max),
    step: String(options.step ?? 1),
    value: String(options.value),
    disabled: options.disabled === true ? true : undefined,
    'aria-label': options.labelText,
    onInput: () => {
      syncFill();
      options.onInput(Number(input.value));
    },
  });

  function syncFill(): void {
    const span = options.max - options.min;
    const pct = span > 0 ? ((Number(input.value) - options.min) / span) * 100 : 0;
    input.style.setProperty('--el-slider-fill', `${pct.toFixed(1)}%`);
  }
  syncFill();

  return field({ labelText: options.labelText, hint: options.hint, control: input });
}

export interface ToggleOptions {
  labelText: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

/** label.el-toggle > input[role=switch] + span.el-toggle__track + text label. */
export function toggle(options: ToggleOptions): HTMLLabelElement {
  const input = h('input', {
    type: 'checkbox',
    role: 'switch',
    checked: options.checked ? true : undefined,
    disabled: options.disabled === true ? true : undefined,
    onChange: () => options.onChange(input.checked),
  });
  return h(
    'label',
    { class: 'el-toggle' },
    input,
    h('span', { class: 'el-toggle__track', 'aria-hidden': 'true' }),
    h('span', null, options.labelText)
  );
}

export interface StepperOptions {
  value: number;
  min: number;
  max: number;
  ariaLabel: string;
  onChange: (value: number) => void;
}

export interface StepperHandle {
  el: HTMLDivElement;
  setValue(value: number): void;
}

/** .el-stepper with data-step buttons and an output value; disables at bounds. */
export function stepper(options: StepperOptions): StepperHandle {
  let value = clamp(options.value, options.min, options.max);
  const output = h('output', { class: 'el-stepper__value', 'aria-live': 'polite' }, String(value));
  const minus = h(
    'button',
    {
      type: 'button',
      'data-step': '-1',
      'aria-label': `${options.ariaLabel} −`,
      disabled: value <= options.min ? true : undefined,
      onClick: () => setValue(value - 1),
    },
    '−'
  );
  const plus = h(
    'button',
    {
      type: 'button',
      'data-step': '1',
      'aria-label': `${options.ariaLabel} +`,
      disabled: value >= options.max ? true : undefined,
      onClick: () => setValue(value + 1),
    },
    '+'
  );
  const el = h(
    'div',
    { class: 'el-stepper', role: 'group', 'aria-label': options.ariaLabel },
    minus,
    output,
    plus
  );

  function setValue(next: number): void {
    value = clamp(next, options.min, options.max);
    output.textContent = String(value);
    minus.disabled = value <= options.min;
    plus.disabled = value >= options.max;
    options.onChange(value);
  }

  return { el, setValue };
}

export type ProgressVariant = 'accent' | 'info' | 'success' | 'danger';

/** .el-progress with a fill at value01 (0..1). Update via setValue on the returned handle. */
export function progressBar(
  value01: number,
  variant: ProgressVariant = 'accent'
): { el: HTMLDivElement; setValue(next01: number): void } {
  const fill = h('div', { class: 'el-progress__fill' });
  const classes = ['el-progress'];
  if (variant !== 'accent') classes.push(`el-progress--${variant}`);
  const el = h(
    'div',
    {
      class: classes.join(' '),
      role: 'progressbar',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
    },
    fill
  );

  function setValue(next01: number): void {
    const pct = Math.round(clamp(next01, 0, 1) * 100);
    fill.style.width = `${pct}%`;
    el.setAttribute('aria-valuenow', String(pct));
  }
  setValue(value01);
  return { el, setValue };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
