import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import RmvaToneWidget from './RmvaToneWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const field = { name: 'tone' };
  const app = createApp({
    components: { Widget: RmvaToneWidget },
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

const findInput = (root: HTMLElement, channel: string): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>(`input[data-channel="${channel}"]`);
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing ${channel} input`);
  return input;
};

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaToneWidget', () => {
  it('renders the current tone channels and does not emit on mount', async () => {
    const { root, emitted } = mountWidget({ red: -10, green: 20, blue: 30, gray: 40 });
    await nextTick();

    expect(root.textContent).toContain('R -10');
    expect(root.textContent).toContain('G 20');
    expect(root.textContent).toContain('B 30');
    expect(root.textContent).toContain('Gray 40');
    expect(findInput(root, 'red').value).toBe('-10');
    expect(findInput(root, 'gray').value).toBe('40');
    expect(emitted).toHaveLength(0);
  });

  it('emits an immutable tone copy while preserving every channel', async () => {
    const original = { red: 1, green: 2, blue: 3, gray: 4 };
    const { root, emitted } = mountWidget(original);
    await nextTick();

    const input = findInput(root, 'green');
    input.value = '-55';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual({ red: 1, green: -55, blue: 3, gray: 4 });
    expect(emitted[0]).not.toBe(original);
  });
});
