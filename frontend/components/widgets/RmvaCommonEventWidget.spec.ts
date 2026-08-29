import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computed, createApp, defineComponent, nextTick, provide, type App } from 'vue';
import { createPinia, setActivePinia } from 'pinia';
import RmvaCommonEventWidget from './RmvaCommonEventWidget.vue';
import { ROW_CONTEXT_KEY, type RowContext } from '../../../../schema/rowContext';
import { createTestI18n } from '../../../../i18n/testing';
import { useEditorApi } from '../../../../store/editorApi';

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

  it('enables the open button when a row id is available', () => {
    const { root } = mountWidget([], { id: 7 });
    const button = root.querySelector<HTMLButtonElement>('[data-testid="open-common-event-flowchart"]');
    expect(button).not.toBeNull();
    expect(button?.disabled).toBe(false);
  });

  it('disables the open button without row context (id unknown)', () => {
    const { root } = mountWidget([], null);
    const button = root.querySelector<HTMLButtonElement>('[data-testid="open-common-event-flowchart"]');
    expect(button?.disabled).toBe(true);
  });

  it('clicking open sets activeEventId to common-<id>', async () => {
    const { root } = mountWidget([], { id: 12 });
    const button = root.querySelector<HTMLButtonElement>('[data-testid="open-common-event-flowchart"]');
    button?.click();
    await nextTick();
    const editorApi = useEditorApi();
    expect(editorApi.activeEventId.value).toBe('common-12');
  });

  it('accepts a string row id', async () => {
    const { root } = mountWidget([], { id: '5' });
    root.querySelector<HTMLButtonElement>('[data-testid="open-common-event-flowchart"]')?.click();
    await nextTick();
    expect(useEditorApi().activeEventId.value).toBe('common-5');
  });
});
