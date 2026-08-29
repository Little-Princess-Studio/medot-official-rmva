import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import RmvaLearningsWidget from './RmvaLearningsWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'learnings', label: 'Learnings', type: 'array', ui: { widget: 'rmva.learnings' } };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaLearningsWidget },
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
  store.setRow('skills', '1', { id: 1, name: 'Attack' });
  store.setRow('skills', '3', { id: 3, name: 'Heal' });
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

describe('RmvaLearningsWidget', () => {
  it('displays current learning rows and does not emit on mount', async () => {
    const { root, emitted } = mountWidget([{ level: 5, skillId: 3, note: 'Cleric path' }]);
    await nextTick();

    const text = root.textContent ?? '';
    expect(text).toContain('Heal');
    expect(text).toContain('5');
    expect(text).toContain('Cleric path');
    expect(root.querySelectorAll('select')).toHaveLength(1);
    expect(emitted).toHaveLength(0);
  });

  it('adds a default learning row', async () => {
    const { root, emitted } = mountWidget([{ level: 5, skillId: 3 }]);
    const addButton = Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.includes('Add learning'));

    addButton?.click();
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(Array.isArray(last)).toBe(true);
    expect(last).toEqual([{ level: 5, skillId: 3 }, { level: 1, skillId: 1 }]);
  });

  it('removes a learning row', async () => {
    const { root, emitted } = mountWidget([{ level: 5, skillId: 3 }, { level: 8, skillId: 1 }]);
    const removeButton = Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.includes('Remove'));

    removeButton?.click();
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(last).toEqual([{ level: 8, skillId: 1 }]);
  });

  it('edits level with an immutable payload', async () => {
    const original = [{ level: 5, skillId: 3 }];
    const { root, emitted } = mountWidget(original);
    const levelInput = root.querySelector<HTMLInputElement>('input[type="number"]');

    if (levelInput) {
      levelInput.value = '9';
      levelInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextTick();

    const last = emitted[emitted.length - 1];
    expect(last).toEqual([{ level: 9, skillId: 3 }]);
    expect(last).not.toBe(original);
    expect(Array.isArray(last) ? last[0] : undefined).not.toBe(original[0]);
    expect(original).toEqual([{ level: 5, skillId: 3 }]);
  });

  it('edits skill with the shared reference select', async () => {
    const { root, emitted } = mountWidget([{ level: 5, skillId: 1 }]);
    const select = root.querySelector<HTMLSelectElement>('select');

    if (select) {
      select.value = '3';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await nextTick();

    expect(emitted[emitted.length - 1]).toEqual([{ level: 5, skillId: 3 }]);
  });

  it('preserves note and unknown fields when editing level', async () => {
    const original = [{ level: 5, skillId: 3, note: 'keep', extra: { custom: true } }];
    const { root, emitted } = mountWidget(original);
    const levelInput = root.querySelector<HTMLInputElement>('input[type="number"]');

    if (levelInput) {
      levelInput.value = '12';
      levelInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await nextTick();

    expect(emitted[emitted.length - 1]).toEqual([{ level: 12, skillId: 3, note: 'keep', extra: { custom: true } }]);
  });
});
