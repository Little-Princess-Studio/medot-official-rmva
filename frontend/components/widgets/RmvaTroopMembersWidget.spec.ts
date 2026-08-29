import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import RmvaTroopMembersWidget from './RmvaTroopMembersWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'members', label: 'Members', type: 'array', ui: { widget: 'rmva.troopMembers' } };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaTroopMembersWidget },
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
  store.setRow('skills', '3', { id: 3, name: 'Heal' });
  store.setRow('enemies', '1', { id: 1, name: 'Bat' });
  store.setRow('enemies', '4', { id: 4, name: 'Slime' });
};

beforeEach(() => {
  setActivePinia(createPinia());
  seed();
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaTroopMembersWidget', () => {
  it('displays current troop member rows and does not emit on mount', async () => {
    const { root, emitted } = mountWidget([{ enemyId: 4, x: 120, y: 240, hidden: true }]);
    await nextTick();

    const text = root.textContent ?? '';
    expect(text).toContain('Slime');
    expect(text).toContain('(120, 240)');
    expect(text).toContain('hidden');
    expect(root.querySelectorAll('select')).toHaveLength(1);
    expect(emitted).toHaveLength(0);
  });

  it('adds a default troop member row', async () => {
    const { root, emitted } = mountWidget([{ enemyId: 4, x: 120, y: 240, hidden: true }]);
    const addButton = Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.includes('Add member'));

    addButton?.click();
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(Array.isArray(last)).toBe(true);
    expect(last).toEqual([
      { enemyId: 4, x: 120, y: 240, hidden: true },
      { enemyId: 1, x: 0, y: 0, hidden: false }
    ]);
  });

  it('removes a troop member row', async () => {
    const { root, emitted } = mountWidget([
      { enemyId: 4, x: 120, y: 240, hidden: true },
      { enemyId: 1, x: 80, y: 160, hidden: false }
    ]);
    const removeButton = Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.includes('Remove'));

    removeButton?.click();
    await nextTick();

    expect(emitted[emitted.length - 1]).toEqual([{ enemyId: 1, x: 80, y: 160, hidden: false }]);
  });

  it('edits x with an immutable payload', async () => {
    const original = [{ enemyId: 4, x: 120, y: 240, hidden: false }];
    const { root, emitted } = mountWidget(original);
    const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('input[type="number"]'));
    const xInput = inputs[0];

    if (xInput) {
      xInput.value = '144';
      xInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(last).toEqual([{ enemyId: 4, x: 144, y: 240, hidden: false }]);
    expect(last).not.toBe(original);
    expect(Array.isArray(last) ? last[0] : undefined).not.toBe(original[0]);
    expect(original).toEqual([{ enemyId: 4, x: 120, y: 240, hidden: false }]);
  });

  it('edits hidden with an immutable payload', async () => {
    const original = [{ enemyId: 4, x: 120, y: 240, hidden: false }];
    const { root, emitted } = mountWidget(original);
    const checkbox = root.querySelector<HTMLInputElement>('input[type="checkbox"]');

    if (checkbox) {
      checkbox.checked = true;
      checkbox.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(last).toEqual([{ enemyId: 4, x: 120, y: 240, hidden: true }]);
    expect(last).not.toBe(original);
    expect(Array.isArray(last) ? last[0] : undefined).not.toBe(original[0]);
    expect(original).toEqual([{ enemyId: 4, x: 120, y: 240, hidden: false }]);
  });

  it('edits enemy with the shared reference select', async () => {
    const { root, emitted } = mountWidget([{ enemyId: 1, x: 120, y: 240, hidden: false }]);
    const select = root.querySelector<HTMLSelectElement>('select');

    if (select) {
      select.value = '4';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await nextTick();

    expect(emitted[emitted.length - 1]).toEqual([{ enemyId: 4, x: 120, y: 240, hidden: false }]);
  });
});
