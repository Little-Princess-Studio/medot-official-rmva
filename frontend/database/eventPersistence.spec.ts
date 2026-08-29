import { describe, expect, it } from 'vitest';
import {
  buildMapEventDocuments,
  buildAllEventDocuments,
  applyEventDocument,
  writePageList,
  type RmvaEventDocument
} from './eventPersistence';
import { exportEventCommands, importEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';

let nextRubyId = 1;

function rubyArray(items: unknown[]): JsonGraph {
  const graph = { __class: 'Array', __id: nextRubyId, items };
  nextRubyId += 1;
  return graph;
}

function eventCommand(code: number, indent: number, parameters: unknown[]): JsonGraph {
  const graph = {
    __class: 'RPG::EventCommand',
    __id: nextRubyId,
    ivars: { '@code': code, '@indent': indent, '@parameters': rubyArray(parameters) }
  };
  nextRubyId += 1;
  return graph;
}

function page(listItems: JsonGraph[], trigger = 0): JsonGraph {
  const graph = {
    __class: 'RPG::Event::Page',
    __id: nextRubyId,
    ivars: { '@trigger': trigger, '@list': rubyArray(listItems) }
  };
  nextRubyId += 1;
  return graph;
}

function rpgEvent(id: number, name: string, pages: JsonGraph[]): JsonGraph {
  const graph = {
    __class: 'RPG::Event',
    __id: nextRubyId,
    ivars: { '@id': id, '@name': name, '@x': 0, '@y': 0, '@pages': rubyArray(pages) }
  };
  nextRubyId += 1;
  return graph;
}

function ifElsePageList(): JsonGraph[] {
  return [
    eventCommand(101, 0, ['', 0, 0, 2]),
    eventCommand(401, 0, ['Hi']),
    eventCommand(111, 0, [0, 1, 0]),
    eventCommand(121, 1, [1, 1, 0]),
    eventCommand(411, 0, []),
    eventCommand(121, 1, [1, 1, 1]),
    eventCommand(412, 0, []),
    eventCommand(0, 0, [])
  ];
}

function importedMapFixture(): { mapId: string; imported: { events: { eventId: string; _rmvaEvent: JsonGraph }[] } } {
  nextRubyId = 1;
  const ev = rpgEvent(3, 'Door', [page(ifElsePageList(), 0), page([eventCommand(0, 0, [])], 2)]);
  return {
    mapId: '5',
    imported: { events: [{ eventId: '3', _rmvaEvent: ev }] }
  };
}

describe('eventPersistence — import boundary', () => {
  it('builds one document per event page with stable ids', () => {
    const docs = buildMapEventDocuments(importedMapFixture());
    expect(docs).toHaveLength(2);
    expect(docs[0].eventId).toBe('map5-ev3-p0');
    expect(docs[1].eventId).toBe('map5-ev3-p1');
    expect(docs[0].mapId).toBe('5');
    expect(docs[0].rmvaEventId).toBe('3');
    expect(docs[0].pageIndex).toBe(0);
  });

  it('suffixes page number only when the event has multiple pages', () => {
    const docs = buildMapEventDocuments(importedMapFixture());
    expect(docs[0].name).toBe('Door (page 1)');
    expect(docs[1].name).toBe('Door (page 2)');

    nextRubyId = 1;
    const single = {
      mapId: '1',
      imported: { events: [{ eventId: '1', _rmvaEvent: rpgEvent(1, 'Solo', [page([eventCommand(0, 0, [])])]) }] }
    };
    expect(buildMapEventDocuments(single)[0].name).toBe('Solo');
  });

  it('produces a flowchart document (start + command nodes) for each page', () => {
    const docs = buildMapEventDocuments(importedMapFixture());
    const flow = docs[0].definition.logic;
    expect(flow.nodes.some((n) => n.type === 'start')).toBe(true);
    expect(flow.nodes.some((n) => n.type === 'rmva.command')).toBe(true);
  });

  it('buildAllEventDocuments spans multiple maps', () => {
    const a = importedMapFixture();
    nextRubyId = 100;
    const b = {
      mapId: '6',
      imported: { events: [{ eventId: '1', _rmvaEvent: rpgEvent(1, 'NPC', [page([eventCommand(0, 0, [])])]) }] }
    };
    const docs = buildAllEventDocuments([a, b]);
    expect(docs.map((d) => d.mapId).sort()).toEqual(['5', '5', '6']);
  });
});

describe('eventPersistence — export boundary', () => {
  it('writePageList replaces the @list items with the recompiled commands', () => {
    nextRubyId = 1;
    const p = page([eventCommand(0, 0, [])]);
    const list = importEventCommands(ifElsePageList());
    expect(writePageList(p, list)).toBe(true);

    const ivars = (p as { ivars: Record<string, unknown> }).ivars;
    const listNode = ivars['@list'] as { items: unknown[] };
    expect(listNode.items).toHaveLength(ifElsePageList().length);
  });

  it('applyEventDocument writes an unedited page back Marshal-equal to the source', () => {
    const map = importedMapFixture();

    // Snapshot the original page-0 @list graph for comparison.
    const sourceList = ifElsePageList();

    // import → docs, then apply doc back (no edits) → page @list mutated in place.
    const docs = buildMapEventDocuments(map);
    expect(applyEventDocument(map, docs[0])).toBe(true);

    const eventNode = map.imported.events[0]._rmvaEvent as { ivars: Record<string, unknown> };
    const pages = (eventNode.ivars['@pages'] as { items: unknown[] }).items;
    const page0 = pages[0] as { ivars: Record<string, unknown> };
    const writtenList = page0.ivars['@list'] as { items: JsonGraph[] };

    // The written items must Marshal-equal exporting the freshly-imported source.
    const expected = exportEventCommands(importEventCommands(sourceList));
    expect(marshalEqual({ __class: 'Array', items: writtenList.items }, { __class: 'Array', items: expected })).toBe(true);
  });

  it('applyEventDocument returns false for an unknown event or page', () => {
    const map = importedMapFixture();
    const docs = buildMapEventDocuments(map);

    const wrongEvent: RmvaEventDocument = { ...docs[0], rmvaEventId: '999' };
    expect(applyEventDocument(map, wrongEvent)).toBe(false);

    const wrongPage: RmvaEventDocument = { ...docs[0], pageIndex: 7 };
    expect(applyEventDocument(map, wrongPage)).toBe(false);
  });

  it('full per-page round-trip: import→apply yields Marshal-equal pages for every page', () => {
    const map = importedMapFixture();
    const originalPageLists = [ifElsePageList(), [eventCommand(0, 0, [])]];

    const docs = buildMapEventDocuments(map);
    for (const doc of docs) {
      expect(applyEventDocument(map, doc)).toBe(true);
    }

    const eventNode = map.imported.events[0]._rmvaEvent as { ivars: Record<string, unknown> };
    const pages = (eventNode.ivars['@pages'] as { items: unknown[] }).items;

    pages.forEach((pageNode, index) => {
      const written = ((pageNode as { ivars: Record<string, unknown> }).ivars['@list'] as { items: JsonGraph[] }).items;
      const expected = exportEventCommands(importEventCommands(originalPageLists[index]));
      expect(marshalEqual({ __class: 'Array', items: written }, { __class: 'Array', items: expected })).toBe(true);
    });
  });
});
