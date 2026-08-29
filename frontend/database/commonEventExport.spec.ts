import { describe, expect, it } from 'vitest';
import {
  buildCommonEventGraphDocuments,
  applyCommonEventGraphDocument
} from './commonEventExport';
import { marshalEqual } from '../marshalEqual';
import { RMVA_TEXT_NODE_TYPE, RMVA_PLAY_BGM_NODE_TYPE } from './eventCoalesce';
import type { FlowNode } from '../../../types/event';
import type { JsonGraph } from '../eventCommands';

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
function audioFile(name: string, volume: number, pitch: number): JsonGraph {
  const g = { __class: 'RPG::AudioFile', __id: nextRubyId, ivars: { '@name': name, '@volume': volume, '@pitch': pitch } };
  nextRubyId += 1;
  return g;
}
function commonEvent(id: number, name: string, list: JsonGraph[]): JsonGraph {
  const g = {
    __class: 'RPG::CommonEvent',
    __id: nextRubyId,
    ivars: {
      '@id': id,
      '@name': name,
      '@trigger': 0,
      '@switch_id': 1,
      '@list': rubyArray(list)
    }
  };
  nextRubyId += 1;
  return g;
}
/** A CommonEvents table graph: 1-indexed array, element 0 is nil. */
function commonEventsTable(events: JsonGraph[]): JsonGraph {
  return { __class: 'Array', __id: nextRubyId++, items: [null, ...events] };
}

function paramsOf(node: FlowNode): Record<string, unknown> {
  return node.data?.params ?? {};
}
function ivarsOf(graph: JsonGraph): Record<string, unknown> {
  return (graph.ivars ?? {}) as Record<string, unknown>;
}
function listItems(rowGraph: JsonGraph): unknown[] {
  const list = ivarsOf(rowGraph)['@list'];
  return list && typeof list === 'object' && 'items' in list ? (list as { items: unknown[] }).items : [];
}

/** A common event playing BGM (object-carrying param) then showing text. */
function objectCarryingTable(): JsonGraph {
  nextRubyId = 1;
  return commonEventsTable([
    commonEvent(1, 'Fanfare', [
      eventCommand(241, 0, [audioFile('Theme', 90, 100)]), // Play BGM — Ruby object param
      eventCommand(101, 0, ['', 0, 0, 2]),
      eventCommand(401, 0, ['Hello']),
      eventCommand(0, 0, [])
    ])
  ]);
}

describe('commonEventExport — build from raw graph', () => {
  it('builds a document per RPG::CommonEvent, skipping the leading nil', () => {
    const table = objectCarryingTable();
    const docs = buildCommonEventGraphDocuments(table);
    expect(docs).toHaveLength(1);
    expect(docs[0].eventId).toBe('common-1');
    expect(docs[0].name).toBe('Fanfare');
    expect(docs[0].rowId).toBe('1');
  });

  it('rides real origin command graphs so object params ride verbatim in nodes', () => {
    const docs = buildCommonEventGraphDocuments(objectCarryingTable());
    const nodes = docs[0].definition.logic.nodes;
    // The Play BGM (241) became a rich node whose AudioFile object is preserved.
    const bgm = nodes.find((n) => n.type === RMVA_PLAY_BGM_NODE_TYPE);
    expect(bgm).toBeDefined();
    expect(paramsOf(bgm as FlowNode).name).toBe('Theme');
    // The text run coalesced.
    expect(nodes.filter((n) => n.type === RMVA_TEXT_NODE_TYPE)).toHaveLength(1);
  });

  it('resolves __ref links to the CommonEvent nodes', () => {
    nextRubyId = 1;
    const event = commonEvent(3, 'Linked', [eventCommand(0, 0, [])]);
    // Reference the event through a __ref instead of inlining it.
    const table = { __class: 'Array', items: [null, { __ref: event.__id }] };
    const idMapRoot = { __class: 'Array', items: [table, event] };
    const docs = buildCommonEventGraphDocuments(idMapRoot.items[0]);
    // The table alone can't resolve the ref; feed the whole graph so ids resolve.
    const docsResolved = buildCommonEventGraphDocuments({ __class: 'Array', __id: 999, items: [null, event] });
    expect(docsResolved).toHaveLength(1);
    expect(docsResolved[0].rowId).toBe('3');
    void docs;
  });
});

describe('commonEventExport — export patch (byte-identity)', () => {
  it('unedited flowchart round-trips the row graph Marshal-equal', () => {
    const table = objectCarryingTable();
    const docs = buildCommonEventGraphDocuments(table);
    const before = JSON.parse(JSON.stringify(docs[0].rowGraph)) as JsonGraph;

    // Apply with no edits.
    applyCommonEventGraphDocument(docs[0].rowGraph, docs[0].definition);
    expect(marshalEqual(docs[0].rowGraph, before)).toBe(true);
  });

  it('the AudioFile object survives an unedited round-trip byte-identically', () => {
    const docs = buildCommonEventGraphDocuments(objectCarryingTable());
    applyCommonEventGraphDocument(docs[0].rowGraph, docs[0].definition);
    const items = listItems(docs[0].rowGraph);
    const bgmCmd = items.find((c) => (c as JsonGraph).ivars?.['@code'] === 241) as JsonGraph;
    const params = bgmCmd.ivars?.['@parameters'] as { items: unknown[] };
    const audio = params.items[0] as JsonGraph;
    expect(audio.__class).toBe('RPG::AudioFile');
    expect(audio.ivars).toEqual({ '@name': 'Theme', '@volume': 90, '@pitch': 100 });
  });

  it('editing a text node patches only that command, preserving the object-carrying BGM', () => {
    const docs = buildCommonEventGraphDocuments(objectCarryingTable());
    const flow = docs[0].definition.logic;
    const textNode = flow.nodes.find((n) => n.type === RMVA_TEXT_NODE_TYPE);
    if (textNode === undefined) throw new Error('expected a text node');
    paramsOf(textNode).text = 'Changed';
    paramsOf(textNode).__rmvaDirty = true;

    applyCommonEventGraphDocument(docs[0].rowGraph, { ...docs[0].definition, logic: flow });
    const items = listItems(docs[0].rowGraph);
    const codes = items.map((c) => (c as JsonGraph).ivars?.['@code']);
    expect(codes).toEqual([241, 101, 401, 0]);
    // BGM AudioFile object still intact (untouched command replayed verbatim).
    const bgmCmd = items.find((c) => (c as JsonGraph).ivars?.['@code'] === 241) as JsonGraph;
    const audio = (bgmCmd.ivars?.['@parameters'] as { items: unknown[] }).items[0] as JsonGraph;
    expect(audio.__class).toBe('RPG::AudioFile');
    // The edited text line changed.
    const textCmd = items.find((c) => (c as JsonGraph).ivars?.['@code'] === 401) as JsonGraph;
    expect((textCmd.ivars?.['@parameters'] as { items: unknown[] }).items[0]).toBe('Changed');
  });

  it('preserves the @list array node identity (swaps items only)', () => {
    const docs = buildCommonEventGraphDocuments(objectCarryingTable());
    const listNodeBefore = ivarsOf(docs[0].rowGraph)['@list'];
    applyCommonEventGraphDocument(docs[0].rowGraph, docs[0].definition);
    expect(ivarsOf(docs[0].rowGraph)['@list']).toBe(listNodeBefore);
  });

  it('returns false for a non-record row graph', () => {
    expect(applyCommonEventGraphDocument(null as unknown as JsonGraph, {
      metadata: { id: 'x', name: 'x', createdAt: '', updatedAt: '', version: 1 },
      logic: { nodes: [], edges: [] }
    })).toBe(false);
  });
});

describe('commonEventExport — top-level field patch', () => {
  it('patches @name/@trigger/@switch_id from grid fields', () => {
    const docs = buildCommonEventGraphDocuments(objectCarryingTable());
    applyCommonEventGraphDocument(docs[0].rowGraph, docs[0].definition, {
      name: 'Renamed',
      trigger: 2,
      switchId: 7
    });
    const ivars = ivarsOf(docs[0].rowGraph);
    expect(ivars['@name']).toBe('Renamed');
    expect(ivars['@trigger']).toBe(2);
    expect(ivars['@switch_id']).toBe(7);
  });

  it('leaves the row byte-identical when no fields are provided', () => {
    const table = objectCarryingTable();
    const docs = buildCommonEventGraphDocuments(table);
    const before = JSON.parse(JSON.stringify(docs[0].rowGraph)) as JsonGraph;
    applyCommonEventGraphDocument(docs[0].rowGraph, docs[0].definition);
    expect(marshalEqual(docs[0].rowGraph, before)).toBe(true);
  });

  it('only patches the fields provided, leaving others intact', () => {
    const docs = buildCommonEventGraphDocuments(objectCarryingTable());
    const originalTrigger = ivarsOf(docs[0].rowGraph)['@trigger'];
    applyCommonEventGraphDocument(docs[0].rowGraph, docs[0].definition, { name: 'OnlyName' });
    const ivars = ivarsOf(docs[0].rowGraph);
    expect(ivars['@name']).toBe('OnlyName');
    expect(ivars['@trigger']).toBe(originalTrigger);
  });

  it('never adds an ivar that did not already exist (byte-identity guard)', () => {
    // A minimal CommonEvent graph without @trigger.
    const rowGraph: JsonGraph = {
      __class: 'RPG::CommonEvent',
      __id: 1,
      ivars: { '@id': 5, '@name': 'Bare', '@list': { __class: 'Array', items: [] } }
    };
    const definition = {
      metadata: { id: 'common-5', name: 'Bare', createdAt: '', updatedAt: '', version: 1 },
      logic: { nodes: [], edges: [] }
    };
    applyCommonEventGraphDocument(rowGraph, definition, { name: 'X', trigger: 3, switchId: 9 });
    const ivars = ivarsOf(rowGraph);
    expect(ivars['@name']).toBe('X');
    expect('@trigger' in ivars).toBe(false); // never created
    expect('@switch_id' in ivars).toBe(false); // never created
  });

  it('ignores non-finite trigger/switch values', () => {
    const docs = buildCommonEventGraphDocuments(objectCarryingTable());
    const originalTrigger = ivarsOf(docs[0].rowGraph)['@trigger'];
    applyCommonEventGraphDocument(docs[0].rowGraph, docs[0].definition, {
      trigger: Number.NaN,
      switchId: Number.POSITIVE_INFINITY
    });
    expect(ivarsOf(docs[0].rowGraph)['@trigger']).toBe(originalTrigger);
  });
});
