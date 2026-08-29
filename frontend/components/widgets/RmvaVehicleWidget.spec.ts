import { afterEach, describe, expect, it } from 'vitest';
import { createApp, nextTick, type App } from 'vue';
import type { FieldSchema } from '../../../../schema/types';
import RmvaVehicleWidget from './RmvaVehicleWidget.vue';

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

const field: FieldSchema = { name: 'boat', label: 'Boat', type: 'json', ui: { widget: 'rmva.vehicle' } };

const mountWidget = (modelValue: unknown) => {
  const root = document.createElement('div');
  document.body.appendChild(root);

  const emitted: unknown[] = [];
  const app = createApp({
    components: { Widget: RmvaVehicleWidget },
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

const sampleVehicle = () => ({
  characterName: 'Vehicle',
  characterIndex: 0,
  bgm: { name: 'Airship', volume: 90, pitch: 100, fade: 5 },
  startMapId: 2,
  startX: 12,
  startY: 8,
  note: 'default boat'
});

const inputBySelector = (root: HTMLElement, selector: string): HTMLInputElement => {
  const input = root.querySelector<HTMLInputElement>(selector);
  if (input === null) throw new Error(`Missing input for selector: ${selector}`);
  return input;
};

afterEach(() => {
  for (const app of mountedApps.splice(0)) app.unmount();
  for (const root of mountedRoots.splice(0)) root.remove();
});

describe('RmvaVehicleWidget', () => {
  it('renders editable vehicle fields with current values and does not emit on mount', async () => {
    const { root, emitted } = mountWidget(sampleVehicle());
    await nextTick();

    const text = root.textContent ?? '';
    expect(text).toContain('Character');
    expect(text).toContain('Index');
    expect(text).toContain('Airship (90/100)');
    expect(text).toContain('Map 2');
    expect(text).toContain('(12, 8)');

    const inputs = Array.from(root.querySelectorAll<HTMLInputElement>('input'));
    expect(inputs).toHaveLength(8);
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="characterName"]')?.value).toBe('Vehicle');
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="characterIndex"]')?.value).toBe('0');
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="bgm.name"]')?.value).toBe('Airship');
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="bgm.volume"]')?.value).toBe('90');
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="bgm.pitch"]')?.value).toBe('100');
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="startMapId"]')?.value).toBe('2');
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="startX"]')?.value).toBe('12');
    expect(root.querySelector<HTMLInputElement>('input[data-vehicle-field="startY"]')?.value).toBe('8');
    expect(emitted).toHaveLength(0);
  });

  it('emits an immutable payload when a top-level number changes', async () => {
    const value = sampleVehicle();
    const { root, emitted } = mountWidget(value);
    await nextTick();

    const input = inputBySelector(root, 'input[data-vehicle-field="startX"]');
    input.value = '14';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    const last = emitted[emitted.length - 1];
    expect(last).toEqual({
      ...value,
      startX: 14
    });
    expect(last).not.toBe(value);
    expect(value.startX).toBe(12);
  });

  it('preserves bgm nesting and numeric types when a bgm number changes', async () => {
    const value = sampleVehicle();
    const { root, emitted } = mountWidget(value);
    await nextTick();

    const input = inputBySelector(root, 'input[data-vehicle-field="bgm.volume"]');
    input.value = '75';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();

    expect(emitted).toHaveLength(1);
    const last = emitted[emitted.length - 1];
    expect(last).toEqual({
      ...value,
      bgm: {
        ...value.bgm,
        volume: 75
      }
    });
    expect(last).not.toBe(value);
    expect(typeof last).toBe('object');
    expect(last).not.toBeNull();
    expect(Array.isArray(last)).toBe(false);
    if (typeof last !== 'object' || last === null || Array.isArray(last)) return;

    const payload = last as Record<string, unknown>;
    expect(typeof payload.characterIndex).toBe('number');
    expect(typeof payload.startMapId).toBe('number');
    expect(typeof payload.startX).toBe('number');
    expect(typeof payload.startY).toBe('number');
    expect(typeof payload.bgm).toBe('object');
    expect(payload.bgm).not.toBeNull();
    expect(Array.isArray(payload.bgm)).toBe(false);
    if (typeof payload.bgm !== 'object' || payload.bgm === null || Array.isArray(payload.bgm)) return;

    const bgm = payload.bgm as Record<string, unknown>;
    expect(typeof bgm.volume).toBe('number');
    expect(typeof bgm.pitch).toBe('number');
    expect(bgm.name).toBe('Airship');
    expect(bgm.fade).toBe(5);
    expect(value.bgm.volume).toBe(90);
  });
});
