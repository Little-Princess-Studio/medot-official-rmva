import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_CHOICES_NODE_TYPE, WHEN_HANDLES } from './eventStructural';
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

/** Show Choices (Yes/No) + cancel, each branch with a body, then a trailing
 *  switch. 402/403/404 are SIBLINGS of the 102 (same indent 0); bodies at indent 1. */
function choicesPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(102, 0, [['Yes', 'No'], 2]), // Show Choices, cancel->branch
    eventCommand(402, 0, [0, 'Yes']), // When [Yes]
    eventCommand(101, 1, ['', 0, 0, 2]), // yes: Show Text header
    eventCommand(401, 1, ['you said yes']), // yes: text line
    eventCommand(402, 0, [1, 'No']), // When [No]
    eventCommand(121, 1, [5, 5, 0]), // no: Control Switch
    eventCommand(403, 0, []), // When Cancel
    eventCommand(108, 1, ['cancelled']), // cancel: comment
    eventCommand(404, 0, []), // Branch End
    eventCommand(121, 0, [9, 9, 0]), // trailing switch after choices
    eventCommand(0, 0, [])
  ];
}

function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

describe('Wave 1b Choices edit-correctness — Show Choices rich node', () => {
  it('coalesces 102/402/403/404 into one rmva.choices node with when/cancel branches', () => {
    const flow = commandListToFlow(importEventCommands(choicesPageGraph()));
    const choiceNodes = flow.nodes.filter((n) => n.type === RMVA_CHOICES_NODE_TYPE);
    expect(choiceNodes).toHaveLength(1);
    expect(paramsOf(choiceNodes[0]).choices).toEqual(['Yes', 'No']);
    expect(paramsOf(choiceNodes[0]).hasCancel).toBe(true);

    const id = choiceNodes[0].id;
    expect(flow.edges.find((e) => e.source === id && e.sourceHandle === WHEN_HANDLES[0])).toBeDefined();
    expect(flow.edges.find((e) => e.source === id && e.sourceHandle === 'cancel')).toBeDefined();
  });

  it('unedited choices (multi-when + cancel) round-trips Marshal-equal', () => {
    const source = choicesPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([102, 402, 101, 401, 402, 121, 403, 108, 404, 121, 0]);
    expect(exported.map((c) => c.ivars?.['@indent'])).toEqual([0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 0]);
  });

  it('editing a Show Text inside a when-branch propagates; other branches + sibling identical', () => {
    const flow = commandListToFlow(importEventCommands(choicesPageGraph()));
    const textNode = flow.nodes.find((n) => n.type === 'rmva.text');
    if (textNode === undefined) throw new Error('expected an rmva.text node in a when-branch');
    const params = paramsOf(textNode);
    params.text = 'EDITED YES';
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(codesOf(exported)).toEqual([102, 402, 101, 401, 402, 121, 403, 108, 404, 121, 0]);

    const line = exported
      .filter((c) => c.ivars?.['@code'] === 401)
      .map((c) => {
        const p = c.ivars?.['@parameters'];
        return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items[0] : undefined;
      });
    expect(line).toEqual(['EDITED YES']);

    // The "No" branch switch (121 [5,5,0]) and trailing switch (121 [9,9,0]) intact.
    const switches = exported
      .filter((c) => c.ivars?.['@code'] === 121)
      .map((c) => {
        const p = c.ivars?.['@parameters'];
        return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items : [];
      });
    expect(switches).toContainEqual([5, 5, 0]);
    expect(switches).toContainEqual([9, 9, 0]);

    // The cancel comment (108) is byte-identical.
    const comment = exported.find((c) => c.ivars?.['@code'] === 108);
    const cp = comment?.ivars?.['@parameters'];
    const commentItems = cp && typeof cp === 'object' && 'items' in cp ? (cp as { items: unknown[] }).items : [];
    expect(commentItems).toEqual(['cancelled']);
  });

  it('a choices without cancel round-trips byte-identical', () => {
    nextRubyId = 1;
    const source = [
      eventCommand(102, 0, [['Solo'], 0]),
      eventCommand(402, 0, [0, 'Solo']),
      eventCommand(121, 1, [1, 1, 0]),
      eventCommand(404, 0, []),
      eventCommand(0, 0, [])
    ];
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });
});
