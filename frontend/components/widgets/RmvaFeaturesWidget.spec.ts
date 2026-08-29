import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, ref, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import { defaultFeature } from '../../database/rmvaEditDescriptors';
import RmvaFeaturesWidget from './RmvaFeaturesWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'features', label: 'Features', type: 'array' };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaFeaturesWidget },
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
  store.setRow('system', '1', {
    id: 1,
    name: 'System',
    elements: [null, 'Physical', 'Fire'],
    skillTypes: [null, 'Magic', 'Special'],
    weaponTypes: [null, 'Sword'],
    armorTypes: [null, 'Shield']
  });
  store.setRow('states', '1', { id: 1, name: 'Poison' });
  store.setRow('states', '2', { id: 2, name: 'Sleep' });
  store.setRow('skills', '1', { id: 1, name: 'Attack' });
  store.setRow('skills', '3', { id: 3, name: 'Heal' });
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

describe('RmvaFeaturesWidget', () => {
  it('renders current rows and values without emitting on mount', async () => {
    const { root, emitted } = mountWidget([{ code: 11, dataId: 2, value: 1.5 }]);
    await nextTick();

    expect(root.textContent).toContain('Element Rate');
    expect(root.textContent).toContain('Fire');
    expect(findSelect(root, '[data-field-kind="code"][data-row-index="0"]').value).toBe('11');
    expect(findSelect(root, '[data-field-kind="dataId"][data-row-index="0"]').value).toBe('2');
    expect(findInput(root, '[data-field-kind="value"][data-row-index="0"]').value).toBe('1.5');
    expect(emitted).toHaveLength(0);
  });

  it('switches contextual controls and emits defaultFeature on code change', async () => {
    const { root, emitted } = mountWidget([{ code: 61, dataId: 0, value: 0.2 }]);
    await nextTick();

    await changeSelect(findSelect(root, '[data-field-kind="code"][data-row-index="0"]'), '11');
    expect(findSelect(root, '[data-ref-system="elements"][data-row-index="0"]').value).toBe('1');
    expect(latestArray(emitted)[0]).toEqual(defaultFeature(11));

    await changeSelect(findSelect(root, '[data-field-kind="code"][data-row-index="0"]'), '43');
    expect(findSelect(root, '[data-ref-table="skills"][data-row-index="0"]').value).toBe('1');
    expect(root.querySelector('[data-field-kind="value"][data-row-index="0"]')).toBeNull();
    expect(latestArray(emitted)[0]).toEqual(defaultFeature(43));
  });

  it('emits immutable raw numeric values without scaling', async () => {
    const original = [{ code: 11, dataId: 2, value: 1 }];
    const { root, emitted } = mountWidget(original);
    await nextTick();

    await inputNumber(findInput(root, '[data-field-kind="value"][data-row-index="0"]'), '1.5');

    expect(latestArray(emitted)).toEqual([{ code: 11, dataId: 2, value: 1.5 }]);
    expect(latestArray(emitted)).not.toBe(original);
  });

  it('adds and removes rows', async () => {
    const { root, emitted } = mountWidget([]);
    await nextTick();

    const addButton = root.querySelector('button.rmva-features-widget__button--add');
    if (!(addButton instanceof HTMLButtonElement)) throw new Error('Missing add button');
    addButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([defaultFeature(11)]);

    const removeButton = root.querySelector('button.rmva-features-widget__button--danger');
    if (!(removeButton instanceof HTMLButtonElement)) throw new Error('Missing remove button');
    removeButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([]);
  });

  it('preserves unknown feature codes and fields during unrelated edits', async () => {
    const unknown = { code: 9999, dataId: 7, value: 42, note: 'custom' };
    const { root, emitted } = mountWidget([unknown]);
    await nextTick();

    expect(findSelect(root, '[data-field-kind="code"][data-row-index="0"]').value).toBe('9999');
    expect(findInput(root, '[data-field-kind="dataId"][data-row-index="0"]').value).toBe('7');
    await inputNumber(findInput(root, '[data-field-kind="value"][data-row-index="0"]'), '43');

    expect(latestArray(emitted)).toEqual([{ code: 9999, dataId: 7, value: 43, note: 'custom' }]);
  });
});
