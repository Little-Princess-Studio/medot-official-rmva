import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import {
  RMVA_CHANGE_STATE_NODE_TYPE,
  RMVA_CHANGE_SKILLS_NODE_TYPE,
  RMVA_NAME_INPUT_NODE_TYPE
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

/** A page administering an actor: add state, learn skill, then rename. */
function actorAdminPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(313, 0, [0, 1, 0, 5]), // add state 5 to actor 1
    eventCommand(318, 0, [1, 3, 0, 8]), // learn skill 8, VARIABLE actor designation
    eventCommand(303, 0, [1, 8]), // name input actor 1, 8 chars
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3a Actor-admin edit-correctness — Change State / Skills / Name Input', () => {
  it('coalesces 313/318/303 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(actorAdminPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_CHANGE_STATE_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_CHANGE_SKILLS_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_NAME_INPUT_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (incl variable actor designation)', () => {
    const source = actorAdminPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([313, 318, 303, 0]);
  });

  it('editing state operation + id regenerates a valid 313; skill (var actor) stays byte-identical', () => {
    const flow = commandListToFlow(importEventCommands(actorAdminPageGraph()));
    const stateNode = flow.nodes.find((n) => n.type === RMVA_CHANGE_STATE_NODE_TYPE);
    if (stateNode === undefined) throw new Error('expected a state node');
    const params = paramsOf(stateNode);
    params.operation = 1; // remove
    params.dataId = 9;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 313))).toEqual([0, 1, 1, 9]);
    // The variable-actor skill (318) is untouched -> byte-identical.
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 318))).toEqual([1, 3, 0, 8]);
  });

  it('editing name-input max chars clamps and regenerates a valid 303', () => {
    const flow = commandListToFlow(importEventCommands(actorAdminPageGraph()));
    const nameNode = flow.nodes.find((n) => n.type === RMVA_NAME_INPUT_NODE_TYPE);
    if (nameNode === undefined) throw new Error('expected a name-input node');
    const params = paramsOf(nameNode);
    params.actorId = 2;
    params.maxChars = 99;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 303))).toEqual([2, 16]);
  });
});
