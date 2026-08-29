import { describe, expect, it } from 'vitest';
import RmvaIfNode from './RmvaIfNode';
import { RMVA_IF_NODE_TYPE, IF_THEN_HANDLE, IF_ELSE_HANDLE } from '../database/eventStructural';
import { createPluginMetadataReader } from '@core/plugins/core/jsPluginManifest';

const editor = createPluginMetadataReader();

describe('RmvaIfNode (Conditional Branch 111)', () => {
  it('declares in + then/else/out ports matching the structural handles', () => {
    const plugin = RmvaIfNode(editor);
    expect(plugin.metadata.type).toBe(RMVA_IF_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Conditional Branch');
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual([IF_THEN_HANDLE, IF_ELSE_HANDLE, 'out']);
  });

  it('positions then on the left and else on the right', () => {
    const outputs = RmvaIfNode(editor).metadata.outputs ?? [];
    expect(outputs.find((p) => p.id === IF_THEN_HANDLE)?.position).toBe('left');
    expect(outputs.find((p) => p.id === IF_ELSE_HANDLE)?.position).toBe('right');
  });

  it('renders the read-only condition summary', () => {
    const container = document.createElement('div');
    RmvaIfNode(editor).render(container, {
      id: 'n1',
      type: RMVA_IF_NODE_TYPE,
      params: { conditionSummary: 'Switch [5] is ON', hasElse: true }
    });
    expect(container.textContent).toContain('Switch [5] is ON');
    expect(container.textContent).toContain('Then');
    expect(container.textContent).toContain('Else');
    // Read-only: no inputs.
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });

  it('shows only Then when there is no else branch', () => {
    const container = document.createElement('div');
    RmvaIfNode(editor).render(container, {
      id: 'n1',
      type: RMVA_IF_NODE_TYPE,
      params: { conditionSummary: 'Condition', hasElse: false }
    });
    expect(container.textContent).toContain('Then');
    expect(container.textContent).not.toContain('Else');
  });

  it('serialize reflects the condition + hasElse', () => {
    const result = RmvaIfNode(editor).serialize({ conditionSummary: 'X', hasElse: true });
    expect(result).toEqual({ opcode: RMVA_IF_NODE_TYPE, params: { conditionSummary: 'X', hasElse: true } });
  });
});
