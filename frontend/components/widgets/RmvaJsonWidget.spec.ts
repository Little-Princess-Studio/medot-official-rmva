import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import RmvaJsonWidget from './RmvaJsonWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const field = { name: 'json' };
  const app = createApp({
    components: { Widget: RmvaJsonWidget },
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

const findTextarea = (root: HTMLElement): HTMLTextAreaElement => {
  const textarea = root.querySelector<HTMLTextAreaElement>('textarea');
  if (!(textarea instanceof HTMLTextAreaElement)) throw new Error('Missing JSON textarea');
  return textarea;
};

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaJsonWidget', () => {
  it('renders formatted JSON in an editable textarea and does not emit on mount', async () => {
    const { root, emitted } = mountWidget({ red: 1, blue: [2, 3] });
    await nextTick();

    const textarea = findTextarea(root);
    expect(textarea.hasAttribute('readonly')).toBe(false);
    expect(textarea.value).toContain('"red": 1');
    expect(textarea.value).toContain('"blue"');
    expect(emitted).toHaveLength(0);
  });

  it('keeps invalid text visible, shows an error, and does not emit invalid JSON', async () => {
    const { root, emitted } = mountWidget({ red: 1 });
    await nextTick();

    const textarea = findTextarea(root);
    textarea.value = '{"red":';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(textarea.value).toBe('{"red":');
    expect(root.querySelector('.rmva-json-widget__error')?.textContent).toBeTruthy();
    expect(emitted).toHaveLength(0);
  });

  it('emits parsed values for valid JSON after an invalid edit', async () => {
    const { root, emitted } = mountWidget({ red: 1 });
    await nextTick();

    const textarea = findTextarea(root);
    textarea.value = '{"red":';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    textarea.value = '{"red":2,"gray":4}';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toEqual([{ red: 2, gray: 4 }]);
    expect(root.querySelector('.rmva-json-widget__error')).toBeNull();
  });
});
