import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import {
  RMVA_SHOW_PICTURE_NODE_TYPE,
  RMVA_ROTATE_PICTURE_NODE_TYPE,
  RMVA_ERASE_PICTURE_NODE_TYPE,
  RMVA_FADEOUT_BGM_NODE_TYPE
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

/** A page showing a picture (variable position), rotating it, fading BGM, erasing. */
function mediaPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(231, 0, [1, 'Title', 0, 1, 7, 8, 100, 100, 255, 0]), // VARIABLE position (x/y = var ids)
    eventCommand(233, 0, [1, 5]), // rotate
    eventCommand(242, 0, [10]), // fadeout BGM
    eventCommand(235, 0, [1]), // erase
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3b Media edit-correctness — Picture + audio fade', () => {
  it('coalesces 231/233/242/235 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(mediaPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_SHOW_PICTURE_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_ROTATE_PICTURE_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_ERASE_PICTURE_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_FADEOUT_BGM_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (incl variable-position picture)', () => {
    const source = mediaPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([231, 233, 242, 235, 0]);
  });

  it('editing the picture position + opacity regenerates a valid 231; rotate stays byte-identical', () => {
    const flow = commandListToFlow(importEventCommands(mediaPageGraph()));
    const picNode = flow.nodes.find((n) => n.type === RMVA_SHOW_PICTURE_NODE_TYPE);
    if (picNode === undefined) throw new Error('expected a picture node');
    const params = paramsOf(picNode);
    params.designation = 0; // switch to direct
    params.x = 320;
    params.y = 240;
    params.opacity = 200;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 231))).toEqual([1, 'Title', 0, 0, 320, 240, 100, 100, 200, 0]);
    expect(paramsItems(exported.find((c) => c.ivars?.['@code'] === 233))).toEqual([1, 5]);
  });
});
