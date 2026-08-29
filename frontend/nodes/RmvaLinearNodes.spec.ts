import { describe, expect, it } from 'vitest';
import RmvaWaitNode from './RmvaWaitNode';
import RmvaGoldNode from './RmvaGoldNode';
import RmvaTransferNode from './RmvaTransferNode';
import {
  RMVA_WAIT_NODE_TYPE,
  RMVA_GOLD_NODE_TYPE,
  RMVA_TRANSFER_NODE_TYPE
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

describe('RmvaWaitNode (Wait 230)', () => {
  it('declares Wait metadata with in/out ports', () => {
    const plugin = RmvaWaitNode(sdkFor({}, RMVA_WAIT_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_WAIT_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Wait');
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out']);
  });

  it('editing the frame count sets frames and marks dirty', () => {
    const params: Record<string, unknown> = { frames: 60 };
    const container = document.createElement('div');
    RmvaWaitNode(sdkFor(params, RMVA_WAIT_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_WAIT_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '30');
    expect(params.frames).toBe(30);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaGoldNode (Change Gold 125)', () => {
  it('declares Change Gold metadata', () => {
    expect(RmvaGoldNode(sdkFor({}, RMVA_GOLD_NODE_TYPE)).metadata.name).toBe('Change Gold');
  });

  it('editing the amount sets operand, forces constant operandType, marks dirty', () => {
    const params: Record<string, unknown> = { operation: 0, operandType: 1, operand: 0 };
    const container = document.createElement('div');
    RmvaGoldNode(sdkFor(params, RMVA_GOLD_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_GOLD_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '500');
    expect(params.operand).toBe(500);
    expect(params.operandType).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing the operation select (Increase->Decrease) marks dirty', () => {
    const params: Record<string, unknown> = { operation: 0, operandType: 0, operand: 100 };
    const container = document.createElement('div');
    RmvaGoldNode(sdkFor(params, RMVA_GOLD_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_GOLD_NODE_TYPE,
      params
    });
    fireChange(container.querySelector('select'), 1); // OPERATION_OPTIONS[1] = Decrease
    expect(params.operation).toBe(1);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaTransferNode (Transfer Player 201)', () => {
  it('declares Transfer Player metadata', () => {
    expect(RmvaTransferNode(sdkFor({}, RMVA_TRANSFER_NODE_TYPE)).metadata.name).toBe('Transfer Player');
  });

  it('renders map/x/y inputs', () => {
    const container = document.createElement('div');
    const params = { designation: 0, mapId: 3, x: 10, y: 12, direction: 0, fade: 0 };
    RmvaTransferNode(sdkFor(params, RMVA_TRANSFER_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_TRANSFER_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    expect(inputs[0].value).toBe('3'); // mapId
    expect(inputs[1].value).toBe('10'); // x
    expect(inputs[2].value).toBe('12'); // y
  });

  it('editing x sets x, forces direct designation, marks dirty', () => {
    const params: Record<string, unknown> = { designation: 1, mapId: 1, x: 0, y: 0, direction: 0, fade: 0 };
    const container = document.createElement('div');
    RmvaTransferNode(sdkFor(params, RMVA_TRANSFER_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_TRANSFER_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    fireInput(inputs[1], '7'); // x
    expect(params.x).toBe(7);
    expect(params.designation).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });
});
