import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, ref, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import { useDatabaseStore } from '../../../../store/useDatabaseStore';
import RmvaDamageWidget from './RmvaDamageWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'damage', label: 'Damage', type: 'json' };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaDamageWidget },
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

const inputText = async (input: HTMLInputElement, value: string): Promise<void> => {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
};

const changeCheckbox = async (input: HTMLInputElement, checked: boolean): Promise<void> => {
  input.checked = checked;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await nextTick();
};

beforeEach(() => {
  setActivePinia(createPinia());
  seed();
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaDamageWidget', () => {
  it('renders current values without emitting on mount', async () => {
    const { root, emitted } = mountWidget({ type: 1, elementId: 2, formula: 'a.atk * 2', variance: 20, critical: true });
    await nextTick();

    expect(root.textContent).toContain('HP Damage');
    expect(root.textContent).toContain('Fire');
    expect(findSelect(root, '[data-field-kind="type"]').value).toBe('1');
    expect(findSelect(root, '[data-field-kind="elementId"]').value).toBe('2');
    expect(findInput(root, '[data-field-kind="formula"]').value).toBe('a.atk * 2');
    expect(findInput(root, '[data-field-kind="variance"]').value).toBe('20');
    expect(findInput(root, '[data-field-kind="critical"]').checked).toBe(true);
    expect(emitted).toHaveLength(0);
  });

  it('emits immutable raw object edits', async () => {
    const original = { type: 1, elementId: 2, formula: 'a.atk', variance: 20, critical: false };
    const { root, emitted } = mountWidget(original);
    await nextTick();

    await inputText(findInput(root, '[data-field-kind="formula"]'), 'a.atk * 1.5');

    expect(emitted[0]).toEqual({ type: 1, elementId: 2, formula: 'a.atk * 1.5', variance: 20, critical: false });
    expect(emitted[0]).not.toBe(original);
  });

  it('edits type, element, variance, and critical controls', async () => {
    const { root, emitted } = mountWidget({ type: 1, elementId: 2, formula: 'a.atk', variance: 20, critical: false });
    await nextTick();

    const typeSelect = findSelect(root, '[data-field-kind="type"]');
    typeSelect.value = '3';
    typeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(emitted[0]).toEqual({ type: 3, elementId: 2, formula: 'a.atk', variance: 20, critical: false });

    const elementSelect = findSelect(root, '[data-field-kind="elementId"]');
    elementSelect.value = '';
    elementSelect.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(emitted[1]).toEqual({ type: 3, elementId: 0, formula: 'a.atk', variance: 20, critical: false });

    await inputText(findInput(root, '[data-field-kind="variance"]'), '30');
    expect(emitted[2]).toEqual({ type: 3, elementId: 0, formula: 'a.atk', variance: 30, critical: false });

    await changeCheckbox(findInput(root, '[data-field-kind="critical"]'), true);
    expect(emitted[3]).toEqual({ type: 3, elementId: 0, formula: 'a.atk', variance: 30, critical: true });
  });
});
