import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_LOCATION_INFO_NODE_TYPE } from './eventCoalesce';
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

/** A page reading region info at a variable-designated position into a variable. */
function locationInfoPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(285, 0, [5, 1, 1, 7, 8]), // event id at (var7, var8) -> var5
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3h Location-info edit-correctness — Get Location Info 285', () => {
  it('coalesces 285 into an editable rich node', () => {
    const flow = commandListToFlow(importEventCommands(locationInfoPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_LOCATION_INFO_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (variable designation preserved)', () => {
    const source = locationInfoPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([285, 0]);
  });

  it('editing info type + store variable regenerates a valid 285', () => {
    const flow = commandListToFlow(importEventCommands(locationInfoPageGraph()));
    const node = flow.nodes.find((n) => n.type === RMVA_LOCATION_INFO_NODE_TYPE);
    if (node === undefined) throw new Error('expected a location-info node');
    const params = paramsOf(node);
    params.infoType = 5; // region id
    params.variableId = 9;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 285)))
      .toEqual([9, 5, 1, 7, 8]);
  });

  it('switching to direct position regenerates literal coordinates', () => {
    const flow = commandListToFlow(importEventCommands(locationInfoPageGraph()));
    const node = flow.nodes.find((n) => n.type === RMVA_LOCATION_INFO_NODE_TYPE);
    if (node === undefined) throw new Error('expected a location-info node');
    const params = paramsOf(node);
    params.designation = 0; // direct
    params.x = 12;
    params.y = 15;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 285)))
      .toEqual([5, 1, 0, 12, 15]);
  });
});
