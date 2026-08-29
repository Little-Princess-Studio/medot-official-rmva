import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import RmvaParamsWidget from './RmvaParamsWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const field = { name: 'params' };
  const app = createApp({
    components: { Widget: RmvaParamsWidget },
    setup() {
      const onUpdate = (value: unknown) => { emitted.push(value); };
      return { field, modelValue, onUpdate };
    },
    template: '<Widget :field="field" :model-value="modelValue" @update:model-value="onUpdate" />'
  });
  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);
  return { root, emitted };
};

const findInput = (root: HTMLElement, index: number): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>(`input[data-param-index="${index}"]`);
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing param input ${index}`);
  return input;
};

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaParamsWidget', () => {
  it('renders all parameter labels and current values without emitting on mount', async () => {
    const { root, emitted } = mountWidget([100, 50, 12, 11, 9, 8, 7, 6]);
    await nextTick();

    expect(root.textContent).toContain('Max HP');
    expect(root.textContent).toContain('Max MP');
    expect(root.textContent).toContain('Attack');
    expect(root.textContent).toContain('Luck');
    expect(findInput(root, 0).value).toBe('100');
    expect(findInput(root, 7).value).toBe('6');
    expect(emitted).toHaveLength(0);
  });

  it('emits an immutable length-8 numeric array when a parameter changes', async () => {
    const original = [100, 50, 12, 11, 9, 8, 7, 6];
    const { root, emitted } = mountWidget(original);
    await nextTick();

    const input = findInput(root, 2);
    input.value = '25';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual([100, 50, 25, 11, 9, 8, 7, 6]);
    expect(emitted[0]).not.toBe(original);
    expect(Array.isArray(emitted[0])).toBe(true);
    if (!Array.isArray(emitted[0])) throw new Error('Expected array payload');
    expect(emitted[0]).toHaveLength(8);
    expect(emitted[0].every((item) => typeof item === 'number')).toBe(true);
  });
});
