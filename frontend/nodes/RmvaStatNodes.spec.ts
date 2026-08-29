import { describe, expect, it } from 'vitest';
import RmvaChangeHpNode from './RmvaChangeHpNode';
import RmvaChangeMpNode from './RmvaChangeMpNode';
import RmvaRecoverAllNode from './RmvaRecoverAllNode';
import {
  RMVA_CHANGE_HP_NODE_TYPE,
  RMVA_CHANGE_MP_NODE_TYPE,
  RMVA_RECOVER_ALL_NODE_TYPE
} from '../database/eventCoalesce';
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

describe('RmvaChangeHpNode (Change HP 311)', () => {
  it('declares Change HP metadata and includes an Allow Knockout select', () => {
    const plugin = RmvaChangeHpNode(sdkFor({}, RMVA_CHANGE_HP_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_CHANGE_HP_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Change HP');

    const container = document.createElement('div');
    const params = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 0, constantValue: 50, allowKnockout: false };
    RmvaChangeHpNode(sdkFor(params, RMVA_CHANGE_HP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_HP_NODE_TYPE,
      params
    });
    // Operation + Allow Knockout = 2 selects.
    expect(container.querySelectorAll('select')).toHaveLength(2);
  });

  it('editing the amount sets constantValue, forces constant operandType, marks dirty', () => {
    const params: Record<string, unknown> = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 1, constantValue: 0, allowKnockout: false };
    const container = document.createElement('div');
    RmvaChangeHpNode(sdkFor(params, RMVA_CHANGE_HP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_HP_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    fireInput(inputs[1], '99'); // amount (index 0 is actor id)
    expect(params.constantValue).toBe(99);
    expect(params.operandType).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing Allow Knockout (No->Yes) marks dirty', () => {
    const params: Record<string, unknown> = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 0, constantValue: 10, allowKnockout: false };
    const container = document.createElement('div');
    RmvaChangeHpNode(sdkFor(params, RMVA_CHANGE_HP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_HP_NODE_TYPE,
      params
    });
    const selects = container.querySelectorAll('select');
    fireChange(selects[1], 1); // KNOCKOUT_OPTIONS[1] = Yes
    expect(params.allowKnockout).toBe(true);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaChangeMpNode (Change MP 312)', () => {
  it('declares Change MP metadata WITHOUT a knockout select (1 select only)', () => {
    expect(RmvaChangeMpNode(sdkFor({}, RMVA_CHANGE_MP_NODE_TYPE)).metadata.name).toBe('Change MP');

    const container = document.createElement('div');
    const params = { actorDesignation: 0, actorId: 1, operation: 0, operandType: 0, constantValue: 20 };
    RmvaChangeMpNode(sdkFor(params, RMVA_CHANGE_MP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_MP_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('select')).toHaveLength(1);
  });

  it('serialize omits allowKnockout for MP', () => {
    const result = RmvaChangeMpNode(sdkFor({}, RMVA_CHANGE_MP_NODE_TYPE)).serialize({
      actorDesignation: 0,
      actorId: 2,
      operation: 1,
      operandType: 0,
      constantValue: 15
    });
    expect(result.params).not.toHaveProperty('allowKnockout');
  });
});

describe('RmvaRecoverAllNode (Recover All 314)', () => {
  it('declares Recover All metadata with a single actor id input', () => {
    const plugin = RmvaRecoverAllNode(sdkFor({}, RMVA_RECOVER_ALL_NODE_TYPE));
    expect(plugin.metadata.name).toBe('Recover All');

    const container = document.createElement('div');
    const params = { actorDesignation: 0, actorId: 3 };
    RmvaRecoverAllNode(sdkFor(params, RMVA_RECOVER_ALL_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_RECOVER_ALL_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(1);
  });

  it('editing the actor id marks dirty and forces direct designation', () => {
    const params: Record<string, unknown> = { actorDesignation: 1, actorId: 0 };
    const container = document.createElement('div');
    RmvaRecoverAllNode(sdkFor(params, RMVA_RECOVER_ALL_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_RECOVER_ALL_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '2');
    expect(params.actorId).toBe(2);
    expect(params.actorDesignation).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });
});
