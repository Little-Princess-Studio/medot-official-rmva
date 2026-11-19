import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { createApp, nextTick, type App } from 'vue';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import RmvaRefSelect from './RmvaRefSelect.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

/**
 * Query an element that the test requires to exist. Narrows away the null case
 * with a real check, so a missing element fails on this line with a clear
 * message instead of surfacing later as an opaque property access on null.
 */
const requireSelect = (root: HTMLElement): HTMLSelectElement => {
  const select = root.querySelector<HTMLSelectElement>('select');
  if (select === null) throw new Error('expected the widget to render a <select>');
  return select;
};

const mountSelect = (props: Record<string, unknown>) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: number[] = [];
  const app = createApp({
    components: { Widget: RmvaRefSelect },
    setup() {
      const onUpdate = (value: number) => { emitted.push(value); };
      return { props, onUpdate };
    },
    template: '<Widget v-bind="props" @update:model-value="onUpdate" />'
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
  store.setRow('system', '1', { id: 1, name: 'System', elements: [null, 'Physical', 'Fire', 'Ice'] });
};

beforeEach(() => {
  setActivePinia(createPinia());
  seed();
});

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaRefSelect', () => {
  it('maps the first imported system name to native id one without skipping it',async()=>{
    useDatabaseStore().setRow('system','1',{elements:['Physical','Fire']});
    const {root,emitted}=mountSelect({systemField:'elements',modelValue:1});await nextTick();
    const select=requireSelect(root);expect(Array.from(select.options).map(option=>option.textContent?.trim())).toEqual(['1: Physical','2: Fire']);expect(select.value).toBe('1');expect(emitted).toEqual([]);
  });
  it('renders id: name options from a database table and does not emit on mount', async () => {
    const { root, emitted } = mountSelect({ table: 'skills', modelValue: 1 });
    await nextTick();
    const select = requireSelect(root);
    const labels = Array.from(select.options).map((option) => option.textContent?.trim());
    expect(labels).toContain('1: Attack');
    expect(labels).toContain('3: Heal');
    expect(select.value).toBe('1');
    // Critical: mounting/selecting an existing value must NOT emit.
    expect(emitted).toHaveLength(0);
  });

  it('emits the chosen id as a NUMBER on change', async () => {
    const { root, emitted } = mountSelect({ table: 'skills', modelValue: 1 });
    await nextTick();
    const select = requireSelect(root);
    select.value = '3';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await nextTick();
    expect(emitted).toEqual([3]);
    expect(typeof emitted[0]).toBe('number');
  });

  it('renders 1-based System array entries (skipping the null index 0)', async () => {
    const { root } = mountSelect({ systemField: 'elements', modelValue: 2 });
    await nextTick();
    const select = requireSelect(root);
    const labels = Array.from(select.options).map((option) => option.textContent?.trim());
    expect(labels).toContain('1: Physical');
    expect(labels).toContain('2: Fire');
    expect(labels).toContain('3: Ice');
    // index 0 (null) is never an option.
    expect(labels.some((label) => label?.startsWith('0:'))).toBe(false);
    expect(select.value).toBe('2');
  });

  it('shows a "Missing #N" option for a dangling id and keeps it selected without emitting', async () => {
    const { root, emitted } = mountSelect({ table: 'skills', modelValue: 99 });
    await nextTick();
    const select = requireSelect(root);
    const labels = Array.from(select.options).map((option) => option.textContent?.trim());
    expect(labels.some((label) => label?.includes('99'))).toBe(true);
    expect(select.value).toBe('99');
    expect(emitted).toHaveLength(0);
  });

  it('disables when the target table is empty', async () => {
    const { root } = mountSelect({ table: 'weapons', modelValue: 0 });
    await nextTick();
    const select = requireSelect(root);
    expect(select.disabled).toBe(true);
  });
});
