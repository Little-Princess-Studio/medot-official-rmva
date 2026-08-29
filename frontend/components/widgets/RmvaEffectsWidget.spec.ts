import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, ref, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import { defaultEffect } from '../../database/rmvaEditDescriptors';
import RmvaEffectsWidget from './RmvaEffectsWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'effects', label: 'Effects', type: 'array' };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaEffectsWidget },
    setup() {
      const value = ref(modelValue);
      const onUpdate = (next: unknown) => {
        emitted.push(next);
        value.value = next;
      };
      return { field, value, onUpdate };
    },
    template: '<Widget :field="field" :model-value="value" @update:model-value="onUpdate" />'
  });
  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);
  return { root, emitted };
};

const seed = (): void => {
  const store = useDatabaseStore();
  store.setRow('system', '1', { id: 1, name: 'System', elements: [null, 'Physical', 'Fire'] });
  store.setRow('states', '1', { id: 1, name: 'Poison' });
  store.setRow('states', '2', { id: 2, name: 'Sleep' });
  store.setRow('skills', '1', { id: 1, name: 'Attack' });
  store.setRow('skills', '3', { id: 3, name: 'Heal' });
  store.setRow('common_events', '1', { id: 1, name: 'Door' });
  store.setRow('items', '1', { id: 1, name: 'Potion' });
  store.setRow('enemies', '1', { id: 1, name: 'Slime' });
};

const findSelect = (root: HTMLElement, selector: string): HTMLSelectElement => {
  const node = root.querySelector(selector);
  if (!(node instanceof HTMLSelectElement)) throw new Error(`Missing select: ${selector}`);
  return node;
};

const findInput = (root: HTMLElement, selector: string): HTMLInputElement => {
  const node = root.querySelector(selector);
  if (!(node instanceof HTMLInputElement)) throw new Error(`Missing input: ${selector}`);
  return node;
};

const changeSelect = async (select: HTMLSelectElement, value: string): Promise<void> => {
  select.value = value;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
};

const inputNumber = async (input: HTMLInputElement, value: string): Promise<void> => {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
};

const latestArray = (emitted: unknown[]): unknown[] => {
  const latest = emitted[emitted.length - 1];
  if (!Array.isArray(latest)) throw new Error('Expected array payload');
  return latest;
};

beforeEach(() => {
  setActivePinia(createPinia());
  seed();
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaEffectsWidget', () => {
  it('renders current rows and values without emitting on mount', async () => {
    const { root, emitted } = mountWidget([{ code: 21, dataId: 2, value1: 0.5, value2: 0 }]);
    await nextTick();

    expect(root.textContent).toContain('Add State');
    expect(root.textContent).toContain('Sleep');
    expect(findSelect(root, '[data-field-kind="code"][data-row-index="0"]').value).toBe('21');
    expect(findSelect(root, '[data-field-kind="dataId"][data-row-index="0"]').value).toBe('2');
    expect(findInput(root, '[data-field-kind="value1"][data-row-index="0"]').value).toBe('0.5');
    expect(root.querySelector('[data-field-kind="value2"][data-row-index="0"]')).toBeNull();
    expect(emitted).toHaveLength(0);
  });

  it('switches contextual dataId and value controls on code change', async () => {
    const { root, emitted } = mountWidget([{ code: 11, dataId: 0, value1: 0.5, value2: 20 }]);
    await nextTick();

    await changeSelect(findSelect(root, '[data-field-kind="code"][data-row-index="0"]'), '43');
    expect(findSelect(root, '[data-ref-table="skills"][data-row-index="0"]').value).toBe('1');
    expect(root.querySelector('[data-field-kind="value1"][data-row-index="0"]')).toBeNull();
    expect(root.querySelector('[data-field-kind="value2"][data-row-index="0"]')).toBeNull();
    expect(latestArray(emitted)[0]).toEqual(defaultEffect(43));
  });

  it('emits immutable raw numeric values without scaling', async () => {
    const original = [{ code: 11, dataId: 0, value1: 1, value2: 50 }];
    const { root, emitted } = mountWidget(original);
    await nextTick();

    await inputNumber(findInput(root, '[data-field-kind="value1"][data-row-index="0"]'), '1.5');

    expect(latestArray(emitted)).toEqual([{ code: 11, dataId: 0, value1: 1.5, value2: 50 }]);
    expect(latestArray(emitted)).not.toBe(original);
  });

  it('adds and removes rows', async () => {
    const { root, emitted } = mountWidget([]);
    await nextTick();

    const addButton = root.querySelector('button.rmva-effects-widget__button--add');
    if (!(addButton instanceof HTMLButtonElement)) throw new Error('Missing add button');
    addButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([defaultEffect(11)]);

    const removeButton = root.querySelector('button.rmva-effects-widget__button--danger');
    if (!(removeButton instanceof HTMLButtonElement)) throw new Error('Missing remove button');
    removeButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([]);
  });
});
