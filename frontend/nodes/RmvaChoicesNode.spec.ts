import { describe, expect, it } from 'vitest';
import RmvaChoicesNode from './RmvaChoicesNode';
import { RMVA_CHOICES_NODE_TYPE, WHEN_HANDLES, CANCEL_HANDLE } from '../database/eventStructural';
import { createPluginMetadataReader } from '@core/plugins/core/jsPluginManifest';

const editor = createPluginMetadataReader();

describe('RmvaChoicesNode (Show Choices 102)', () => {
  it('declares in + 4 when ports + cancel + out (fixed handle set)', () => {
    const plugin = RmvaChoicesNode(editor);
    expect(plugin.metadata.type).toBe(RMVA_CHOICES_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Show Choices');
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual([
      WHEN_HANDLES[0],
      WHEN_HANDLES[1],
      WHEN_HANDLES[2],
      WHEN_HANDLES[3],
      CANCEL_HANDLE,
      'out'
    ]);
  });

  it('renders the choice labels read-only', () => {
    const container = document.createElement('div');
    RmvaChoicesNode(editor).render(container, {
      id: 'n1',
      type: RMVA_CHOICES_NODE_TYPE,
      params: { choices: ['Yes', 'No'], hasCancel: true }
    });
    expect(container.textContent).toContain('1. Yes');
    expect(container.textContent).toContain('2. No');
    expect(container.textContent).toContain('Cancel');
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });

  it('omits the cancel hint when there is no cancel branch', () => {
    const container = document.createElement('div');
    RmvaChoicesNode(editor).render(container, {
      id: 'n1',
      type: RMVA_CHOICES_NODE_TYPE,
      params: { choices: ['Only'], hasCancel: false }
    });
    expect(container.textContent).toContain('1. Only');
    expect(container.textContent).not.toContain('Cancel branch');
  });

  it('serialize reflects choices + hasCancel', () => {
    const result = RmvaChoicesNode(editor).serialize({ choices: ['A', 'B'], hasCancel: false });
    expect(result).toEqual({
      opcode: RMVA_CHOICES_NODE_TYPE,
      params: { choices: ['A', 'B'], hasCancel: false }
    });
  });
});
