import { describe, expect, it } from 'vitest';
import RmvaItemNode from './RmvaItemNode';
import RmvaWeaponNode from './RmvaWeaponNode';
import RmvaArmorNode from './RmvaArmorNode';
import {
  RMVA_ITEM_NODE_TYPE,
  RMVA_WEAPON_NODE_TYPE,
  RMVA_ARMOR_NODE_TYPE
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

describe('RmvaItemNode (Change Items 126)', () => {
  it('declares Change Items metadata with in/out ports', () => {
    const plugin = RmvaItemNode(sdkFor({}, RMVA_ITEM_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_ITEM_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Change Items');
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out']);
  });

  it('renders item id + amount inputs (no equip field)', () => {
    const container = document.createElement('div');
    const params = { dataId: 4, operation: 0, operandType: 0, operand: 3 };
    RmvaItemNode(sdkFor(params, RMVA_ITEM_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_ITEM_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    expect(inputs[0].value).toBe('4'); // item id
    expect(inputs[1].value).toBe('3'); // amount
    // Item has Operation select only (no Include Equipped).
    expect(container.querySelectorAll('select')).toHaveLength(1);
  });

  it('editing the amount sets operand, forces constant operandType, marks dirty', () => {
    const params: Record<string, unknown> = { dataId: 1, operation: 0, operandType: 1, operand: 1 };
    const container = document.createElement('div');
    RmvaItemNode(sdkFor(params, RMVA_ITEM_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_ITEM_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    fireInput(inputs[1], '9'); // amount
    expect(params.operand).toBe(9);
    expect(params.operandType).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaWeaponNode (Change Weapons 127)', () => {
  it('declares Change Weapons metadata and an Include Equipped select', () => {
    const plugin = RmvaWeaponNode(sdkFor({}, RMVA_WEAPON_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_WEAPON_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Change Weapons');

    const container = document.createElement('div');
    const params = { dataId: 2, operation: 0, operandType: 0, operand: 1, includeEquip: false };
    RmvaWeaponNode(sdkFor(params, RMVA_WEAPON_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_WEAPON_NODE_TYPE,
      params
    });
    // Operation + Include Equipped = 2 selects.
    expect(container.querySelectorAll('select')).toHaveLength(2);
  });

  it('editing Include Equipped (No->Yes) sets includeEquip and marks dirty', () => {
    const params: Record<string, unknown> = {
      dataId: 2,
      operation: 0,
      operandType: 0,
      operand: 1,
      includeEquip: false
    };
    const container = document.createElement('div');
    RmvaWeaponNode(sdkFor(params, RMVA_WEAPON_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_WEAPON_NODE_TYPE,
      params
    });
    const selects = container.querySelectorAll('select');
    fireChange(selects[1], 1); // INCLUDE_EQUIP_OPTIONS[1] = Yes
    expect(params.includeEquip).toBe(true);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize includes the equip flag', () => {
    const result = RmvaWeaponNode(sdkFor({}, RMVA_WEAPON_NODE_TYPE)).serialize({
      dataId: 3,
      operation: 1,
      operandType: 0,
      operand: 2,
      includeEquip: true
    });
    expect(result).toEqual({
      opcode: RMVA_WEAPON_NODE_TYPE,
      params: { dataId: 3, operation: 1, operandType: 0, operand: 2, includeEquip: true }
    });
  });
});

describe('RmvaArmorNode (Change Armors 128)', () => {
  it('declares Change Armors metadata', () => {
    expect(RmvaArmorNode(sdkFor({}, RMVA_ARMOR_NODE_TYPE)).metadata.name).toBe('Change Armors');
    expect(RmvaArmorNode(sdkFor({}, RMVA_ARMOR_NODE_TYPE)).metadata.type).toBe(RMVA_ARMOR_NODE_TYPE);
  });
});
