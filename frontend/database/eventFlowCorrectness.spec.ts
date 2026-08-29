import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_LABEL_NODE_TYPE, RMVA_JUMP_NODE_TYPE, RMVA_SHAKE_NODE_TYPE } from './eventCoalesce';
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

/** A page with a Label, a Shake, and a Jump back to the label. */
function flowPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(118, 0, ['top']), // Label: top
    eventCommand(225, 0, [5, 5, 30]), // Shake Screen
    eventCommand(119, 0, ['top']), // Jump to Label: top
    eventCommand(0, 0, [])
  ];
}

describe('Wave 2 Flow edit-correctness — Label / Jump / Shake rich nodes', () => {
  it('coalesces 118/119/225 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(flowPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_LABEL_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_JUMP_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_SHAKE_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal', () => {
    const source = flowPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([118, 225, 119, 0]);
  });

  it('renaming the label + jump target regenerates valid 118/119; shake identical', () => {
    const flow = commandListToFlow(importEventCommands(flowPageGraph()));
    const labelNode = flow.nodes.find((n) => n.type === RMVA_LABEL_NODE_TYPE);
    const jumpNode = flow.nodes.find((n) => n.type === RMVA_JUMP_NODE_TYPE);
    if (labelNode === undefined || jumpNode === undefined) throw new Error('expected label + jump nodes');
    const labelParams = paramsOf(labelNode);
    labelParams.name = 'restart';
    labelParams.__rmvaDirty = true;
    const jumpParams = paramsOf(jumpNode);
    jumpParams.name = 'restart';
    jumpParams.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 118))).toEqual(['restart']);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 119))).toEqual(['restart']);
    // Shake untouched.
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 225))).toEqual([5, 5, 30]);
  });

  it('editing the shake params regenerates a valid 225; label/jump identical', () => {
    const flow = commandListToFlow(importEventCommands(flowPageGraph()));
    const shakeNode = flow.nodes.find((n) => n.type === RMVA_SHAKE_NODE_TYPE);
    if (shakeNode === undefined) throw new Error('expected a shake node');
    const params = paramsOf(shakeNode);
    params.power = 8;
    params.duration = 90;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 225))).toEqual([8, 5, 90]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 118))).toEqual(['top']);
  });
});
