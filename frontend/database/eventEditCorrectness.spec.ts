import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_TEXT_NODE_TYPE, RMVA_COMMENT_NODE_TYPE } from './eventCoalesce';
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

/** A page with a Show Text run, a comment run, and a switch in between. */
function pageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(101, 0, ['', 0, 0, 2]),
    eventCommand(401, 0, ['Line 1']),
    eventCommand(401, 0, ['Line 2']),
    eventCommand(121, 0, [1, 1, 0]), // Control Switch (passthrough)
    eventCommand(108, 0, ['a comment']),
    eventCommand(408, 0, ['comment line 2']),
    eventCommand(0, 0, [])
  ];
}

function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

describe('Wave 1 edit-correctness — Show Text / Comment rich nodes', () => {
  it('coalesces the 101+401 run into one rmva.text node and 108+408 into one rmva.comment', () => {
    const flow = commandListToFlow(importEventCommands(pageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_TEXT_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_COMMENT_NODE_TYPE)).toHaveLength(1);
    // The 121 Control Switch coalesces into rmva.switch; only the terminator 0
    // stays a generic rmva.command passthrough.
    expect(flow.nodes.filter((n) => n.type === 'rmva.switch')).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === 'rmva.command')).toHaveLength(1);
  });

  it('unedited round-trip stays Marshal-equal to the source page', () => {
    const source = pageGraph();
    const flow = commandListToFlow(importEventCommands(source));
    const exported = exportEventCommands(flowToCommandList(flow));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });

  it('editing the text node regenerates a valid 101+401 run; siblings stay identical', () => {
    const source = pageGraph();
    const flow = commandListToFlow(importEventCommands(source));

    // Edit the rmva.text node: change message + mark dirty (as the UI does).
    const textNode = flow.nodes.find((n) => n.type === RMVA_TEXT_NODE_TYPE);
    if (textNode === undefined) throw new Error('expected an rmva.text node');
    const params = paramsOf(textNode);
    params.text = 'NEW A\nNEW B\nNEW C';
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const codes = exported.map((c) => c.ivars?.['@code']);

    // 101 + three 401 lines now, then the untouched 121, 108, 408, 0.
    expect(codes).toEqual([101, 401, 401, 401, 121, 108, 408, 0]);

    // The new text lines are present.
    const lines = exported
      .filter((c) => c.ivars?.['@code'] === 401)
      .map((c) => {
        const params401 = c.ivars?.['@parameters'];
        const items = params401 && typeof params401 === 'object' && 'items' in params401
          ? (params401 as { items: unknown[] }).items
          : [];
        return items[0];
      });
    expect(lines).toEqual(['NEW A', 'NEW B', 'NEW C']);

    // The switch (121) parameters are unchanged.
    const switchCmd = exported.find((c) => c.ivars?.['@code'] === 121);
    const switchParams = switchCmd?.ivars?.['@parameters'];
    const switchItems = switchParams && typeof switchParams === 'object' && 'items' in switchParams
      ? (switchParams as { items: unknown[] }).items
      : [];
    expect(switchItems).toEqual([1, 1, 0]);
  });

  it('editing the comment node regenerates a valid 108+408 run', () => {
    const flow = commandListToFlow(importEventCommands(pageGraph()));
    const commentNode = flow.nodes.find((n) => n.type === RMVA_COMMENT_NODE_TYPE);
    if (commentNode === undefined) throw new Error('expected an rmva.comment node');
    const params = paramsOf(commentNode);
    params.text = 'one\ntwo\nthree';
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const commentCodes = exported
      .map((c) => c.ivars?.['@code'])
      .filter((code) => code === 108 || code === 408);
    expect(commentCodes).toEqual([108, 408, 408]);
  });
});
