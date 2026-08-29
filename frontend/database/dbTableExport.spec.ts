import { describe, expect, it } from 'vitest';
import { patchTableGraph } from './dbTableExport';
import { marshalEqual } from '../marshalEqual';

interface JsonGraph {
  __class?: string;
  __id?: number;
  __ref?: number;
  ivars?: Record<string, unknown>;
  items?: unknown[];
}

let nextId = 1;
function actorRow(id: number, name: string, initialLevel: number): JsonGraph {
  const g: JsonGraph = {
    __class: 'RPG::Actor',
    __id: nextId,
    ivars: {
      '@id': id,
      '@name': name,
      '@nickname': '',
      '@initial_level': initialLevel,
      '@max_level': 99,
      // A complex field the reverse export must NEVER touch.
      '@features': { __class: 'Array', __id: nextId + 100, items: [{ __class: 'RPG::Feature', ivars: { '@code': 21 } }] },
      '@equips': { __class: 'Array', items: [0, 0, 0, 0, 0] }
    }
  };
  nextId += 1;
  return g;
}
function actorsTable(actors: JsonGraph[]): JsonGraph {
  return { __class: 'Array', __id: 999, items: [null, ...actors] };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe('dbTableExport — patchTableGraph (scalar fields, byte-identity)', () => {
  it('patches an edited scalar string field back onto the raw graph', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, 'Ralph', 1)]);
    const rows = { '1': { id: '1', name: 'Hero', initialLevel: 1, maxLevel: 99 } };
    const result = patchTableGraph('actors', table, rows);
    expect(result.patchedRows).toBe(1);
    expect(result.patchedFields).toBe(1);
    const actor = (table.items as JsonGraph[])[1];
    expect(actor.ivars?.['@name']).toBe('Hero');
  });

  it('patches an edited scalar number field', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, 'Ralph', 1)]);
    const rows = { '1': { id: '1', name: 'Ralph', initialLevel: 5, maxLevel: 99 } };
    patchTableGraph('actors', table, rows);
    expect((table.items as JsonGraph[])[1].ivars?.['@initial_level']).toBe(5);
  });

  it('leaves the graph byte-identical when nothing changed', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, 'Ralph', 1)]);
    const before = clone(table);
    const rows = { '1': { id: '1', name: 'Ralph', initialLevel: 1, maxLevel: 99 } };
    const result = patchTableGraph('actors', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(table, before)).toBe(true);
  });

  it('never touches complex fields (features) even if the row carries them', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, 'Ralph', 1)]);
    const featuresBefore = clone((table.items as JsonGraph[])[1].ivars?.['@features']);
    const rows = {
      '1': { id: '1', name: 'Hero', features: [{ code: 999 }, { code: 888 }] }
    };
    patchTableGraph('actors', table, rows);
    expect((table.items as JsonGraph[])[1].ivars?.['@features']).toEqual(featuresBefore);
  });

  it('never adds an ivar that did not already exist', () => {
    nextId = 1;
    const bare: JsonGraph = {
      __class: 'RPG::Actor',
      __id: 1,
      ivars: { '@id': 1, '@name': 'Ralph' } // no @nickname
    };
    const table = actorsTable([bare]);
    const rows = { '1': { id: '1', name: 'Ralph', nickname: 'The Brave' } };
    patchTableGraph('actors', table, rows);
    expect('@nickname' in (bare.ivars ?? {})).toBe(false);
  });

  it('skips rows with no matching flattened row', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, 'Ralph', 1), actorRow(2, 'Ulrika', 1)]);
    const rows = { '1': { id: '1', name: 'Hero' } };
    const result = patchTableGraph('actors', table, rows);
    expect(result.patchedRows).toBe(1);
    expect((table.items as JsonGraph[])[2].ivars?.['@name']).toBe('Ulrika');
  });

  it('resolves __ref links to the row objects', () => {
    nextId = 1;
    const actor = actorRow(3, 'Linked', 1);
    // The actor node is defined inline (reachable, carries its __id); a later slot
    // references it via __ref — the Marshal object-link shape. Both resolve to it.
    const table: JsonGraph = { __class: 'Array', __id: 500, items: [null, actor, { __ref: actor.__id }] };
    const rows = { '3': { id: '3', name: 'Renamed' } };
    patchTableGraph('actors', table, rows);
    expect(actor.ivars?.['@name']).toBe('Renamed');
  });

  it('ignores a type-mismatched flattened value (number into a string field)', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, 'Ralph', 1)]);
    const rows = { '1': { id: '1', name: 42 } }; // wrong type
    const result = patchTableGraph('actors', table, rows);
    expect(result.patchedFields).toBe(0);
    expect((table.items as JsonGraph[])[1].ivars?.['@name']).toBe('Ralph');
  });

  it('returns zero for undefined rows', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, 'Ralph', 1)]);
    expect(patchTableGraph('actors', table, undefined)).toEqual({ patchedRows: 0, patchedFields: 0 });
  });

  it('patches a boolean scalar (items.consumable)', () => {
    const itemGraph: JsonGraph = {
      __class: 'RPG::Item',
      __id: 1,
      ivars: { '@id': 1, '@name': 'Potion', '@consumable': true, '@price': 50 }
    };
    const table: JsonGraph = { __class: 'Array', __id: 2, items: [null, itemGraph] };
    const rows = { '1': { id: '1', name: 'Potion', consumable: false, price: 50 } };
    patchTableGraph('items', table, rows);
    expect(itemGraph.ivars?.['@consumable']).toBe(false);
  });
});
