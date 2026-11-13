import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import RmvaStatCurveWidget from './RmvaStatCurveWidget.vue';
import { readStatTable, statValue, STAT_PARAM_COUNT, STAT_TABLE_LEVELS, type StatTable } from '../../database/statCurve';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const makeTable = (): StatTable => {
  const data = new Array<number>(STAT_PARAM_COUNT * STAT_TABLE_LEVELS).fill(0);
  const level1 = [562, 41, 20, 16, 10, 10, 20, 15];
  level1.forEach((v, p) => { data[p + 8 * 1] = v; });
  data[0 + 8 * 99] = 7319; // MaxHP at level 99
  return { xsize: 8, ysize: 100, zsize: 1, data };
};

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const field = { name: 'params' };
  const app = createApp({
    components: { Widget: RmvaStatCurveWidget },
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

describe('RmvaStatCurveWidget', () => {
  it('shows a summary + Edit Curves button without emitting on mount', async () => {
    const { root, emitted } = mountWidget(makeTable());
    await nextTick();
    expect(root.textContent).toContain('Max HP');
    expect(root.querySelector('[data-stat-curve-open]')).not.toBeNull();
    expect(root.querySelector('[data-stat-curve-table]')).toBeNull();
    const curve = root.querySelector('[data-growth-preview] polyline');
    expect(curve?.getAttribute('points')?.split(' ')).toHaveLength(99);
    expect(root.querySelector('[data-growth-preview]')?.textContent).toContain('7319');
    expect(emitted).toHaveLength(0);
  });

  it('opens a modal with 8 stat tabs and the selected stat\'s 1-99 table', async () => {
    const { root } = mountWidget(makeTable());
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-stat-curve-open]')?.click();
    await nextTick();

    expect(root.querySelectorAll('[data-stat-tab]')).toHaveLength(8);
    expect(root.querySelectorAll('[data-stat-level]')).toHaveLength(99);
    // MaxHP (param 0) selected by default: level 1 = 562, level 99 = 7319.
    expect(root.querySelector<HTMLInputElement>('[data-stat-level-input="1"]')?.value).toBe('562');
    expect(root.querySelector<HTMLInputElement>('[data-stat-level-input="99"]')?.value).toBe('7319');
  });

  it('switches stat when a tab is clicked, showing that param\'s values', async () => {
    const { root } = mountWidget(makeTable());
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-stat-curve-open]')?.click();
    await nextTick();

    // Switch to ATK (param 2): level 1 = 20.
    root.querySelector<HTMLButtonElement>('[data-stat-tab="2"]')?.click();
    await nextTick();
    expect(root.querySelector<HTMLInputElement>('[data-stat-level-input="1"]')?.value).toBe('20');
  });

  it('edits a single level immutably, preserving other params + dims', async () => {
    const original = makeTable();
    const { root, emitted } = mountWidget(original);
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-stat-curve-open]')?.click();
    await nextTick();

    const input = root.querySelector<HTMLInputElement>('[data-stat-level-input="1"]');
    if (!input) throw new Error('no level-1 input');
    input.value = '999';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    const next = readStatTable(emitted[0]);
    expect(statValue(next, 0, 1)).toBe(999); // MaxHP lvl 1 changed
    expect(statValue(next, 1, 1)).toBe(41);  // MaxMP untouched
    expect(statValue(next, 0, 99)).toBe(7319); // MaxHP lvl 99 untouched
    expect(statValue(next, 0, 0)).toBe(0); // level 0 stays zero
    expect(next.data).toHaveLength(800);
    // original untouched
    expect(statValue(original, 0, 1)).toBe(562);
  });

  it('generates a whole curve from base/max/inflation and emits the new Table', async () => {
    const { root, emitted } = mountWidget(makeTable());
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-stat-curve-open]')?.click();
    await nextTick();

    // Set base 100, max 200, inflation 0 (linear), then Generate for MaxHP.
    const baseInput = root.querySelector<HTMLInputElement>('[data-stat-gen="base"]');
    const maxInput = root.querySelector<HTMLInputElement>('[data-stat-gen="max"]');
    if (!baseInput || !maxInput) throw new Error('no generate inputs');
    baseInput.value = '100';
    baseInput.dispatchEvent(new Event('input', { bubbles: true }));
    maxInput.value = '200';
    maxInput.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    root.querySelector<HTMLButtonElement>('[data-stat-generate]')?.click();
    await nextTick();

    const next = readStatTable(emitted[emitted.length - 1]);
    expect(statValue(next, 0, 1)).toBe(100);  // base
    expect(statValue(next, 0, 99)).toBe(200); // max
    // MaxMP (param 1) untouched by generating MaxHP.
    expect(statValue(next, 1, 1)).toBe(41);
    // level 0 preserved.
    expect(statValue(next, 0, 0)).toBe(0);
  });

  it('closes the modal via the close button', async () => {
    const { root } = mountWidget(makeTable());
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-stat-curve-open]')?.click();
    await nextTick();
    expect(root.querySelector('[data-stat-curve-table]')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-stat-curve-close]')?.click();
    await nextTick();
    expect(root.querySelector('[data-stat-curve-table]')).toBeNull();
  });
});
