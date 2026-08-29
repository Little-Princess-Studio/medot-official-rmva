import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_CHANGE_EXP_NODE_TYPE, RMVA_CHANGE_LEVEL_NODE_TYPE } from './eventCoalesce';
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

/** A page changing EXP and level. */
function progressPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(315, 0, [0, 1, 0, 0, 500, true]), // +500 EXP actor 1, show level up
    eventCommand(316, 0, [0, 2, 0, 1, 7, false]), // level variable-operand (varId 7)
    eventCommand(0, 0, [])
  ];
}

describe('Wave 2 Progress edit-correctness — Change EXP / Change Level', () => {
  it('coalesces 315/316 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(progressPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_CHANGE_EXP_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_CHANGE_LEVEL_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (incl variable-operand level)', () => {
    const source = progressPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([315, 316, 0]);
  });

  it('editing the EXP amount + operation regenerates a valid 315 preserving showLevelUp; level identical', () => {
    const flow = commandListToFlow(importEventCommands(progressPageGraph()));
    const expNode = flow.nodes.find((n) => n.type === RMVA_CHANGE_EXP_NODE_TYPE);
    if (expNode === undefined) throw new Error('expected an EXP node');
    const params = paramsOf(expNode);
    params.operation = 1;
    params.constantValue = 1000;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 315))).toEqual([0, 1, 1, 0, 1000, true]);
    // The variable-operand level (316) is byte-identical (operand preserved).
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 316))).toEqual([0, 2, 0, 1, 7, false]);
  });
});
