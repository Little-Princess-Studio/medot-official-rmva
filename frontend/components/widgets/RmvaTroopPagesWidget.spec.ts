import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import RmvaTroopPagesWidget from './RmvaTroopPagesWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'pages', label: 'Pages', type: 'array', ui: { widget: 'rmva.troopPages' } };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaTroopPagesWidget },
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

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaTroopPagesWidget', () => {
  it('renders pages with their span labels and command-count summaries', async () => {
    const { root } = mountWidget([
      { span: 0, list: [{ code: 0 }, { code: 1 }] },
      { span: 1, list: [] },
      { span: 2 }
    ]);
    await nextTick();

    const text = root.textContent ?? '';
    expect(text).toContain('Page 1');
    expect(text).toContain('span: Battle');
    expect(text).toContain('2 commands');
    expect(text).toContain('Page 2');
    expect(text).toContain('span: Turn End');
    expect(text).toContain('0 commands');
    expect(text).toContain('Page 3');
    expect(text).toContain('span: Moment');
    expect(root.querySelectorAll('select')).toHaveLength(3);
  });

  it('does not emit on mount', async () => {
    const { emitted } = mountWidget([{ span: 0, list: [] }]);
    await nextTick();

    expect(emitted).toHaveLength(0);
  });

  it('emits a new array preserving list and unknown fields when a span changes', async () => {
    const preservedList = [{ a: 1 }];
    const { root, emitted } = mountWidget([
      { span: 0, list: preservedList, note: 'keep me' },
      { span: 1, list: [{ b: 2 }] }
    ]);
    await nextTick();

    const select = root.querySelector<HTMLSelectElement>('select[data-page-index="0"]');
    expect(select).not.toBeNull();
    if (!select) return;
    select.value = '2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    const last = emitted[emitted.length - 1];
    expect(Array.isArray(last)).toBe(true);
    if (!Array.isArray(last)) return;
    expect(last[0]).toEqual({ span: 2, list: preservedList, note: 'keep me' });
    expect((last[0] as { list?: unknown }).list).toBe(preservedList);
    expect(last[1]).toEqual({ span: 1, list: [{ b: 2 }] });
  });

  it('keeps list contents read-only', async () => {
    const { root } = mountWidget([{ span: 0, list: [{ a: 1 }, { b: 2 }] }]);
    await nextTick();

    expect(root.textContent ?? '').toContain('2 commands');
    expect(root.querySelectorAll('select')).toHaveLength(1);
    expect(root.querySelector('input')).toBeNull();
    expect(root.querySelector('textarea')).toBeNull();
    expect(root.querySelector('[data-list-index]')).toBeNull();
  });
});
