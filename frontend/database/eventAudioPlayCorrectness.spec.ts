import { describe, expect, it } from 'vitest';
import { commandListToFlow, flowToCommandList } from './eventConvert';
import { importEventCommands, exportEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import {
  RMVA_PLAY_BGM_NODE_TYPE,
  RMVA_PLAY_BGS_NODE_TYPE,
  RMVA_PLAY_ME_NODE_TYPE,
  RMVA_PLAY_SE_NODE_TYPE
} from './eventCoalesce';
import type { FlowNode } from '../../../types/event';

let nextRubyId = 1;
function rubyArray(items: unknown[]): JsonGraph {
  const g = { __class: 'Array', __id: nextRubyId, items };
  nextRubyId += 1;
  return g;
}
function audioFile(name: string, volume: number, pitch: number): JsonGraph {
  const g = { __class: 'RPG::AudioFile', __id: nextRubyId, ivars: { '@name': name, '@volume': volume, '@pitch': pitch } };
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

/** A page playing BGM, BGS, ME, then SE. */
function audioPageGraph(): JsonGraph[] {
  nextRubyId = 1;
  return [
    eventCommand(241, 0, [audioFile('Theme', 90, 100)]), // BGM
    eventCommand(245, 0, [audioFile('Rain', 50, 100)]), // BGS
    eventCommand(249, 0, [audioFile('Victory', 100, 100)]), // ME
    eventCommand(250, 0, [audioFile('Cursor', 80, 100)]), // SE
    eventCommand(0, 0, [])
  ];
}

describe('Wave 3d Audio-play edit-correctness — BGM/BGS/ME/SE (AudioFile preservation)', () => {
  it('coalesces 241/245/249/250 into editable rich nodes', () => {
    const flow = commandListToFlow(importEventCommands(audioPageGraph()));
    expect(flow.nodes.filter((n) => n.type === RMVA_PLAY_BGM_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_PLAY_BGS_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_PLAY_ME_NODE_TYPE)).toHaveLength(1);
    expect(flow.nodes.filter((n) => n.type === RMVA_PLAY_SE_NODE_TYPE)).toHaveLength(1);
  });

  it('unedited page round-trips Marshal-equal (AudioFile objects preserved verbatim)', () => {
    const source = audioPageGraph();
    const exported = exportEventCommands(flowToCommandList(commandListToFlow(importEventCommands(source))));
    expect(marshalEqual(listGraph(exported), listGraph(source))).toBe(true);
    expect(codesOf(exported)).toEqual([241, 245, 249, 250, 0]);
  });

  it('editing BGM name/volume overwrites only those ivars, keeping class/id; BGS stays byte-identical', () => {
    const flow = commandListToFlow(importEventCommands(audioPageGraph()));
    const bgmNode = flow.nodes.find((n) => n.type === RMVA_PLAY_BGM_NODE_TYPE);
    if (bgmNode === undefined) throw new Error('expected a BGM node');
    const params = paramsOf(bgmNode);
    params.name = 'Battle';
    params.volume = 70;
    params.__rmvaDirty = true;

    const exported = exportEventCommands(flowToCommandList(flow));
    const bgmObj = paramsItems(exported.find((c) => c.ivars?.['@code'] === 241))[0] as JsonGraph;
    expect(bgmObj.__class).toBe('RPG::AudioFile');
    expect(bgmObj.ivars).toEqual({ '@name': 'Battle', '@volume': 70, '@pitch': 100 });
    // BGS (245) untouched -> byte-identical AudioFile.
    const bgsObj = paramsItems(exported.find((c) => c.ivars?.['@code'] === 245))[0] as JsonGraph;
    expect(bgsObj.ivars).toEqual({ '@name': 'Rain', '@volume': 50, '@pitch': 100 });
  });
});
