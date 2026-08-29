import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_WAIT_NODE_TYPE, RMVA_GOLD_NODE_TYPE, RMVA_TRANSFER_NODE_TYPE } from './eventCoalesce';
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

/** A page mixing wait, gold, and transfer. */
function linearPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(125, 0, [0, 0, 1000]), // Change Gold +1000
    eventCommand(230, 0, [60]), // Wait 60 frames
    eventCommand(201, 0, [0, 3, 10, 12, 2, 0]), // Transfer to map 3 (10,12)
    eventCommand(0, 0, [])
  ];
}

describe('Wave 2 Linear edit-correctness — Wait / Gold / Transfer rich nodes', () => {
  it('coalesces 125/230/201 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(linearPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_GOLD_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_WAIT_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_TRANSFER_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited linear page round-trips Marshal-equal', () => {
    const source = linearPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([125, 230, 201, 0]);
  });

  it('editing the wait frames regenerates a valid 230; gold + transfer identical', () => {
    const flow = commandListToFlow(importEventCommands(linearPageGraph()));
    const waitNode = flow.nodes.find((n) => n.type === RMVA_WAIT_NODE_TYPE);
    if (waitNode === undefined) throw new Error('expected a wait node');
    const params = paramsOf(waitNode);
    params.frames = 15;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 230))).toEqual([15]);
    // Gold + transfer untouched.
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 125))).toEqual([0, 0, 1000]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 201))).toEqual([0, 3, 10, 12, 2, 0]);
  });

  it('editing the transfer destination regenerates a valid 201; others identical', () => {
    const flow = commandListToFlow(importEventCommands(linearPageGraph()));
    const transferNode = flow.nodes.find((n) => n.type === RMVA_TRANSFER_NODE_TYPE);
    if (transferNode === undefined) throw new Error('expected a transfer node');
    const params = paramsOf(transferNode);
    params.mapId = 7;
    params.x = 4;
    params.y = 8;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 201))).toEqual([0, 7, 4, 8, 2, 0]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 125))).toEqual([0, 0, 1000]);
  });

  it('editing the gold amount + operation regenerates a valid 125', () => {
    const flow = commandListToFlow(importEventCommands(linearPageGraph()));
    const goldNode = flow.nodes.find((n) => n.type === RMVA_GOLD_NODE_TYPE);
    if (goldNode === undefined) throw new Error('expected a gold node');
    const params = paramsOf(goldNode);
    params.operation = 1;
    params.operand = 250;
    params.operandType = 0;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 125))).toEqual([1, 0, 250]);
  });
});
