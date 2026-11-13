import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, createApp, defineComponent, nextTick, provide, type App } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import RmvaCommonEventWidget from './RmvaCommonEventWidget.vue';
import { ROW_CONTEXT_KEY, type RowContext } from '@core/schema/rowContext';
import { createTestI18n } from '@core/i18n/testing';
const service = vi.hoisted(() => ({ loadEventData: vi.fn(async () => null), saveEventData: vi.fn(async () => undefined) }));
vi.mock('@core/services/EventFileService', () => ({ getEventService: () => service }));
vi.mock('./RmvaDatabaseCommandEditor.vue', () => ({ default: { props: ['eventId', 'commands'], template: '<div data-testid="database-command-editor" :data-event-id="eventId" />' } }));

const mountedApps: App[] = [];
const mountedRoots: HTMLElement[] = [];

function mountWidget(modelValue: unknown, row: Record<string, unknown> | null) {
  const root = document.createElement('div');
  document.body.appendChild(root);
  const Harness = defineComponent({
    components: { Widget: RmvaCommonEventWidget },
    setup() {
      if (row !== null) {
        const context: RowContext = {
          row: computed(() => row),
          setField: () => undefined,
          setFields: () => undefined
        };
        provide(ROW_CONTEXT_KEY, context);
      }
      return { field: { name: 'list', label: 'List', type: 'json' }, modelValue };
    },
    template: '<Widget :field="field" :model-value="modelValue" />'
  });
  const app = createApp(Harness);
  app.use(createPinia());
  app.use(createTestI18n());
  app.mount(root);
  mountedApps.push(app);
  mountedRoots.push(root);
  return { root };
}

describe('RmvaCommonEventWidget', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    for (const app of mountedApps) app.unmount();
    for (const root of mountedRoots) root.remove();
    mountedApps.length = 0;
    mountedRoots.length = 0;
  });

  it('renders the command count from the list model value', () => {
    const { root } = mountWidget([{ code: 101 }, { code: 401 }, { code: 0 }], { id: 7 });
    expect(root.textContent).toContain('3');
  });

  it('loads the event automatically without an open button', async () => {
    const { root } = mountWidget([], { id: 7 });
    const button = root.querySelector<HTMLButtonElement>('[data-testid="open-common-event-flowchart"]');
    expect(button).toBeNull();
    await nextTick(); await nextTick();
    expect(root.querySelector('[data-testid="database-command-editor"]')?.getAttribute('data-event-id')).toBe('common-7');
  });

  it('does not load an editor without row context', () => {
    const { root } = mountWidget([], null);
    const button = root.querySelector<HTMLButtonElement>('[data-testid="open-common-event-flowchart"]');
    expect(button).toBeNull();
    expect(root.querySelector('[data-testid="database-command-editor"]')).toBeNull();
  });

  it('loads the common event into the shared editor on mount', async () => {
    const { root } = mountWidget([], { id: 12 });
    await nextTick();
    await nextTick();
    expect(service.loadEventData).toHaveBeenCalledWith('common-12');
    expect(root.querySelector('[data-testid="database-command-editor"]')?.getAttribute('data-event-id')).toBe('common-12');
  });

  it('accepts a string row id', async () => {
    const { root } = mountWidget([], { id: '5' });
    await nextTick();
    await nextTick();
    expect(root.querySelector('[data-testid="database-command-editor"]')?.getAttribute('data-event-id')).toBe('common-5');
  });
});
