import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import FidelityReport from './FidelityReport.vue';
import { createTestI18n } from '../../../i18n/testing';
import { verifyFidelity, type FidelityResult, type FidelityFileResult } from '../verifier';

function mountReport(result: FidelityResult) {
  return mount(FidelityReport, {
    props: { result },
    global: { plugins: [createTestI18n()] }
  });
}

const cleanFiles: FidelityFileResult[] = ['Map001', 'Map002', 'Map003'].map((name) => ({
  sourcePath: `/source/${name}.rvdata2`,
  outputPath: `/output/${name}.rvdata2`,
  kind: 'map',
  written: true,
  compared: true,
  marshalEqual: true,
  sourceHash: `source-${name}`,
  outputHash: `output-${name}`,
  diffSummary: []
}));

const cleanResult: FidelityResult = verifyFidelity(3, cleanFiles, {
  mappedFields: ['a', 'b', 'c', 'd', 'e'],
  preservedOpaqueFields: ['x', 'y'],
  droppedFields: [],
  unsupportedFields: []
});

describe('FidelityReport', () => {
  it('renders mapped, opaque, and dropped counts', () => {
    const wrapper = mountReport(cleanResult);

    expect(wrapper.find('[data-rmva-fidelity-report]').exists()).toBe(true);
    expect(wrapper.find('[data-fidelity-mapped]').text()).toBe('5');
    expect(wrapper.find('[data-fidelity-opaque]').text()).toBe('2');
    expect(wrapper.find('[data-fidelity-dropped]').text()).toBe('0');
    expect(wrapper.find('[data-fidelity-files]').text()).toBe('3');
    expect(wrapper.find('[data-fidelity-compared]').text()).toBe('3');
  });

  it('shows a clean round-trip status and the no-dropped message when nothing was dropped', () => {
    const wrapper = mountReport(cleanResult);

    expect(wrapper.find('[data-fidelity-roundtrip]').classes()).toContain('is-ok');
    expect(wrapper.find('[data-fidelity-no-dropped]').exists()).toBe(true);
    expect(wrapper.find('[data-fidelity-dropped-list]').exists()).toBe(false);
    expect(wrapper.find('[data-fidelity-warning-reasons]').exists()).toBe(false);
  });

  it('lists each dropped field and flags the round-trip as a warning', () => {
    const wrapper = mountReport(verifyFidelity(3, cleanFiles, {
      mappedFields: cleanResult.mappedFields,
      preservedOpaqueFields: cleanResult.preservedOpaqueFields,
      droppedFields: ['RPG::Map.@secret_flag', 'RPG::Event.@custom'],
      unsupportedFields: []
    }));

    expect(wrapper.find('[data-fidelity-roundtrip]').classes()).toContain('is-warn');
    expect(wrapper.find('[data-fidelity-dropped]').text()).toBe('2');

    const list = wrapper.find('[data-fidelity-dropped-list]');
    expect(list.exists()).toBe(true);
    const items = list.findAll('li').map((item) => item.text());
    expect(items).toEqual(['RPG::Event.@custom', 'RPG::Map.@secret_flag']);
  });

  it('explains a warning caused only by unsupported fields', () => {
    const wrapper = mountReport(verifyFidelity(3, cleanFiles, {
      mappedFields: cleanResult.mappedFields,
      preservedOpaqueFields: cleanResult.preservedOpaqueFields,
      droppedFields: [],
      unsupportedFields: ['Data/Scripts.rvdata2', 'Data/Custom.rvdata2']
    }));

    expect(wrapper.find('[data-fidelity-roundtrip]').text()).toBe('Round-trip: Warning');
    expect(wrapper.find('[data-fidelity-no-dropped]').exists()).toBe(false);
    expect(wrapper.find('[data-fidelity-warning-reasons]').text()).toContain('unsupported RMVA data');
    expect(wrapper.findAll('[data-fidelity-unsupported-list] li').map((item) => item.text())).toEqual([
      'Data/Custom.rvdata2',
      'Data/Scripts.rvdata2'
    ]);
  });

  it('explains a warning caused only by a marshal mismatch and shows its diff summary', () => {
    const wrapper = mountReport(verifyFidelity(3, [
      cleanFiles[0],
      {
        sourcePath: '/source/Data/Map002.rvdata2',
        outputPath: '/output/Data/Map002.rvdata2',
        kind: 'map',
        written: true,
        compared: true,
        marshalEqual: false,
        sourceHash: 'source-Map002',
        outputHash: 'output-Map002',
        diffSummary: ['RPG::Map.@events[1].@x', 'RPG::Map.@events[1].@y']
      },
      cleanFiles[2]
    ], {
      mappedFields: cleanResult.mappedFields,
      preservedOpaqueFields: cleanResult.preservedOpaqueFields,
      droppedFields: [],
      unsupportedFields: []
    }));

    expect(wrapper.find('[data-fidelity-roundtrip]').text()).toBe('Round-trip: Warning');
    expect(wrapper.find('[data-fidelity-file-failures]').text()).toContain('Map002.rvdata2');
    expect(wrapper.find('[data-fidelity-file-failures]').text()).toContain('Marshal diff detected');
    expect(wrapper.find('[data-fidelity-diff-summary]').text()).toContain('RPG::Map.@events[1].@x');
    expect(wrapper.find('[data-fidelity-diff-summary]').text()).toContain('RPG::Map.@events[1].@y');
  });

  it('keeps a fully passing result in the OK state without warning sections', () => {
    const wrapper = mountReport(cleanResult);

    expect(wrapper.find('[data-fidelity-roundtrip]').text()).toBe('Round-trip: OK');
    expect(wrapper.find('[data-fidelity-roundtrip-summary]').text()).toContain('safe to open');
    expect(wrapper.find('[data-fidelity-warning-reasons]').exists()).toBe(false);
    expect(wrapper.find('[data-fidelity-unsupported-list]').exists()).toBe(false);
    expect(wrapper.find('[data-fidelity-file-failures]').exists()).toBe(false);
  });

  it('explains the real warning case when no fields were dropped', () => {
    const files = Array.from({ length: 15 }, (_, index): FidelityFileResult => ({
      sourcePath: `/source/Data/Map${String(index + 1).padStart(3, '0')}.rvdata2`,
      outputPath: `/output/Data/Map${String(index + 1).padStart(3, '0')}.rvdata2`,
      kind: 'map',
      written: true,
      compared: true,
      marshalEqual: index !== 8,
      sourceHash: `source-${index}`,
      outputHash: `output-${index}`,
      diffSummary: index === 8 ? ['RPG::Map.@display_name'] : []
    }));
    const wrapper = mountReport(verifyFidelity(15, files, {
      mappedFields: Array.from({ length: 52 }, (_, index) => `mapped.${index}`),
      preservedOpaqueFields: Array.from({ length: 89 }, (_, index) => `opaque.${index}`),
      droppedFields: [],
      unsupportedFields: []
    }));

    expect(wrapper.find('[data-fidelity-dropped]').text()).toBe('0');
    expect(wrapper.find('[data-fidelity-roundtrip]').text()).toBe('Round-trip: Warning');
    expect(wrapper.find('[data-fidelity-no-dropped]').exists()).toBe(false);
    expect(wrapper.find('[data-fidelity-roundtrip-summary]').text()).toContain('not safe to open');
    expect(wrapper.find('[data-fidelity-warning-reasons]').text()).toContain('1 file did not round-trip cleanly');
    expect(wrapper.find('[data-fidelity-file-failures]').text()).toContain('Map009.rvdata2');
    expect(wrapper.find('[data-fidelity-diff-summary]').text()).toContain('RPG::Map.@display_name');
  });

  it('emits close when the close button is clicked', async () => {
    const wrapper = mountReport(cleanResult);

    await wrapper.find('.fidelity-report__close').trigger('click');

    expect(wrapper.emitted('close')).toHaveLength(1);
  });
});
