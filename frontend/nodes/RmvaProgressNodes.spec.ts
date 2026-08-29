import { describe, expect, it } from 'vitest';
import RmvaChangeExpNode from './RmvaChangeExpNode';
import RmvaChangeLevelNode from './RmvaChangeLevelNode';
import { RMVA_CHANGE_EXP_NODE_TYPE, RMVA_CHANGE_LEVEL_NODE_TYPE } from '../database/eventCoalesce';
import { MedotEditorImpl } from '@core/plugins/core/MedotEditorSDK';
import type { NodeContext } from '@core/plugins/types/sdk';

function sdkFor(params: Record<string, unknown>, type: string) {
  const context: NodeContext = { id: 'n1', type, params };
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

describe('RmvaChangeExpNode (Change EXP 315)', () => {
  it('declares Change EXP metadata and includes a Show Level Up select', () => {
    const plugin = RmvaChangeExpNode(sdkFor({}, RMVA_CHANGE_EXP_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_CHANGE_EXP_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Change EXP');

    const container = document.createElement('div');
    const params = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 0, constantValue: 500, showLevelUp: true };
    RmvaChangeExpNode(sdkFor(params, RMVA_CHANGE_EXP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_EXP_NODE_TYPE,
      params
    });
    // Operation + Show Level Up = 2 selects.
    expect(container.querySelectorAll('select')).toHaveLength(2);
    expect(container.textContent).toContain('Show Level Up');
  });

  it('editing Show Level Up (Yes->No) sets showLevelUp and marks dirty', () => {
    const params: Record<string, unknown> = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 0, constantValue: 100, showLevelUp: true };
    const container = document.createElement('div');
    RmvaChangeExpNode(sdkFor(params, RMVA_CHANGE_EXP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_EXP_NODE_TYPE,
      params
    });
    const selects = container.querySelectorAll('select');
    fireChange(selects[1], 0); // FLAG_OPTIONS[0] = No
    expect(params.showLevelUp).toBe(false);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize includes showLevelUp', () => {
    const result = RmvaChangeExpNode(sdkFor({}, RMVA_CHANGE_EXP_NODE_TYPE)).serialize({
      actorDesignation: 0,
      actorId: 2,
      operation: 0,
      operandType: 0,
      constantValue: 250,
      showLevelUp: false
    });
    expect(result.params).toHaveProperty('showLevelUp', false);
  });
});

describe('RmvaChangeLevelNode (Change Level 316)', () => {
  it('declares Change Level metadata with a Show Level Up select', () => {
    expect(RmvaChangeLevelNode(sdkFor({}, RMVA_CHANGE_LEVEL_NODE_TYPE)).metadata.name).toBe('Change Level');

    const container = document.createElement('div');
    const params = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 0, constantValue: 3, showLevelUp: true };
    RmvaChangeLevelNode(sdkFor(params, RMVA_CHANGE_LEVEL_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_LEVEL_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('select')).toHaveLength(2);
  });

  it('editing the amount forces constant operandType and marks dirty', () => {
    const params: Record<string, unknown> = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 1, constantValue: 0, showLevelUp: true };
    const container = document.createElement('div');
    RmvaChangeLevelNode(sdkFor(params, RMVA_CHANGE_LEVEL_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_LEVEL_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    fireInput(inputs[1], '5'); // amount (index 0 = actor id)
    expect(params.constantValue).toBe(5);
    expect(params.operandType).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });
});
