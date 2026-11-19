import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import RmvaExpCurveWidget from './RmvaExpCurveWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const emitted: unknown[] = [];
  const field = { name: 'expParams' };
  const app = createApp({
    components: { Widget: RmvaExpCurveWidget },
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

const DEFAULT = [30, 20, 30, 30];

describe('RmvaExpCurveWidget', () => {
  it('shows the four params inline and an Edit Curve button, without emitting on mount', async () => {
    const { root, emitted } = mountWidget(DEFAULT);
    await nextTick();
    expect(root.textContent).toContain('30');
    expect(root.textContent).toContain('20');
    expect(root.querySelector('[data-exp-curve-open]')).not.toBeNull();
    expect(root.querySelector('[data-growth-preview] polyline')?.getAttribute('points')?.split(' ')).toHaveLength(99);
    // Modal is closed initially.
    expect(root.querySelector('[data-exp-curve-table]')).toBeNull();
    expect(emitted).toHaveLength(0);
  });

  it('opens a modal with the level 1-99 EXP preview table on click', async () => {
    const { root } = mountWidget(DEFAULT);
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-exp-curve-open]')?.click();
    await nextTick();

    const table = root.querySelector('[data-exp-curve-table]');
    expect(table).not.toBeNull();
    const rows = root.querySelectorAll('[data-exp-level]');
    expect(rows).toHaveLength(99);
    // Level 1 = 0 cumulative; level 2 = 50 for the default curve.
    expect(root.querySelector('[data-exp-level="1"]')?.textContent).toContain('0');
    expect(root.querySelector('[data-exp-level="2"]')?.textContent).toContain('50');
    // Level 99 total uses thousands separators (2,547,133).
    expect(root.querySelector('[data-exp-level="99"]')?.textContent).toContain('2,547,133');
  });

  it('closes the modal via the close button', async () => {
    const { root } = mountWidget(DEFAULT);
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-exp-curve-open]')?.click();
    await nextTick();
    expect(root.querySelector('[data-exp-curve-table]')).not.toBeNull();

    root.querySelector<HTMLButtonElement>('[data-exp-curve-close]')?.click();
    await nextTick();
    expect(root.querySelector('[data-exp-curve-table]')).toBeNull();
  });

  it('emits an immutable [basis, extra, accA, accB] array when a param changes, and the preview updates', async () => {
    const { root, emitted } = mountWidget(DEFAULT);
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-exp-curve-open]')?.click();
    await nextTick();

    const basisInput = root.querySelector<HTMLInputElement>('[data-exp-param="basis"]');
    expect(basisInput).not.toBeNull();
    if (!basisInput) throw new Error('no basis input');
    basisInput.value = '60';
    basisInput.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual([60, 20, 30, 30]);
    expect(emitted[0]).not.toBe(DEFAULT);
  });

  it('reflects updated params in the preview when the model changes', async () => {
    // Mount with a doubled basis: level 2 total rises from 50 to 80 (the curve is
    // not perfectly linear in basis). Verify the preview reflects the new params.
    const { root } = mountWidget([60, 20, 30, 30]);
    await nextTick();
    root.querySelector<HTMLButtonElement>('[data-exp-curve-open]')?.click();
    await nextTick();
    const level2 = root.querySelector('[data-exp-level="2"]')?.textContent ?? '';
    expect(level2).toContain('80');
    expect(level2).not.toContain('50');
  });
});
