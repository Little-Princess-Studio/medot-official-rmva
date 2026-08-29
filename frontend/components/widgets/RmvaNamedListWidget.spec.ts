import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import RmvaNamedListWidget from './RmvaNamedListWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const field = { name: 'elements' };
  const app = createApp({
    components: { Widget: RmvaNamedListWidget },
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
  const input = root.querySelector<HTMLInputElement>(`input[data-entry-index="${index}"]`);
  if (!(input instanceof HTMLInputElement)) throw new Error(`Missing named entry input ${index}`);
  return input;
};

const findButton = (root: HTMLElement, selector: string): HTMLButtonElement => {
  const button = root.querySelector<HTMLButtonElement>(selector);
  if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing button ${selector}`);
  return button;
};

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaNamedListWidget', () => {
  it('renders 1-based entries and does not emit on mount', async () => {
    const { root, emitted } = mountWidget([null, 'Physical', 'Fire']);
    await nextTick();

    expect(root.textContent).toContain('1:');
    expect(root.textContent).toContain('2:');
    expect(root.textContent).not.toContain('0:');
    expect(findInput(root, 1).value).toBe('Physical');
    expect(findInput(root, 2).value).toBe('Fire');
    expect(emitted).toHaveLength(0);
  });

  it('emits an immutable copy with index 0 preserved as null after edit', async () => {
    const original = [null, 'Physical', 'Fire'];
    const { root, emitted } = mountWidget(original);
    await nextTick();

    const input = findInput(root, 1);
    input.value = 'Slash';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual([null, 'Slash', 'Fire']);
    expect(emitted[0]).not.toBe(original);
    if (!Array.isArray(emitted[0])) throw new Error('Expected array payload');
    expect(emitted[0][0]).toBeNull();
  });

  it('adds and removes entries while keeping ids 1-based', async () => {
    const { root, emitted } = mountWidget([null, 'Physical', 'Fire']);
    await nextTick();

    findButton(root, '.rmva-named-list-widget__button--add').click();
    await nextTick();
    expect(emitted[0]).toEqual([null, 'Physical', 'Fire', '']);

    const removeButtons = root.querySelectorAll<HTMLButtonElement>('.rmva-named-list-widget__row .rmva-named-list-widget__button');
    const firstRemove = removeButtons.item(0);
    if (!(firstRemove instanceof HTMLButtonElement)) throw new Error('Missing first remove button');
    firstRemove.click();
    await nextTick();
    expect(emitted[1]).toEqual([null, 'Fire']);
  });

  it('adds the first editable entry after a missing index 0 placeholder', async () => {
    const { root, emitted } = mountWidget([]);
    await nextTick();

    findButton(root, '.rmva-named-list-widget__button--add').click();
    await nextTick();

    expect(emitted).toEqual([[null, '']]);
  });
});
