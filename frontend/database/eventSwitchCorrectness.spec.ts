import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_SWITCH_NODE_TYPE, RMVA_SELF_SWITCH_NODE_TYPE } from './eventCoalesce';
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
function paramsItems(command: JsonGraph): unknown[] {
  const p = command.ivars?.['@parameters'];
  return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items : [];
}
function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

/** A page with a switch, a self-switch, and a switch INSIDE an if-branch. */
function switchPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(121, 0, [1, 1, 0]), // Control Switch [1] = ON
    eventCommand(123, 0, ['A', 0]), // Self Switch A = ON
    eventCommand(111, 0, [0, 2, 0]), // If Switch [2] ON
    eventCommand(121, 1, [3, 5, 1]), // then: Control Switches [3..5] = OFF
    eventCommand(412, 0, []), // Branch End
    eventCommand(0, 0, [])
  ];
}

describe('Wave 2 Switch edit-correctness — Control Switches / Self Switch rich nodes', () => {
  it('coalesces 121 and 123 into editable rich nodes (incl. inside an if-branch)', () => {
    const flow = commandListToFlow(importEventCommands(switchPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_SWITCH_NODE_TYPE)).toHaveLength(2); // top + in-branch
    expect(flow.nodes.filter((n) => n.type === RMVA_SELF_SWITCH_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited switches round-trip Marshal-equal', () => {
    const source = switchPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([121, 123, 111, 121, 412, 0]);
  });

  it('editing the first switch value (ON->OFF) regenerates a valid 121; others identical', () => {
    const flow = commandListToFlow(importEventCommands(switchPageGraph()));
    // The first top-level switch is [1,1,0]; the in-branch one is [3,5,1].
    const topSwitch = flow.nodes.find(
      (n) => n.type === RMVA_SWITCH_NODE_TYPE && paramsOf(n).startId === 1
    );
    if (topSwitch === undefined) throw new Error('expected the top-level switch node');
    const params = paramsOf(topSwitch);
    params.value = 1;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(codesOf(exported)).toEqual([121, 123, 111, 121, 412, 0]);

    // The edited 121 is now [1,1,1]; the in-branch 121 stays [3,5,1].
    const switches = exported.filter((c) => c.ivars?.['@code'] === 121).map(paramsItems);
    expect(switches).toContainEqual([1, 1, 1]);
    expect(switches).toContainEqual([3, 5, 1]);

    // The self-switch (123 ['A',0]) is byte-identical.
    const selfSwitch = exported.find((c) => c.ivars?.['@code'] === 123);
    expect(paramsItems(selfSwitch as JsonGraph)).toEqual(['A', 0]);
  });

  it('editing the self-switch (A->C) regenerates a valid 123; sibling switch unchanged', () => {
    const flow = commandListToFlow(importEventCommands(switchPageGraph()));
    const selfNode = flow.nodes.find((n) => n.type === RMVA_SELF_SWITCH_NODE_TYPE);
    if (selfNode === undefined) throw new Error('expected the self-switch node');
    const params = paramsOf(selfNode);
    params.ch = 'C';
    params.value = 1;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const selfSwitch = exported.find((c) => c.ivars?.['@code'] === 123);
    expect(paramsItems(selfSwitch as JsonGraph)).toEqual(['C', 1]);

    // The top switch [1,1,0] is untouched.
    const switches = exported.filter((c) => c.ivars?.['@code'] === 121).map(paramsItems);
    expect(switches).toContainEqual([1, 1, 0]);
  });
});
