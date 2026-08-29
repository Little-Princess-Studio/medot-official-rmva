import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import {
  RMVA_TINT_SCREEN_NODE_TYPE,
  RMVA_FLASH_SCREEN_NODE_TYPE,
  RMVA_TINT_PICTURE_NODE_TYPE
} from './eventCoalesce';
import type { FlowNode } from '../../../types/event';

let nextRubyId = 1;
function rubyArray(items: unknown[]): JsonGraph {
  const g = { __class: 'Array', __id: nextRubyId, items };
  nextRubyId += 1;
  return g;
}
function toneObject(red: number, green: number, blue: number, gray: number): JsonGraph {
  const g = { __class: 'Tone', __id: nextRubyId, ivars: { '@red': red, '@green': green, '@blue': blue, '@gray': gray } };
  nextRubyId += 1;
  return g;
}
function colorObject(red: number, green: number, blue: number, alpha: number): JsonGraph {
  const g = { __class: 'Color', __id: nextRubyId, ivars: { '@red': red, '@green': green, '@blue': blue, '@alpha': alpha } };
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

/** A page tinting the screen, flashing, then tinting a picture. */
function colorPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(223, 0, [toneObject(-68, -68, 0, 68), 60, true]), // tint screen
    eventCommand(224, 0, [colorObject(255, 255, 255, 255), 30, false]), // flash
    eventCommand(234, 0, [1, toneObject(0, -128, -128, 0), 45, true]), // tint picture 1
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3c Color edit-correctness — Tint / Flash / Picture Tint (object preservation)', () => {
  it('coalesces 223/224/234 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(colorPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_TINT_SCREEN_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_FLASH_SCREEN_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_TINT_PICTURE_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (Tone/Color objects preserved verbatim)', () => {
    const source = colorPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([223, 224, 234, 0]);
  });

  it('editing tint duration/wait replays the SAME Tone object; flash stays byte-identical', () => {
    const flow = commandListToFlow(importEventCommands(colorPageGraph()));
    const tintNode = flow.nodes.find((n) => n.type === RMVA_TINT_SCREEN_NODE_TYPE);
    if (tintNode === undefined) throw new Error('expected a tint node');
    const params = paramsOf(tintNode);
    params.duration = 120;
    params.wait = false;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const tint = exported.find((c) => c.ivars?.['@code'] === 223);
    const tintParams = paramsItems(tint);
    expect(tintParams[1]).toBe(120);
    expect(tintParams[2]).toBe(false);
    // The Tone object survived verbatim.
    const toneGraph = tintParams[0] as JsonGraph;
    expect(toneGraph.__class).toBe('Tone');
    expect(toneGraph.ivars).toEqual({ '@red': -68, '@green': -68, '@blue': 0, '@gray': 68 });
    // Flash (224) was untouched -> its Color object is byte-identical.
    const flash = exported.find((c) => c.ivars?.['@code'] === 224);
    expect((paramsItems(flash)[0] as JsonGraph).__class).toBe('Color');
  });

  it('editing picture-tint pictureId regenerates a valid 234 preserving the Tone object', () => {
    const flow = commandListToFlow(importEventCommands(colorPageGraph()));
    const picTintNode = flow.nodes.find((n) => n.type === RMVA_TINT_PICTURE_NODE_TYPE);
    if (picTintNode === undefined) throw new Error('expected a picture-tint node');
    const params = paramsOf(picTintNode);
    params.pictureId = 5;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const picTint = paramsItems(exported.find((c) => c.ivars?.['@code'] === 234));
    expect(picTint[0]).toBe(5);
    expect((picTint[1] as JsonGraph).__class).toBe('Tone');
    expect((picTint[1] as JsonGraph).ivars).toEqual({ '@red': 0, '@green': -128, '@blue': -128, '@gray': 0 });
  });
});
