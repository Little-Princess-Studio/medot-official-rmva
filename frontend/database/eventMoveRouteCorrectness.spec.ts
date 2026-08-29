import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { RMVA_MOVE_ROUTE_NODE_TYPE } from './eventCoalesce';
import type { FlowNode } from '../../../types/event';

let nextRubyId = 1;
function rubyArray(items: unknown[]): JsonGraph {
  const g = { __class: 'Array', __id: nextRubyId, items };
  nextRubyId += 1;
  return g;
}
function moveCommand(code: number, parameters: unknown[]): JsonGraph {
  const g = {
    __class: 'RPG::MoveCommand',
    __id: nextRubyId,
    ivars: { '@code': code, '@parameters': rubyArray(parameters) }
  };
  nextRubyId += 1;
  return g;
}
function moveRoute(repeat: boolean, skippable: boolean, wait: boolean, list: JsonGraph[]): JsonGraph {
  const g = {
    __class: 'RPG::MoveRoute',
    __id: nextRubyId,
    ivars: {
      '@repeat': repeat,
      '@skippable': skippable,
      '@wait': wait,
      '@list': rubyArray(list)
    }
  };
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

/** A page setting a move route on event 3: move-down (code 1) then end (code 0). */
function moveRoutePageGraph(): JsonGraph[] {
  nextRubyId = 1;
  const down = moveCommand(1, []); // move down
  const end = moveCommand(0, []); // list terminator
  const route = moveRoute(false, true, true, [down, end]);
  return [
    eventCommand(205, 0, [3, route]), // head
    eventCommand(505, 0, [down]), // display row 1 (mirrors @list[0])
    eventCommand(505, 0, [end]), // display row 2 (mirrors @list[1])
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3e Move-route edit-correctness — 205 + 505 (nested sub-language preservation)', () => {
  it('coalesces 205 + trailing 505 rows into a single editable node', () => {
    const flow = commandListToFlow(importEventCommands(moveRoutePageGraph()));
    const routeNodes = flow.nodes.filter((n) => n.type === RMVA_MOVE_ROUTE_NODE_TYPE);
    expect(routeNodes).toHaveLength(1);
    // The two 505 rows are absorbed into the move-route node, not surfaced as
    // their own command nodes; only the trailing 0 (list end) remains a passthrough.
    const commandNodes = flow.nodes.filter((n) => n.type === 'rmva.command');
    expect(commandNodes).toHaveLength(1);
    const codes = commandNodes.map((n) => (n.data?.params as { code?: number } | undefined)?.code);
    expect(codes).toEqual([0]);
  });

  it('unedited page round-trips Marshal-equal (MoveRoute object + 505 rows verbatim)', () => {
    const source = moveRoutePageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([205, 505, 505, 0]);
  });

  it('editing charId + flags regenerates a valid 205 keeping @list + 505 rows intact', () => {
    const flow = commandListToFlow(importEventCommands(moveRoutePageGraph()));
    const routeNode = flow.nodes.find((n) => n.type === RMVA_MOVE_ROUTE_NODE_TYPE);
    if (routeNode === undefined) throw new Error('expected a move-route node');
    const params = paramsOf(routeNode);
    params.charId = -1; // player
    params.repeat = true;
    params.wait = false;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(codesOf(exported)).toEqual([205, 505, 505, 0]);

    const head = exported.find((c) => c.ivars?.['@code'] === 205);
    const headParams = paramsItems(head);
    expect(headParams[0]).toBe(-1);
    const route = headParams[1] as JsonGraph;
    expect(route.__class).toBe('RPG::MoveRoute');
    const ivars = route.ivars as Record<string, unknown>;
    expect(ivars['@repeat']).toBe(true);
    expect(ivars['@skippable']).toBe(true); // untouched flag preserved
    expect(ivars['@wait']).toBe(false);
    // The move-command sub-language (@list) is preserved: two commands.
    const list = ivars['@list'] as { items?: unknown[] };
    expect(list.items).toHaveLength(2);

    // The 505 display rows are unchanged.
    const rows = exported.filter((c) => c.ivars?.['@code'] === 505);
    expect(rows).toHaveLength(2);
  });
});
