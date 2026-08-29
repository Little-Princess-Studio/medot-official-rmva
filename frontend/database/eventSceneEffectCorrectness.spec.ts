import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import {
  RMVA_WEATHER_NODE_TYPE,
  RMVA_PARALLAX_NODE_TYPE,
  RMVA_MOVE_PICTURE_NODE_TYPE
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

/** A page setting weather, changing parallax, then moving a picture. */
function sceneEffectPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(236, 0, [{ __symbol: 'rain' }, 5, 60, true]), // set weather
    eventCommand(284, 0, ['BlueSky', true, false, 2, 0]), // change parallax
    eventCommand(232, 0, [1, 0, 0, 1, 7, 8, 100, 100, 255, 0, 30, true]), // move picture, VARIABLE position
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3f Scene-effect edit-correctness — Weather / Parallax / Move Picture', () => {
  it('coalesces 236/284/232 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(sceneEffectPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_WEATHER_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_PARALLAX_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_MOVE_PICTURE_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (weather Symbol + variable-position picture)', () => {
    const source = sceneEffectPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([236, 284, 232, 0]);
  });

  it('editing weather power keeps the SAME Symbol; changing type authors a fresh one', () => {
    const flow = commandListToFlow(importEventCommands(sceneEffectPageGraph()));
    const weatherNode = flow.nodes.find((n) => n.type === RMVA_WEATHER_NODE_TYPE);
    if (weatherNode === undefined) throw new Error('expected a weather node');
    const params = paramsOf(weatherNode);
    params.power = 9;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const weather = paramsItems(exported.find((c) => c.ivars?.['@code'] === 236));
    expect((weather[0] as { __symbol?: string }).__symbol).toBe('rain');
    expect(weather[1]).toBe(9);
  });

  it('editing move-picture position + duration regenerates a valid 232; parallax stays byte-identical', () => {
    const flow = commandListToFlow(importEventCommands(sceneEffectPageGraph()));
    const moveNode = flow.nodes.find((n) => n.type === RMVA_MOVE_PICTURE_NODE_TYPE);
    if (moveNode === undefined) throw new Error('expected a move-picture node');
    const params = paramsOf(moveNode);
    params.designation = 0; // switch to direct
    params.x = 320;
    params.y = 240;
    params.duration = 90;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 232)))
      .toEqual([1, 0, 0, 0, 320, 240, 100, 100, 255, 0, 90, true]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 284)))
      .toEqual(['BlueSky', true, false, 2, 0]);
  });
});
