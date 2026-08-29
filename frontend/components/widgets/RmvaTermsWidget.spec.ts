import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import RmvaTermsWidget from './RmvaTermsWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'terms', label: 'Terms', type: 'json', ui: { widget: 'rmva.terms' } };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaTermsWidget },
    setup() {
      const handleUpdate = (value: unknown) => {
        emitted.push(value);
      };
      return { field, modelValue, handleUpdate };
    },
    template: '<Widget :field="field" :model-value="modelValue" @update:model-value="handleUpdate" />'
  });

  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);
  return { root, emitted };
};

const sampleTerms = () => ({
  basic: ['Level', 'HP'],
  params: ['MHP', 'MMP', 'ATK'],
  etypes: ['Weapon', 'Shield'],
  commands: ['Fight', 'Escape'],
  extra: { source: 'system' }
});

const groupKeys = ['basic', 'params', 'etypes', 'commands'] as const;

const inputBySelector = (root: HTMLElement, selector: string): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>(selector);
  if (input === null) throw new Error(`Missing input for selector: ${selector}`);
  return input;
};

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaTermsWidget', () => {
  it('renders labelled text inputs for the current terms and does not emit on mount', async () => {
    const { root, emitted } = mountWidget(sampleTerms());
    await nextTick();

    const text = root.textContent ?? '';
    expect(text).toContain('Basic');
    expect(text).toContain('Params');
    expect(text).toContain('Equip Types');
    expect(text).toContain('Commands');

    const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('input'));
    expect(inputs).toHaveLength(9);
    expect(inputs.map((input) => input.value)).toEqual([
      'Level',
      'HP',
      'MHP',
      'MMP',
      'ATK',
      'Weapon',
      'Shield',
      'Fight',
      'Escape'
    ]);
    expect(emitted).toHaveLength(0);
  });

  it('emits an immutable payload when a nested term changes', async () => {
    const value = sampleTerms();
    const { root, emitted } = mountWidget(value);
    await nextTick();

    const input = inputBySelector(root, 'input[data-group="params"][data-index="2"]');
    input.value = 'Attack';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    const last = emitted[emitted.length - 1];
    expect(last).toEqual({
      ...value,
      params: ['MHP', 'MMP', 'Attack']
    });
    expect(last).not.toBe(value);
    expect(value.params).toEqual(['MHP', 'MMP', 'ATK']);
  });

  it('preserves every group length and untouched indices', async () => {
    const value = sampleTerms();
    const { root, emitted } = mountWidget(value);
    await nextTick();

    const input = inputBySelector(root, 'input[data-group="commands"][data-index="1"]');
    input.value = 'Retreat';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(last).toEqual({
      ...value,
      commands: ['Fight', 'Retreat']
    });
    expect(typeof last).toBe('object');
    expect(last).not.toBeNull();
    expect(Array.isArray(last)).toBe(false);
    if (typeof last !== 'object' || last === null || Array.isArray(last)) return;

    const payload = last as Record<string, unknown>;
    for (const key of groupKeys) {
      expect(Array.isArray(payload[key])).toBe(true);
      expect((payload[key] as unknown[]).length).toBe(value[key].length);
    }
    expect(payload.basic).toEqual(value.basic);
    expect(payload.params).toEqual(value.params);
    expect(payload.etypes).toEqual(value.etypes);
    expect(payload.extra).toBe(value.extra);
  });
});
