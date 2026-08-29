import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, ref, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import { defaultDropItem } from '../../database/rmvaEditDescriptors';
import RmvaDropsWidget from './RmvaDropsWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'dropItems', label: 'Drops', type: 'array' };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaDropsWidget },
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
  store.setRow('skills', '1', { id: 1, name: 'Attack' });
  store.setRow('items', '1', { id: 1, name: 'Potion' });
  store.setRow('items', '2', { id: 2, name: 'Elixir' });
  store.setRow('weapons', '1', { id: 1, name: 'Sword' });
  store.setRow('armors', '1', { id: 1, name: 'Shield' });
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

describe('RmvaDropsWidget', () => {
  it('renders current rows and values without emitting on mount', async () => {
    const { root, emitted } = mountWidget([{ kind: 1, dataId: 2, denominator: 5 }]);
    await nextTick();

    expect(root.textContent).toContain('Elixir');
    expect(findSelect(root, '[data-field-kind="kind"][data-row-index="0"]').value).toBe('1');
    expect(findSelect(root, '[data-ref-table="items"][data-row-index="0"]').value).toBe('2');
    expect(findInput(root, '[data-field-kind="denominator"][data-row-index="0"]').value).toBe('5');
    expect(findInput(root, '[data-field-kind="denominator"][data-row-index="0"]').min).toBe('1');
    expect(emitted).toHaveLength(0);
  });

  it('switches kind context and kind 0 forces dataId 0', async () => {
    const { root, emitted } = mountWidget([{ kind: 1, dataId: 2, denominator: 5 }]);
    await nextTick();

    await changeSelect(findSelect(root, '[data-field-kind="kind"][data-row-index="0"]'), '2');
    expect(findSelect(root, '[data-ref-table="weapons"][data-row-index="0"]').value).toBe('1');
    expect(latestArray(emitted)[0]).toEqual(defaultDropItem(2));

    await changeSelect(findSelect(root, '[data-field-kind="kind"][data-row-index="0"]'), '0');
    expect(root.querySelector('[data-field-kind="dataId"][data-row-index="0"]')).toBeNull();
    expect(latestArray(emitted)[0]).toEqual({ kind: 0, dataId: 0, denominator: 1 });
  });

  it('emits immutable raw denominator edits', async () => {
    const original = [{ kind: 1, dataId: 2, denominator: 5 }];
    const { root, emitted } = mountWidget(original);
    await nextTick();

    await inputNumber(findInput(root, '[data-field-kind="denominator"][data-row-index="0"]'), '9');

    expect(latestArray(emitted)).toEqual([{ kind: 1, dataId: 2, denominator: 9 }]);
    expect(latestArray(emitted)).not.toBe(original);
  });

  it('adds and removes rows', async () => {
    const { root, emitted } = mountWidget([]);
    await nextTick();

    const addButton = root.querySelector('button.rmva-drops-widget__button--add');
    if (!(addButton instanceof HTMLButtonElement)) throw new Error('Missing add button');
    addButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([defaultDropItem(0)]);

    const removeButton = root.querySelector('button.rmva-drops-widget__button--danger');
    if (!(removeButton instanceof HTMLButtonElement)) throw new Error('Missing remove button');
    removeButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([]);
  });
});
