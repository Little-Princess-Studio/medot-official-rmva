import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import {
  RMVA_CHANGE_HP_NODE_TYPE,
  RMVA_CHANGE_MP_NODE_TYPE,
  RMVA_RECOVER_ALL_NODE_TYPE
} from './eventCoalesce';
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

/** A page changing HP, MP, and a full recovery. */
function statPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(311, 0, [0, 1, 0, 0, 50, true]), // +50 HP actor 1, allow KO
    eventCommand(312, 0, [0, 1, 1, 1, 7]), // MP variable-operand (varId 7), no knockout
    eventCommand(314, 0, [0, 0]), // recover whole party
    eventCommand(0, 0, [])
  ];
}

describe('Wave 2 Actor stat edit-correctness — Change HP / MP / Recover All', () => {
  it('coalesces 311/312/314 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(statPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_CHANGE_HP_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_CHANGE_MP_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_RECOVER_ALL_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (incl the variable-operand MP)', () => {
    const source = statPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([311, 312, 314, 0]);
  });

  it('editing the HP amount + operation regenerates a valid 311 preserving allowKnockout; MP + recover identical', () => {
    const flow = commandListToFlow(importEventCommands(statPageGraph()));
    const hpNode = flow.nodes.find((n) => n.type === RMVA_CHANGE_HP_NODE_TYPE);
    if (hpNode === undefined) throw new Error('expected an HP node');
    const params = paramsOf(hpNode);
    params.operation = 1;
    params.constantValue = 100;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 311))).toEqual([0, 1, 1, 0, 100, true]);
    // The variable-operand MP is byte-identical (operand tail preserved).
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 312))).toEqual([0, 1, 1, 1, 7]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 314))).toEqual([0, 0]);
  });

  it('editing the recover-all target regenerates a valid 314; others identical', () => {
    const flow = commandListToFlow(importEventCommands(statPageGraph()));
    const recoverNode = flow.nodes.find((n) => n.type === RMVA_RECOVER_ALL_NODE_TYPE);
    if (recoverNode === undefined) throw new Error('expected a recover node');
    const params = paramsOf(recoverNode);
    params.actorId = 4;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 314))).toEqual([0, 4]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 311))).toEqual([0, 1, 0, 0, 50, true]);
  });
});
