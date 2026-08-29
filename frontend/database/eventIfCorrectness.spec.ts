import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_IF_NODE_TYPE } from './eventStructural';
import { RMVA_TEXT_NODE_TYPE } from './eventCoalesce';
import type { FlowNode, FlowEdge } from '../../../types/event';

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

/**
 * A page with a conditional branch wrapping a switch, an else with a comment,
 * a Show Text inside the then-branch, plus a trailing switch after the branch.
 */
function ifPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(111, 0, [0, 1, 0]), // If Switch [1] ON
    eventCommand(101, 1, ['', 0, 0, 2]), // then: Show Text header
    eventCommand(401, 1, ['inside then']), // then: text line
    eventCommand(121, 1, [2, 2, 0]), // then: Control Switch
    eventCommand(411, 0, []), // Else
    eventCommand(108, 1, ['else comment']), // else: comment
    eventCommand(412, 0, []), // Branch End
    eventCommand(121, 0, [3, 3, 0]), // trailing switch after branch
    eventCommand(0, 0, [])
  ];
}

function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

function codesOf(exported: JsonGraph[]): unknown[] {
  return exported.map((c) => c.ivars?.['@code']);
}

describe('Wave 1b If edit-correctness — Conditional Branch rich node', () => {
  it('coalesces 111/411/412 into one rmva.if node with then/else branches', () => {
    const flow = commandListToFlow(importEventCommands(ifPageGraph()));
    const ifNodes = flow.nodes.filter((n) => n.type === RMVA_IF_NODE_TYPE);
    expect(ifNodes).toHaveLength(1);
    expect(paramsOf(ifNodes[0]).hasElse).toBe(true);
    expect(paramsOf(ifNodes[0]).conditionSummary).toBe('Switch [1] is ON');

    // then-branch should contain a coalesced Show Text node + a switch passthrough.
    const ifId = ifNodes[0].id;
    const thenEdge = flow.edges.find((e: FlowEdge) => e.source === ifId && e.sourceHandle === 'then');
    expect(thenEdge).toBeDefined();
  });

  it('unedited nested if/else round-trips Marshal-equal to the source', () => {
    const source = ifPageGraph();
    const flow = commandListToFlow(importEventCommands(source));
    const exported = exportEventCommands(flowToCommandList(flow));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });

  it('preserves exact code/indent sequence on unedited round-trip', () => {
    const source = ifPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(codesOf(exported)).toEqual([111, 101, 401, 121, 411, 108, 412, 121, 0]);
    expect(exported.map((c) => c.ivars?.['@indent'])).toEqual([0, 1, 1, 1, 0, 1, 0, 0, 0]);
  });

  it('editing the Show Text INSIDE the then-branch propagates; else + siblings stay identical', () => {
    const flow = commandListToFlow(importEventCommands(ifPageGraph()));

    // Find the rmva.text node that lives in the then-branch and edit it.
    const textNode = flow.nodes.find((n) => n.type === RMVA_TEXT_NODE_TYPE);
    if (textNode === undefined) throw new Error('expected an rmva.text node in the then-branch');
    const params = paramsOf(textNode);
    params.text = 'EDITED LINE';
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));

    // The branch structure is intact; the then Show Text now has one edited line.
    expect(codesOf(exported)).toEqual([111, 101, 401, 121, 411, 108, 412, 121, 0]);

    const textLine = exported
      .filter((c) => c.ivars?.['@code'] === 401)
      .map((c) => {
        const p = c.ivars?.['@parameters'];
        return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items[0] : undefined;
      });
    expect(textLine).toEqual(['EDITED LINE']);

    // The else comment (108) is byte-identical.
    const comment = exported.find((c) => c.ivars?.['@code'] === 108);
    const cp = comment?.ivars?.['@parameters'];
    const commentItems = cp && typeof cp === 'object' && 'items' in cp ? (cp as { items: unknown[] }).items : [];
    expect(commentItems).toEqual(['else comment']);

    // The trailing switch after the branch keeps params [3,3,0].
    const trailing = exported.filter((c) => c.ivars?.['@code'] === 121);
    const trailingParams = trailing.map((c) => {
      const p = c.ivars?.['@parameters'];
      return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items : [];
    });
    expect(trailingParams).toContainEqual([3, 3, 0]);
  });

  it('handles an if WITHOUT else round-tripping byte-identical', () => {
    nextRubyId = 1;
    const source = [
      eventCommand(111, 0, [0, 4, 0]),
      eventCommand(121, 1, [1, 1, 0]),
      eventCommand(412, 0, []),
      eventCommand(0, 0, [])
    ];
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });
});
