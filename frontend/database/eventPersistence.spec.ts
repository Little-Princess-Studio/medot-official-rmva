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

function richPage(options: {
  trigger?: number;
  moveSpeed?: number;
  character?: string;
  unknown?: string;
  listItems: JsonGraph[];
}): JsonGraph {
  return {
    __class: 'RPG::Event::Page',
    __id: nextRubyId++,
    ivars: {
      '@condition': { __class: 'RPG::Event::Page::Condition', __id: nextRubyId++, ivars: { '@switch1_valid': false, '@switch2_valid': false, '@variable_valid': false, '@self_switch_valid': false, '@item_valid': false, '@actor_valid': false, '@switch1_id': 1, '@switch2_id': 1, '@variable_id': 1, '@variable_value': 0, '@self_switch_ch': 'A', '@item_id': 1, '@actor_id': 1 } },
      '@graphic': { __class: 'RPG::Event::Page::Graphic', __id: nextRubyId++, ivars: { '@tile_id': 0, '@character_name': options.character ?? '', '@character_index': 0, '@direction': 2, '@pattern': 1 } },
      '@move_type': 0,
      '@move_speed': options.moveSpeed ?? 3,
      '@move_frequency': 3,
      '@move_route': { __class: 'RPG::MoveRoute', __id: nextRubyId++, ivars: { '@repeat': true, '@skippable': false, '@wait': false, '@list': rubyArray([{ __class: 'RPG::MoveCommand', __id: nextRubyId++, ivars: { '@code': 0, '@parameters': rubyArray([]) } }]) } },
      '@walk_anime': true,
      '@step_anime': false,
      '@direction_fix': false,
      '@through': false,
      '@priority_type': 1,
      '@trigger': options.trigger ?? 0,
      ...(options.unknown === undefined ? {} : { '@medot_unknown': options.unknown }),
      '@list': rubyArray(options.listItems)
    }
  };
}

function settingsMapFixture(): { mapId: string; imported: { events: { eventId: string; _rmvaEvent: JsonGraph }[] } } {
  nextRubyId = 1;
  const settingsPage = richPage({ trigger: 0, moveSpeed: 4, character: 'Hero', unknown: 'native-unknown', listItems: [
    eventCommand(101, 0, ['', 0, 0, 2]),
    eventCommand(401, 0, ['Hello']),
    eventCommand(0, 0, [])
  ] });
  const firstCommand = ((settingsPage.ivars as Record<string, unknown>)['@list'] as { items: JsonGraph[] }).items[0];
  (firstCommand.ivars as Record<string, unknown>)['@medot_command_unknown'] = 'keep-command';
  return { mapId: '5', imported: { events: [{ eventId: '3', _rmvaEvent: rpgEvent(3, 'Door', [settingsPage]) }] } };
}

function firstPage(map: { imported: { events: { _rmvaEvent: JsonGraph }[] } }): { ivars: Record<string, unknown> } {
  const eventNode = map.imported.events[0]._rmvaEvent as { ivars: Record<string, unknown> };
  return ((eventNode.ivars['@pages'] as { items: { ivars: Record<string, unknown> }[] }).items)[0];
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

describe('eventPersistence — page settings boundary', () => {
  it('captures the complete page settings graph and resolves origin references', () => {
    nextRubyId = 1;
    const sharedCondition = { __class: 'RPG::Event::Page::Condition', __id: 900, ivars: { '@switch1_valid': true, '@switch1_id': 7 } };
    const settingsPage = richPage({ trigger: 2, moveSpeed: 5, character: 'Guard', unknown: 'opaque-settings', listItems: [eventCommand(0, 0, [])] });
    (settingsPage.ivars as Record<string, unknown>)['@condition'] = { __ref: 900 };
    const map = {
      mapId: '5',
      imported: { events: [{ eventId: '3', _rmvaEvent: rpgEvent(3, 'Door', [settingsPage]) }] },
      sharedCondition
    };

    const docs = buildMapEventDocuments(map);
    const settings = docs[0].definition.templateData?.page as JsonGraph;

    expect(settings.ivars?.['@move_speed']).toBe(5);
    expect(settings.ivars?.['@medot_unknown']).toBe('opaque-settings');
    expect(settings.ivars?.['@condition']).toMatchObject({ __class: 'RPG::Event::Page::Condition', ivars: { '@switch1_valid': true, '@switch1_id': 7 } });
    expect(JSON.stringify(settings)).not.toContain('"__ref"');
  });

  it('writes edited page settings back while preserving unknown fields and origin commands', () => {
    const map = settingsMapFixture();
    const docs = buildMapEventDocuments(map);
    const settings = docs[0].definition.templateData?.page as JsonGraph;
    (settings.ivars ??= {})['@move_speed'] = 6;

    expect(applyEventDocument(map, docs[0])).toBe(true);

    const page0 = firstPage(map);
    expect(page0.ivars['@move_speed']).toBe(6);
    expect(page0.ivars['@medot_unknown']).toBe('native-unknown');
    const list = (page0.ivars['@list'] as { items: JsonGraph[] }).items;
    expect((list[0].ivars as Record<string, unknown>)['@medot_command_unknown']).toBe('keep-command');
  });

  it('applies an unedited page back Marshal-equal across settings and commands', () => {
    const map = settingsMapFixture();
    const originalPage = structuredClone(firstPage(map));
    const docs = buildMapEventDocuments(map);

    expect(applyEventDocument(map, docs[0])).toBe(true);

    expect(marshalEqual(originalPage, firstPage(map))).toBe(true);
  });

  it('keeps native page settings when a legacy document has no page graph', () => {
    const map = settingsMapFixture();
    const docs = buildMapEventDocuments(map);
    const legacy: RmvaEventDocument = { ...docs[0], definition: { ...docs[0].definition, templateData: undefined } };

    expect(applyEventDocument(map, legacy)).toBe(true);

    const page0 = firstPage(map);
    expect(page0.ivars['@move_speed']).toBe(4);
    expect(page0.ivars['@medot_unknown']).toBe('native-unknown');
    expect((page0.ivars['@list'] as { items: JsonGraph[] }).items).toHaveLength(3);
  });
});
