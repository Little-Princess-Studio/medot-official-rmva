import { describe, expect, it } from 'vitest';
import RmvaVariableNode from './RmvaVariableNode';
import { RMVA_VARIABLE_NODE_TYPE } from '../database/eventCoalesce';
import { MedotEditorImpl } from '@core/plugins/core/MedotEditorSDK';
import type { NodeContext } from '@core/plugins/types/sdk';

function sdkFor(params: Record<string, unknown>) {
  const context: NodeContext = { id: 'n1', type: RMVA_VARIABLE_NODE_TYPE, params };
  return new MedotEditorImpl(context, {
    onRefresh: () => undefined,
    onParamUpdate: (key, value) => {
      params[key] = value;
    }
  });
}

function fireInput(el: Element | null, value: string): void {
  if (!(el instanceof HTMLInputElement)) throw new Error('expected an input');
  el.value = value;
  el.dispatchEvent(new Event('input'));
}

function fireChange(el: Element | null, optionIndex: number): void {
  if (!(el instanceof HTMLSelectElement)) throw new Error('expected a select');
  el.value = String(optionIndex);
  el.dispatchEvent(new Event('change'));
}

describe('RmvaVariableNode (Control Variables 122)', () => {
  it('declares Control Variables metadata with in/out ports', () => {
    const plugin = RmvaVariableNode(sdkFor({}));
    expect(plugin.metadata.type).toBe(RMVA_VARIABLE_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Control Variables');
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out']);
  });

  it('shows a constant-value input when operandKind === 0', () => {
    const container = document.createElement('div');
    const params = { startId: 1, endId: 1, operationType: 0, operandKind: 0, constantValue: 5 };
    RmvaVariableNode(sdkFor(params)).render(container, {
      id: 'n1',
      type: RMVA_VARIABLE_NODE_TYPE,
      params
    });
    // start id + end id + constant = 3 number inputs.
    expect(container.querySelectorAll('input')).toHaveLength(3);
    expect(container.textContent).not.toContain('preserved');
  });

  it('hides the constant input and shows a preserved-operand summary for non-constant kinds', () => {
    const container = document.createElement('div');
    const params = { startId: 1, endId: 1, operationType: 0, operandKind: 2 }; // random
    RmvaVariableNode(sdkFor(params)).render(container, {
      id: 'n1',
      type: RMVA_VARIABLE_NODE_TYPE,
      params
    });
    // Only start id + end id (no constant input).
    expect(container.querySelectorAll('input')).toHaveLength(2);
    expect(container.textContent).toContain('Random');
    expect(container.textContent).toContain('preserved');
  });

  it('editing the constant value sets it and marks dirty', () => {
    const params: Record<string, unknown> = {
      startId: 1,
      endId: 1,
      operationType: 0,
      operandKind: 0,
      constantValue: 0
    };
    const container = document.createElement('div');
    RmvaVariableNode(sdkFor(params)).render(container, {
      id: 'n1',
      type: RMVA_VARIABLE_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    fireInput(inputs[2], '42'); // constant value
    expect(params.constantValue).toBe(42);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing the operation select sets operationType and marks dirty', () => {
    const params: Record<string, unknown> = {
      startId: 1,
      endId: 1,
      operationType: 0,
      operandKind: 0,
      constantValue: 0
    };
    const container = document.createElement('div');
    RmvaVariableNode(sdkFor(params)).render(container, {
      id: 'n1',
      type: RMVA_VARIABLE_NODE_TYPE,
      params
    });
    fireChange(container.querySelector('select'), 3); // OPERATION_OPTIONS[3] = Mul
    expect(params.operationType).toBe(3);
    expect(params.__rmvaDirty).toBe(true);
  });
});
