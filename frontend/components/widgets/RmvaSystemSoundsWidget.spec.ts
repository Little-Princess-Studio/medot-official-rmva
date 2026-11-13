import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { i18n } from '@core/i18n';
import { useProjectStore } from '@core/store/useProjectStore';
import RmvaSystemSoundsWidget from './RmvaSystemSoundsWidget.vue';

vi.mock('@tauri-apps/plugin-fs', () => ({ readDir: vi.fn(async () => Array.from({ length: 300 }, (_, index) => ({ name: `Sound${index}.ogg`, isFile: true }))) }));
vi.mock('@tauri-apps/api/core', () => ({ convertFileSrc: (path: string) => path }));
afterEach(() => { document.body.innerHTML = ''; });

describe('system sound candidate rendering', () => {
  it('renders candidates only for the focused slot and retains names after blur', async () => {
    const pinia = createPinia(); setActivePinia(pinia);
    useProjectStore().project.projectPath = 'C:/sound-test';
    const wrapper = mount(RmvaSystemSoundsWidget, { attachTo: document.body, props: { field: { name: 'sounds', label: 'Sounds', type: 'json' }, modelValue: Array.from({ length: 24 }, () => ({ name: 'Sound1', volume: 80, pitch: 100 })) }, global: { plugins: [pinia, i18n] } });
    await vi.waitFor(() => { expect(wrapper.findAll('select')).toHaveLength(24); });
    expect(wrapper.findAll('option')).toHaveLength(48);
    const first = wrapper.find('select');
    await first.trigger('focus'); await nextTick();
    expect(wrapper.findAll('option').length).toBeLessThan(400);
    await vi.waitFor(() => { expect(first.findAll('option').length).toBeGreaterThan(250); });
    await first.trigger('blur');
    expect(wrapper.findAll('option')).toHaveLength(48);
    expect((first.element as HTMLSelectElement).value).toBe('Sound1');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    wrapper.unmount();
  });
});
