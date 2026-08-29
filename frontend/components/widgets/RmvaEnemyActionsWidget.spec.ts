import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, ref, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import { defaultEnemyAction } from '../../database/rmvaEditDescriptors';
import RmvaEnemyActionsWidget from './RmvaEnemyActionsWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'actions', label: 'Actions', type: 'array' };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaEnemyActionsWidget },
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

describe('RmvaEnemyActionsWidget', () => {
  it('renders current rows and values without emitting on mount', async () => {
    const { root, emitted } = mountWidget([{ skillId: 3, conditionType: 4, conditionParam1: 2, conditionParam2: 0, rating: 8 }]);
    await nextTick();

    expect(root.textContent).toContain('Heal');
    expect(root.textContent).toContain('rating 8');
    expect(findSelect(root, '[data-ref-table="skills"][data-row-index="0"]').value).toBe('3');
    expect(findSelect(root, '[data-field-kind="conditionType"][data-row-index="0"]').value).toBe('4');
    expect(findSelect(root, '[data-ref-table="states"][data-row-index="0"]').value).toBe('2');
    expect(findInput(root, '[data-field-kind="conditionParam2"][data-row-index="0"]').value).toBe('0');
    expect(findInput(root, '[data-field-kind="rating"][data-row-index="0"]').value).toBe('8');
    expect(emitted).toHaveLength(0);
  });

  it('switches condition param1 context while preserving param2', async () => {
    const { root, emitted } = mountWidget([{ skillId: 3, conditionType: 1, conditionParam1: 2, conditionParam2: 5, rating: 8 }]);
    await nextTick();

    await changeSelect(findSelect(root, '[data-field-kind="conditionType"][data-row-index="0"]'), '4');

    expect(findSelect(root, '[data-ref-table="states"][data-row-index="0"]').value).toBe('1');
    expect(latestArray(emitted)[0]).toEqual({ skillId: 3, conditionType: 4, conditionParam1: 1, conditionParam2: 5, rating: 8 });
  });

  it('emits immutable raw numeric edits', async () => {
    const original = [{ skillId: 1, conditionType: 1, conditionParam1: 2, conditionParam2: 5, rating: 8 }];
    const { root, emitted } = mountWidget(original);
    await nextTick();

    await inputNumber(findInput(root, '[data-field-kind="conditionParam1"][data-row-index="0"]'), '3');

    expect(latestArray(emitted)).toEqual([{ skillId: 1, conditionType: 1, conditionParam1: 3, conditionParam2: 5, rating: 8 }]);
    expect(latestArray(emitted)).not.toBe(original);
  });

  it('adds and removes rows', async () => {
    const { root, emitted } = mountWidget([]);
    await nextTick();

    const addButton = root.querySelector('button.rmva-enemy-actions-widget__button--add');
    if (!(addButton instanceof HTMLButtonElement)) throw new Error('Missing add button');
    addButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([defaultEnemyAction()]);

    const removeButton = root.querySelector('button.rmva-enemy-actions-widget__button--danger');
    if (!(removeButton instanceof HTMLButtonElement)) throw new Error('Missing remove button');
    removeButton.click();
    await nextTick();
    expect(latestArray(emitted)).toEqual([]);
  });
});
