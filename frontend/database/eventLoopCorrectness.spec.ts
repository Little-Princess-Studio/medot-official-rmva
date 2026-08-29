import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_LOOP_NODE_TYPE } from './eventStructural';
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

/** A loop containing a Show Text, a conditional Break Loop, then a trailing switch. */
function loopPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(112, 0, []), // Loop
    eventCommand(101, 1, ['', 0, 0, 2]), // body: Show Text header
    eventCommand(401, 1, ['looping...']), // body: text line
    eventCommand(111, 1, [0, 1, 0]), // body: If Switch [1] ON
    eventCommand(113, 2, []), // body: Break Loop (inside the if)
    eventCommand(412, 1, []), // body: Branch End
    eventCommand(413, 0, []), // Repeat Above
    eventCommand(121, 0, [2, 2, 0]), // trailing switch after the loop
    eventCommand(0, 0, [])
  ];
}

function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}

describe('Wave 1b Loop edit-correctness — Loop rich node', () => {
  it('coalesces 112/413 into one rmva.loop node with a body branch', () => {
    const flow = commandListToFlow(importEventCommands(loopPageGraph()));
    const loops = flow.nodes.filter((n) => n.type === RMVA_LOOP_NODE_TYPE);
    expect(loops).toHaveLength(1);
    const bodyEdge = flow.edges.find((e) => e.source === loops[0].id && e.sourceHandle === 'loopBody');
    expect(bodyEdge).toBeDefined();
  });

  it('unedited nested loop (with if + break inside) round-trips Marshal-equal', () => {
    const source = loopPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([112, 101, 401, 111, 113, 412, 413, 121, 0]);
    expect(exported.map((c) => c.ivars?.['@indent'])).toEqual([0, 1, 1, 1, 2, 1, 0, 0, 0]);
  });

  it('editing a Show Text inside the loop body propagates; trailing switch stays identical', () => {
    const flow = commandListToFlow(importEventCommands(loopPageGraph()));
    const textNode = flow.nodes.find((n) => n.type === 'rmva.text');
    if (textNode === undefined) throw new Error('expected an rmva.text node in the loop body');
    const params = paramsOf(textNode);
    params.text = 'CHANGED';
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(codesOf(exported)).toEqual([112, 101, 401, 111, 113, 412, 413, 121, 0]);

    const line = exported
      .filter((c) => c.ivars?.['@code'] === 401)
      .map((c) => {
        const p = c.ivars?.['@parameters'];
        return p && typeof p === 'object' && 'items' in p ? (p as { items: unknown[] }).items[0] : undefined;
      });
    expect(line).toEqual(['CHANGED']);

    const sw = exported.find((c) => c.ivars?.['@code'] === 121);
    const sp = sw?.ivars?.['@parameters'];
    const swItems = sp && typeof sp === 'object' && 'items' in sp ? (sp as { items: unknown[] }).items : [];
    expect(swItems).toEqual([2, 2, 0]);
  });

  it('an empty loop (112 directly followed by 413) round-trips byte-identical', () => {
    nextRubyId = 1;
    const source = [eventCommand(112, 0, []), eventCommand(413, 0, []), eventCommand(0, 0, [])];
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
  });
});
