import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { ref } from 'vue';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RmvaMapEventGraphic from './RmvaMapEventGraphic.vue';
const mocks = vi.hoisted(() => ({ load: vi.fn(), resolve: vi.fn(), api: vi.fn() }));
vi.mock('@core/services/EventFileService', () => ({ getEventService: () => ({ loadEventData: mocks.load }) }));
vi.mock('@core/store/editorApi', () => ({ useEditorApi: mocks.api }));
vi.mock('../graphicResolver', () => ({ resolveGraphicUrl: mocks.resolve }));
beforeEach(() => { setActivePinia(createPinia()); mocks.api.mockReturnValue({ activeEventId: ref(null) }); mocks.resolve.mockResolvedValue('asset://character.png'); });
describe('map event character graphic', () => {
  it('uses the native imported page when the document has no page settings', async () => {
    mocks.load.mockResolvedValue({ logic: {} });
    const wrapper = mount(RmvaMapEventGraphic, { props: { documentId: 'imported', size: 28, nativePage: { ivars: { '@graphic': { ivars: { '@tile_id': 0, '@character_name': 'People1', '@character_index': 2 } } } } } });
    await flushPromises();
    expect(wrapper.find('img').exists()).toBe(true);
    expect(mocks.resolve.mock.calls[mocks.resolve.mock.calls.length - 1]?.slice(0, 2)).toEqual(['People1', 'Characters']);
    wrapper.unmount();
  });
  it.each([['Actor1', 5, 384, 256, '-112px -112px'], ['$Actor', 5, 96, 128, '-28px 0px']])('crops front middle frame from %s', async (name, index, width, height, position) => {
    mocks.load.mockResolvedValue({ templateData: { page: { ivars: { '@graphic': { ivars: { '@character_name': name, '@character_index': index, '@tile_id': 0 } } } } } });
    const wrapper = mount(RmvaMapEventGraphic, { props: { documentId: 'page', size: 28 } });
    await flushPromises();
    const image = wrapper.get('img');
    Object.defineProperty(image.element, 'naturalWidth', { value: width });
    Object.defineProperty(image.element, 'naturalHeight', { value: height });
    await image.trigger('load');
    expect(wrapper.get('.event-character').attributes('style')).toContain(`background-position: ${position}`);
    expect(mocks.resolve.mock.calls[mocks.resolve.mock.calls.length - 1]?.slice(0, 2)).toEqual([name, 'Characters']);
    wrapper.unmount();
  });
  it('keeps the event marker when no character is assigned', async () => {
    mocks.load.mockResolvedValue({ templateData: { page: { ivars: { '@graphic': { ivars: { '@character_name': '' } } } } } });
    const wrapper = mount(RmvaMapEventGraphic, { props: { documentId: 'page', size: 28 } });
    await flushPromises(); expect(wrapper.find('img').exists()).toBe(false); expect(wrapper.text()).toBe('⚡'); wrapper.unmount();
  });
});
