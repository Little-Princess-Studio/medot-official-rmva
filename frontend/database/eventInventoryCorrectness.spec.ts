import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_ITEM_NODE_TYPE, RMVA_WEAPON_NODE_TYPE, RMVA_ARMOR_NODE_TYPE } from './eventCoalesce';
import type { FlowNode } from '../../../types/event';

let nextRubyId = 1;
function rubyArray(items: unknown[]): JsonGraph {
  const g = { __class: 'Array', __id: nextRubyId, items };
  nextRubyId += 1;
  return g;
}
function eventCommand(code: number, indent: number, parameters: unknown[]): JsonGraph {
  const g = {
    __class: 'RPG::EventCommand',
    __id: nextRubyId,
    ivars: { '@code': code, '@indent': indent, '@parameters': rubyArray(parameters) }
  };
  nextRubyId += 1;
  return g;
}
function listGraph(items: JsonGraph[]): JsonGraph {
  return { __class: 'Array', items };
}
function codesOf(exported: JsonGraph[]): unknown[] {
  return exported.map((c) => c.ivars?.['@code']);
}
function paramsItems(command: JsonGraph | undefined): unknown[] {
  const p = command?.ivars?.['@parameters'];
  return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items : [];
}
function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

/** A page giving an item, a weapon (keep equipped), and an armor. */
function inventoryPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(126, 0, [4, 0, 0, 3]), // +3 of item 4
    eventCommand(127, 0, [2, 0, 0, 1, true]), // +1 of weapon 2 (include equipped)
    eventCommand(128, 0, [5, 1, 0, 1, false]), // -1 of armor 5
    eventCommand(0, 0, [])
  ];
}

describe('Wave 2 Inventory edit-correctness — Items / Weapons / Armors rich nodes', () => {
  it('coalesces 126/127/128 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(inventoryPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_ITEM_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_WEAPON_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_ARMOR_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited inventory page round-trips Marshal-equal', () => {
    const source = inventoryPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([126, 127, 128, 0]);
  });

  it('editing the item id + amount regenerates a valid 126 (4 params); weapon + armor identical', () => {
    const flow = commandListToFlow(importEventCommands(inventoryPageGraph()));
    const itemNode = flow.nodes.find((n) => n.type === RMVA_ITEM_NODE_TYPE);
    if (itemNode === undefined) throw new Error('expected an item node');
    const params = paramsOf(itemNode);
    params.dataId = 7;
    params.operand = 10;
    params.operandType = 0;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 126))).toEqual([7, 0, 0, 10]);
    // Weapon (5 params, includeEquip) + armor untouched.
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 127))).toEqual([2, 0, 0, 1, true]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 128))).toEqual([5, 1, 0, 1, false]);
  });

  it('editing the weapon includeEquip regenerates a valid 127 preserving the 5th param', () => {
    const flow = commandListToFlow(importEventCommands(inventoryPageGraph()));
    const weaponNode = flow.nodes.find((n) => n.type === RMVA_WEAPON_NODE_TYPE);
    if (weaponNode === undefined) throw new Error('expected a weapon node');
    const params = paramsOf(weaponNode);
    params.includeEquip = false;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 127))).toEqual([2, 0, 0, 1, false]);
    // Item + armor untouched.
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 126))).toEqual([4, 0, 0, 3]);
  });
});
