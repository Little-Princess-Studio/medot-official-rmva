import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RmvaMapEventEditor from './RmvaMapEventEditor.vue';
import { useProjectStore, type MapEventPageSummary } from '../../../store/useProjectStore';

vi.mock('../../../components/EventLogicEditor.vue', () => ({
  default: {
    name: 'EventLogicEditor',
    props: { eventId: { type: String, required: true } },
    emits: ['close'],
    template: '<div data-editor="inner-event" :data-event-id="eventId" />'
  }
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
  });

  it('renders a page tab per page and forwards the active page id to the inner editor', () => {
    seedEvent(twoPages);
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p0' } });

    const tabs = wrapper.findAll('[data-page-index]');
    expect(tabs).toHaveLength(2);
    expect(wrapper.find('[data-editor="inner-event"]').attributes('data-event-id')).toBe('map1-ev7-p0');
    // Page 0 tab is active.
    expect(tabs[0].classes()).toContain('rmva-map-event-editor__tab--active');
    expect(tabs[1].classes()).not.toContain('rmva-map-event-editor__tab--active');
  });

  it('switches the store active id to the sibling page document on tab click', async () => {
    seedEvent(twoPages);
    const store = useProjectStore();
    store.activeEventId = 'map1-ev7-p0';
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p0' } });

    await wrapper.findAll('[data-page-index]')[1].trigger('click');

    expect(store.activeEventId).toBe('map1-ev7-p1');
  });

  it('shows the active page trigger and condition metadata', () => {
    seedEvent(twoPages);
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p1' } });

    const meta = wrapper.find('[data-testid="page-meta"]').text();
    expect(meta).toContain('Page 2');
    expect(meta).toContain('Auto/Parallel');
    expect(meta).toContain('Condition set');
  });

  it('hides tabs and just renders the inner editor for a single-page event', () => {
    seedEvent([{ pageIndex: 0, documentId: 'map1-ev7-p0', triggerType: 'Action', hasCondition: false }]);
    const wrapper = mount(RmvaMapEventEditor, { props: { eventId: 'map1-ev7-p0' } });

    expect(wrapper.find('[data-testid="page-tabs"]').exists()).toBe(false);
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
