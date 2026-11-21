import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, nextTick, type PropType } from 'vue';
import type { EventLogicDraftView } from '@core/components/EventLogicEditor.vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RmvaMapEventEditor from './RmvaMapEventEditor.vue';
import { useProjectStore, type MapEventPageSummary } from '@core/store/useProjectStore';
import { newEventPage } from '../database/eventPage';

const service = vi.hoisted(() => ({ loadEventData: vi.fn(), registered: vi.fn() }));
vi.mock('@core/services/EventFileService', () => ({ getEventService: () => service, getProjectEventService: () => service }));
vi.mock('./RmvaEventPageSettings.vue', () => ({ default: { props: ['modelValue'], template: '<aside />' } }));

vi.mock('@core/components/EventLogicEditor.vue', () => ({
  default: defineComponent({
    name: 'EventLogicEditor',
    props: { eventId: { type: String, required: true }, registerDraftView: { type: Function as PropType<(view: EventLogicDraftView) => () => void>, default: undefined } },
    emits: ['close'],
    async mounted() {
      const { contentRevision } = await import('@core/agent/editOperations');
      const revision = await contentRevision(await service.loadEventData(this.eventId));
      let saving = false;
      if (!this.registerDraftView) return;
      this.registerDraftView({
        canInstall: basis => typeof basis !== 'string' && basis.expectedRevision === revision
          && basis.expectedViewRevision === this.eventId && saving === !!basis.saving,
        install: Object.assign(() => undefined, { actions: {
          inspect: () => ({ viewRevision: this.eventId, dirty: false, canUndo: false, canRedo: false }),
          history: () => false,
          save: async () => ({ changed: false, revision, persistence: 'none' as const }),
          reserveInstall() { saving = true; return () => { saving = false; }; }
        } })
      });
      service.registered(this.eventId);
    },
    template: '<div data-editor="inner-event" :data-event-id="eventId"><slot name="page-controls" /></div>'
  })
}));

function seedEvent(pages: MapEventPageSummary[]): void {
  const store = useProjectStore();
  store.project.maps['1'] = {
    width: 4,
    height: 4,
    tileSize: 32,
    layers: [],
    events: {
      '7': { x: 1, y: 1, triggerType: 'Action', eventId: '7', pageCount: pages.length, pages }
    }
  };
  store.currentMapId = '1';
}

const twoPages: MapEventPageSummary[] = [
  { pageIndex: 0, documentId: 'map1-ev7-p0', triggerType: 'Action', hasCondition: false },
  { pageIndex: 1, documentId: 'map1-ev7-p1', triggerType: 'Auto', hasCondition: true }
];

describe('RmvaMapEventEditor', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    service.registered.mockClear();
    service.loadEventData.mockImplementation(async (id: string) => ({ metadata: { id }, templateData: { page: newEventPage() } }));
  });

  it('renders a page tab per page and forwards the active page id to the inner editor', () => {
    seedEvent(twoPages);
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p0' } });

    const tabs = wrapper.findAll('[data-page-index]');
    expect(tabs).toHaveLength(2);
    expect(wrapper.find('[data-editor="inner-event"]').attributes('data-event-id')).toBe('map1-ev7-p0');
    // Page 0 tab is active.
    expect(tabs[0].attributes('aria-pressed')).toBe('true');
    expect(tabs[1].attributes('aria-pressed')).toBe('false');
  });

  it('switches the store active id to the sibling page document on tab click', async () => {
    seedEvent(twoPages);
    const store = useProjectStore();
    store.activeEventId = 'map1-ev7-p0';
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p0' } });
    await flushPromises();
    await vi.waitFor(() => expect(service.registered).toHaveBeenCalledWith('map1-ev7-p0'));

    await wrapper.findAll('[data-page-index]')[1].trigger('click');

    await vi.waitFor(() => expect(store.activeEventId).toBe('map1-ev7-p1'));
  });

  it('shows the active page number and marks conditional pages', () => {
    seedEvent(twoPages);
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p1' } });

    const meta = wrapper.find('[data-testid="page-meta"]').text();
    expect(meta).toContain('Page 2');
    expect(wrapper.findAll('[data-page-index]')[1].text()).toContain('•');
  });

  it('keeps the single page accessible for page management', () => {
    seedEvent([{ pageIndex: 0, documentId: 'map1-ev7-p0', triggerType: 'Action', hasCondition: false }]);
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p0' } });

    expect(wrapper.findAll('[data-page-index]')).toHaveLength(1);
    expect(wrapper.find('[data-editor="inner-event"]').attributes('data-event-id')).toBe('map1-ev7-p0');
  });

  it('degrades to a plain inner editor for a non-page id (common event)', () => {
    setActivePinia(createPinia());
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'common-7' } });

    expect(wrapper.find('[data-testid="page-tabs"]').exists()).toBe(false);
    expect(wrapper.find('[data-editor="inner-event"]').attributes('data-event-id')).toBe('common-7');
  });

  it('re-emits the inner editor close event', async () => {
    seedEvent(twoPages);
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p0' } });

    wrapper.findComponent({ name: 'EventLogicEditor' }).vm.$emit('close');
    await nextTick();

    expect(wrapper.emitted('close')).toBeTruthy();
  });
});
