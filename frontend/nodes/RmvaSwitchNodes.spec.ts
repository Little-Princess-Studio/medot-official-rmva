import { describe, expect, it } from 'vitest';
import RmvaSwitchNode from './RmvaSwitchNode';
import RmvaSelfSwitchNode from './RmvaSelfSwitchNode';
import { RMVA_SWITCH_NODE_TYPE, RMVA_SELF_SWITCH_NODE_TYPE } from '../database/eventCoalesce';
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
  // The SDK's createSelect uses the option INDEX as the <option> value.
  el.value = String(optionIndex);
  el.dispatchEvent(new Event('change'));
}

describe('RmvaSwitchNode (Control Switches 121)', () => {
  it('declares Control Switches metadata with in/out ports', () => {
    const plugin = RmvaSwitchNode(sdkFor({}, RMVA_SWITCH_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_SWITCH_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Control Switches');
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out']);
  });

  it('renders the switch range inputs', () => {
    const container = document.createElement('div');
    const params = { startId: 3, endId: 5, value: 0 };
    RmvaSwitchNode(sdkFor(params, RMVA_SWITCH_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SWITCH_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    expect(inputs[0].value).toBe('3');
    expect(inputs[1].value).toBe('5');
  });

  it('editing the first switch id sets startId and marks dirty', () => {
    const params: Record<string, unknown> = { startId: 1, endId: 1, value: 0 };
    const container = document.createElement('div');
    RmvaSwitchNode(sdkFor(params, RMVA_SWITCH_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SWITCH_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '12');
    expect(params.startId).toBe(12);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing the operation select sets value and marks dirty', () => {
    const params: Record<string, unknown> = { startId: 1, endId: 1, value: 0 };
    const container = document.createElement('div');
    RmvaSwitchNode(sdkFor(params, RMVA_SWITCH_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SWITCH_NODE_TYPE,
      params
    });
    fireChange(container.querySelector('select'), 1); // VALUE_OPTIONS[1] = OFF (value 1)
    expect(params.value).toBe(1);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize reflects the editable fields', () => {
    const result = RmvaSwitchNode(sdkFor({}, RMVA_SWITCH_NODE_TYPE)).serialize({ startId: 2, endId: 4, value: 1 });
    expect(result).toEqual({ opcode: RMVA_SWITCH_NODE_TYPE, params: { startId: 2, endId: 4, value: 1 } });
  });
});

describe('RmvaSelfSwitchNode (Control Self Switch 123)', () => {
  it('declares Control Self Switch metadata', () => {
    const plugin = RmvaSelfSwitchNode(sdkFor({}, RMVA_SELF_SWITCH_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_SELF_SWITCH_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Control Self Switch');
  });

  it('editing the self-switch letter sets ch and marks dirty', () => {
    const params: Record<string, unknown> = { ch: 'A', value: 0 };
    const container = document.createElement('div');
    RmvaSelfSwitchNode(sdkFor(params, RMVA_SELF_SWITCH_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SELF_SWITCH_NODE_TYPE,
      params
    });
    fireChange(container.querySelector('select'), 2); // CHAR_OPTIONS[2] = 'C'
    expect(params.ch).toBe('C');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize reflects ch + value', () => {
    const result = RmvaSelfSwitchNode(sdkFor({}, RMVA_SELF_SWITCH_NODE_TYPE)).serialize({ ch: 'B', value: 1 });
    expect(result).toEqual({ opcode: RMVA_SELF_SWITCH_NODE_TYPE, params: { ch: 'B', value: 1 } });
  });
});
