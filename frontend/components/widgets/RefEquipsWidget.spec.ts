import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import RefEquipsWidget from './RefEquipsWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

/**
 * Index into the rendered slot selects, requiring the slot to exist. Narrows
 * away the undefined case so a missing slot fails here with a clear message
 * rather than as an opaque property access later.
 */
const requireSlot = (selects: readonly HTMLSelectElement[], index: number): HTMLSelectElement => {
  const select = selects[index];
  if (select === undefined) throw new Error(`expected an equip select at slot ${index}`);
  return select;
};

const field: FieldSchema = { name: 'equips', label: 'Equips', type: 'array', ui: { widget: 'rmva.equips' } };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RefEquipsWidget },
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

const seed = (): void => {
  const store = useDatabaseStore();
  // Real imported rows use string ids (mapper `stringId`).
  store.setRow('weapons', '1', { id: '1', name: 'Bronze Sword' });
  store.setRow('weapons', '2', { id: '2', name: 'Iron Sword' });
  store.setRow('armors', '1', { id: '1', name: 'Bronze Shield' });
  store.setRow('armors', '2', { id: '2', name: 'Leather Hat' });
  store.setRow('armors', '3', { id: '3', name: 'Cloth Armor' });
};

beforeEach(() => {
  setActivePinia(createPinia());
  seed();
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RefEquipsWidget', () => {
  it('renders exactly five labeled equipment slots', () => {
    const { root } = mountWidget([0, 0, 0, 0, 0]);
    const selects = root.querySelectorAll('select');
    expect(selects).toHaveLength(5);
    const text = root.textContent ?? '';
    expect(text).toContain('Weapon');
    expect(text).toContain('Shield');
    expect(text).toContain('Head');
    expect(text).toContain('Body');
    expect(text).toContain('Accessory');
  });

  it('slot 0 lists WEAPONS and slots 1-4 list ARMORS', () => {
    const { root } = mountWidget([0, 0, 0, 0, 0]);
    const selects = Array.from(root.querySelectorAll('select'));

    const slot0Options = Array.from(selects[0]?.options ?? []).map((o) => o.textContent?.trim());
    expect(slot0Options).toContain('Bronze Sword');
    expect(slot0Options).toContain('Iron Sword');
    expect(slot0Options).not.toContain('Bronze Shield');

    const slot1Options = Array.from(selects[1]?.options ?? []).map((o) => o.textContent?.trim());
    expect(slot1Options).toContain('Bronze Shield');
    expect(slot1Options).toContain('Cloth Armor');
    expect(slot1Options).not.toContain('Bronze Sword');
  });

  it('shows the resolved name for an occupied slot', () => {
    const { root } = mountWidget(['2', 0, 0, 0, 0]);
    const selects = Array.from(root.querySelectorAll('select'));
    // slot 0 weapon id 2 -> "Iron Sword" selected
    expect(selects[0]?.value).toBe('2');
  });

  it('emits a new array preserving number-0 for emptied slots and string id for set slots', async () => {
    const { root, emitted } = mountWidget([0, 0, 0, 0, 0]);
    const selects = Array.from(root.querySelectorAll('select'));

    // Set slot 0 (weapon) to id 2.
    const weaponSlot = requireSlot(selects, 0);
    weaponSlot.value = '2';
    weaponSlot.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(Array.isArray(last)).toBe(true);
    const arr = last as unknown[];
    expect(arr).toHaveLength(5);
    expect(arr[0]).toBe('2'); // string id for set slot
    expect(arr[1]).toBe(0); // number 0 (NOT "0") preserved for empty slots
    expect(arr[2]).toBe(0);
    expect(arr[3]).toBe(0);
    expect(arr[4]).toBe(0);
  });

  it('emits number 0 when a slot is cleared back to the empty option', async () => {
    const { root, emitted } = mountWidget(['1', '2', 0, 0, 0]);
    const selects = Array.from(root.querySelectorAll('select'));

    // Clear slot 1 (armor) back to blank.
    const armorSlot = requireSlot(selects, 1);
    armorSlot.value = '';
    armorSlot.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();

    const arr = emitted[emitted.length - 1] as unknown[];
    expect(arr[0]).toBe('1'); // untouched
    expect(arr[1]).toBe(0); // cleared -> number 0
  });

  it('renders gracefully for a non-array model value', () => {
    const { root } = mountWidget(undefined);
    // Falls back to five empty slots (default [0,0,0,0,0] shape).
    expect(root.querySelectorAll('select')).toHaveLength(5);
  });

  it('never renders [object Object]', () => {
    const { root } = mountWidget(['1', '2', '3', 0, 0]);
    expect(root.textContent ?? '').not.toContain('[object Object]');
  });
});
