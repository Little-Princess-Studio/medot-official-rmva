import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import {
  RMVA_ACTOR_GRAPHIC_NODE_TYPE,
  RMVA_VEHICLE_GRAPHIC_NODE_TYPE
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

/** A page changing an actor's graphic then a vehicle's. */
function graphicPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(322, 0, [1, 'Actor1', 3, 'Face1', 5]), // change actor graphic
    eventCommand(323, 0, [1, 'Ship1', 0]), // change vehicle graphic
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3g Graphic edit-correctness — Change Actor / Vehicle Graphic', () => {
  it('coalesces 322/323 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(graphicPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_ACTOR_GRAPHIC_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_VEHICLE_GRAPHIC_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal', () => {
    const source = graphicPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([322, 323, 0]);
  });

  it('editing the actor sprite regenerates a valid 322; vehicle stays byte-identical', () => {
    const flow = commandListToFlow(importEventCommands(graphicPageGraph()));
    const actorNode = flow.nodes.find((n) => n.type === RMVA_ACTOR_GRAPHIC_NODE_TYPE);
    if (actorNode === undefined) throw new Error('expected an actor-graphic node');
    const params = paramsOf(actorNode);
    params.characterName = 'Hero';
    params.characterIndex = 2;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 322)))
      .toEqual([1, 'Hero', 2, 'Face1', 5]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 323)))
      .toEqual([1, 'Ship1', 0]);
  });

  it('editing the vehicle type regenerates a valid 323', () => {
    const flow = commandListToFlow(importEventCommands(graphicPageGraph()));
    const vehicleNode = flow.nodes.find((n) => n.type === RMVA_VEHICLE_GRAPHIC_NODE_TYPE);
    if (vehicleNode === undefined) throw new Error('expected a vehicle-graphic node');
    const params = paramsOf(vehicleNode);
    params.vehicleType = 2;
    params.characterName = 'Airship1';
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 323)))
      .toEqual([2, 'Airship1', 0]);
  });
});
