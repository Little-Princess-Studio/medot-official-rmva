import { describe, expect, it } from 'vitest';
import RmvaLoopNode from './RmvaLoopNode';
import { RMVA_LOOP_NODE_TYPE, LOOP_BODY_HANDLE } from '../database/eventStructural';
import { createPluginMetadataReader } from '@core/plugins/core/jsPluginManifest';

const editor = createPluginMetadataReader();

describe('RmvaLoopNode (Loop 112)', () => {
  it('declares in + loopBody/out ports matching the structural handle', () => {
    const plugin = RmvaLoopNode(editor);
    expect(plugin.metadata.type).toBe(RMVA_LOOP_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Loop');
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual([LOOP_BODY_HANDLE, 'out']);
  });

  it('renders a read-only loop summary (no inputs)', () => {
    const container = document.createElement('div');
    RmvaLoopNode(editor).render(container, { id: 'n1', type: RMVA_LOOP_NODE_TYPE, params: {} });
    expect(container.textContent).toContain('Loop');
    expect(container.textContent).toContain('Break Loop');
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });

  it('serialize is a plain loop opcode', () => {
    expect(RmvaLoopNode(editor).serialize({})).toEqual({ opcode: RMVA_LOOP_NODE_TYPE, params: {} });
  });
});
