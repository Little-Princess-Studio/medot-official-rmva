import { describe, expect, it } from 'vitest';
import RmvaLocationInfoNode from './RmvaLocationInfoNode';
import { RMVA_LOCATION_INFO_NODE_TYPE } from '../database/eventCoalesce';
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

describe('RmvaLocationInfoNode (Get Location Info 285)', () => {
  it('declares metadata and renders the field set', () => {
    const plugin = RmvaLocationInfoNode(sdkFor({}, RMVA_LOCATION_INFO_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_LOCATION_INFO_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Get Location Info');

    const container = document.createElement('div');
    const params = { variableId: 5, infoType: 1, designation: 0, x: 10, y: 20 };
    RmvaLocationInfoNode(sdkFor(params, RMVA_LOCATION_INFO_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_LOCATION_INFO_NODE_TYPE,
      params
    });
    // variableId, x, y = 3 inputs; infoType, designation = 2 selects.
    expect(container.querySelectorAll('input')).toHaveLength(3);
    expect(container.querySelectorAll('select')).toHaveLength(2);
  });

  it('editing the info type marks dirty', () => {
    const params: Record<string, unknown> = { variableId: 5, infoType: 0, designation: 0, x: 0, y: 0 };
    const container = document.createElement('div');
    RmvaLocationInfoNode(sdkFor(params, RMVA_LOCATION_INFO_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_LOCATION_INFO_NODE_TYPE,
      params
    });
    fireChange(container.querySelectorAll('select')[0], 5); // Region ID
    expect(params.infoType).toBe(5);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing the store variable marks dirty', () => {
    const params: Record<string, unknown> = { variableId: 5, infoType: 0, designation: 0, x: 0, y: 0 };
    const container = document.createElement('div');
    RmvaLocationInfoNode(sdkFor(params, RMVA_LOCATION_INFO_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_LOCATION_INFO_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[0], '12');
    expect(params.variableId).toBe(12);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips all five fields', () => {
    const result = RmvaLocationInfoNode(sdkFor({}, RMVA_LOCATION_INFO_NODE_TYPE)).serialize({
      variableId: 3, infoType: 5, designation: 1, x: 7, y: 8
    });
    expect(result.params).toEqual({ variableId: 3, infoType: 5, designation: 1, x: 7, y: 8 });
  });
});
