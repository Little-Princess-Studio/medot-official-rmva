import { describe, expect, it } from 'vitest';
import { patchComplexFields } from './dbComplexExport';
import { marshalEqual } from '../marshalEqual';

interface JsonGraph {
  __class?: string;
  __id?: number;
  __ref?: number;
  ivars?: Record<string, unknown>;
  items?: unknown[];
}

let nextId = 1;
function feature(code: number, dataId: number, value: number): JsonGraph {
  const g: JsonGraph = { __class: 'RPG::BaseItem::Feature', __id: nextId, ivars: { '@code': code, '@data_id': dataId, '@value': value } };
  nextId += 1;
  return g;
}
function rubyArray(items: unknown[]): JsonGraph {
  const g: JsonGraph = { __class: 'Array', __id: nextId, items };
  nextId += 1;
  return g;
}
function actorRow(id: number, features: JsonGraph[]): JsonGraph {
  const g: JsonGraph = {
    __class: 'RPG::Actor',
    __id: nextId,
    ivars: { '@id': id, '@name': 'Ralph', '@features': rubyArray(features) }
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
function featuresOf(table: JsonGraph): JsonGraph[] {
  const actor = (table.items as JsonGraph[])[1];
  const arr = actor.ivars?.['@features'] as JsonGraph;
  return arr.items as JsonGraph[];
}

describe('dbComplexExport — patchComplexFields (in-place scalar patch)', () => {
  it('patches an edited feature scalar ivar in place', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, [feature(11, 1, 0.5)])]);
    const rows = { '1': { id: '1', features: [{ code: 11, dataId: 2, value: 1.5 }] } };
    const result = patchComplexFields('actors', table, rows);
    expect(result.patchedFields).toBe(2); // dataId + value changed
    expect(result.blockers).toEqual([]);
    const f = featuresOf(table)[0];
    expect(f.ivars).toEqual({ '@code': 11, '@data_id': 2, '@value': 1.5 });
  });

  it('leaves the graph byte-identical when nothing changed', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, [feature(11, 1, 0.5)])]);
    const before = clone(table);
    const rows = { '1': { id: '1', features: [{ code: 11, dataId: 1, value: 0.5 }] } };
    const result = patchComplexFields('actors', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(table, before)).toBe(true);
  });

  it('GROWS a feature array by cloning the last element (stripping __id)', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, [feature(11, 1, 0.5)])]);
    const rows = { '1': { id: '1', features: [{ code: 11, dataId: 1, value: 0.5 }, { code: 22, dataId: 2, value: 1 }] } };
    const result = patchComplexFields('actors', table, rows);
    expect(result.blockers).toEqual([]);
    const features = featuresOf(table);
    expect(features).toHaveLength(2);
    // The kept element is unchanged; the appended clone carries the new values.
    expect(features[0].ivars).toEqual({ '@code': 11, '@data_id': 1, '@value': 0.5 });
    expect(features[1].ivars).toEqual({ '@code': 22, '@data_id': 2, '@value': 1 });
    expect(features[1].__class).toBe('RPG::BaseItem::Feature'); // template class preserved
    expect(features[1].__id).toBeUndefined(); // decode-time identity stripped
  });

  it('SHRINKS a feature array by truncating trailing elements', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, [feature(11, 1, 0.5), feature(22, 2, 1)])]);
    const rows = { '1': { id: '1', features: [{ code: 11, dataId: 1, value: 0.5 }] } };
    const result = patchComplexFields('actors', table, rows);
    expect(result.blockers).toEqual([]);
    expect(featuresOf(table)).toHaveLength(1);
    expect(featuresOf(table)[0].ivars).toEqual({ '@code': 11, '@data_id': 1, '@value': 0.5 });
  });

  it('BLOCKS adding to an EMPTY array (no template to clone)', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, [])]);
    const rows = { '1': { id: '1', features: [{ code: 22, dataId: 2, value: 1 }] } };
    const result = patchComplexFields('actors', table, rows);
    expect(result.blockers).toEqual(['actors.1.features']);
    expect(featuresOf(table)).toHaveLength(0); // unchanged
  });

  it('BLOCKS a grow when the template subgraph contains a __ref', () => {
    nextId = 1;
    // The lone template element references another object via __ref → unclonable.
    const withRef: JsonGraph = {
      __class: 'RPG::BaseItem::Feature',
      __id: 700,
      ivars: { '@code': 11, '@data_id': { __ref: 999 }, '@value': 0.5 }
    };
    const table = actorsTable([actorRow(1, [withRef])]);
    const rows = { '1': { id: '1', features: [{ code: 11, dataId: 1, value: 0.5 }, { code: 22, dataId: 2, value: 1 }] } };
    const result = patchComplexFields('actors', table, rows);
    expect(result.blockers).toEqual(['actors.1.features']);
  });

  it('patches damage object scalars including the formula string', () => {
    const damage: JsonGraph = {
      __class: 'RPG::UsableItem::Damage',
      __id: 1,
      ivars: { '@type': 1, '@element_id': 3, '@formula': 'a.mat * 2', '@variance': 20, '@critical': true }
    };
    const skill: JsonGraph = { __class: 'RPG::Skill', __id: 2, ivars: { '@id': 5, '@damage': damage } };
    const table: JsonGraph = { __class: 'Array', __id: 3, items: [null, skill] };
    const rows = { '5': { id: '5', damage: { type: 1, elementId: 4, formula: 'a.mat * 3 - b.mdf', variance: 10, critical: false } } };
    const result = patchComplexFields('skills', table, rows);
    expect(result.blockers).toEqual([]);
    expect(damage.ivars).toEqual({ '@type': 1, '@element_id': 4, '@formula': 'a.mat * 3 - b.mdf', '@variance': 10, '@critical': false });
  });

  it('patches effect value1/value2 in place', () => {
    const effect: JsonGraph = { __class: 'RPG::UsableItem::Effect', __id: 1, ivars: { '@code': 21, '@data_id': 4, '@value1': 0.5, '@value2': 0 } };
    const skill: JsonGraph = { __class: 'RPG::Skill', __id: 2, ivars: { '@id': 5, '@effects': { __class: 'Array', __id: 3, items: [effect] } } };
    const table: JsonGraph = { __class: 'Array', __id: 4, items: [null, skill] };
    const rows = { '5': { id: '5', effects: [{ code: 21, dataId: 4, value1: 1.0, value2: 5 }] } };
    const result = patchComplexFields('skills', table, rows);
    expect(result.blockers).toEqual([]);
    expect(effect.ivars).toEqual({ '@code': 21, '@data_id': 4, '@value1': 1.0, '@value2': 5 });
  });

  it('never adds an ivar that did not already exist on an element', () => {
    nextId = 1;
    const bareFeature: JsonGraph = { __class: 'RPG::BaseItem::Feature', __id: 1, ivars: { '@code': 11 } }; // no @data_id/@value
    const table = actorsTable([actorRow(1, [bareFeature])]);
    const rows = { '1': { id: '1', features: [{ code: 12, dataId: 9, value: 3 }] } };
    patchComplexFields('actors', table, rows);
    expect(bareFeature.ivars).toEqual({ '@code': 12 }); // only existing ivar patched
  });

  it('BLOCKS a damage shape mismatch without mutating', () => {
    const skill: JsonGraph = { __class: 'RPG::Skill', __id: 2, ivars: { '@id': 5, '@damage': null } };
    const table: JsonGraph = { __class: 'Array', __id: 3, items: [null, skill] };
    const rows = { '5': { id: '5', damage: { type: 1, elementId: 4, formula: 'x', variance: 0, critical: false } } };
    const result = patchComplexFields('skills', table, rows);
    expect(result.blockers).toEqual(['skills.5.damage']);
  });

  it('ignores unsupported tables (system) entirely', () => {
    const table: JsonGraph = { __class: 'Array', __id: 1, items: [null] };
    expect(patchComplexFields('system', table, { '1': { id: '1' } })).toEqual({ patchedFields: 0, blockers: [] });
  });

  it('resolves __ref links to elements', () => {
    nextId = 1;
    const f = feature(11, 1, 0.5);
    const actor: JsonGraph = {
      __class: 'RPG::Actor',
      __id: 500,
      ivars: { '@id': 1, '@features': { __class: 'Array', __id: 501, items: [f, { __ref: f.__id }] } }
    };
    const table: JsonGraph = { __class: 'Array', __id: 502, items: [null, actor] };
    const rows = { '1': { id: '1', features: [{ code: 11, dataId: 1, value: 0.5 }, { code: 11, dataId: 9, value: 0.5 }] } };
    patchComplexFields('actors', table, rows);
    // Both the inline element and the ref target (same object) get patched to dataId 9.
    expect(f.ivars?.['@data_id']).toBe(9);
  });

  it('returns zero for undefined rows', () => {
    nextId = 1;
    const table = actorsTable([actorRow(1, [feature(11, 1, 0.5)])]);
    expect(patchComplexFields('actors', table, undefined)).toEqual({ patchedFields: 0, blockers: [] });
  });

  it('patches troop member scalars (enemyId/x/y/hidden) in place', () => {
    const member: JsonGraph = { __class: 'RPG::Troop::Member', __id: 1, ivars: { '@enemy_id': 1, '@x': 100, '@y': 200, '@hidden': false } };
    const troop: JsonGraph = { __class: 'RPG::Troop', __id: 2, ivars: { '@id': 3, '@members': { __class: 'Array', __id: 4, items: [member] } } };
    const table: JsonGraph = { __class: 'Array', __id: 5, items: [null, troop] };
    const rows = { '3': { id: '3', members: [{ enemyId: 2, x: 120, y: 200, hidden: true }] } };
    const result = patchComplexFields('troops', table, rows);
    expect(result.blockers).toEqual([]);
    expect(member.ivars).toEqual({ '@enemy_id': 2, '@x': 120, '@y': 200, '@hidden': true });
  });

  it('GROWS a troop member array by cloning the last member', () => {
    const member: JsonGraph = { __class: 'RPG::Troop::Member', __id: 1, ivars: { '@enemy_id': 1, '@x': 0, '@y': 0, '@hidden': false } };
    const troop: JsonGraph = { __class: 'RPG::Troop', __id: 2, ivars: { '@id': 3, '@members': { __class: 'Array', __id: 4, items: [member] } } };
    const table: JsonGraph = { __class: 'Array', __id: 5, items: [null, troop] };
    const rows = { '3': { id: '3', members: [{ enemyId: 1, x: 0, y: 0, hidden: false }, { enemyId: 2, x: 5, y: 5, hidden: false }] } };
    const result = patchComplexFields('troops', table, rows);
    expect(result.blockers).toEqual([]);
    const members = (troop.ivars?.['@members'] as JsonGraph).items as JsonGraph[];
    expect(members).toHaveLength(2);
    expect(members[1].ivars).toEqual({ '@enemy_id': 2, '@x': 5, '@y': 5, '@hidden': false });
    expect(members[1].__id).toBeUndefined();
  });
});

describe('dbComplexExport — Table field (classes.params stat grid)', () => {
  function classParamsTable(dataItems: number[], xsize = 2, ysize = 3, zsize = 1): { table: JsonGraph; paramsData: JsonGraph } {
    const paramsData: JsonGraph = { __class: 'Array', __id: 10, items: dataItems };
    const params: JsonGraph = {
      __class: 'Table',
      __id: 11,
      ivars: { '@xsize': xsize, '@ysize': ysize, '@zsize': zsize, '@data': paramsData }
    };
    const cls: JsonGraph = { __class: 'RPG::Class', __id: 12, ivars: { '@id': 2, '@params': params } };
    const table: JsonGraph = { __class: 'Array', __id: 13, items: [null, cls] };
    return { table, paramsData };
  }

  it('patches edited stat-grid cells in place when dims are unchanged', () => {
    const { table, paramsData } = classParamsTable([1, 2, 3, 4, 5, 6]);
    const rows = { '2': { id: '2', params: { xsize: 2, ysize: 3, zsize: 1, data: [1, 2, 99, 4, 5, 6] } } };
    const result = patchComplexFields('classes', table, rows);
    expect(result.blockers).toEqual([]);
    expect(paramsData.items).toEqual([1, 2, 99, 4, 5, 6]);
  });

  it('leaves the table byte-identical when data is unchanged', () => {
    const { table, paramsData } = classParamsTable([1, 2, 3, 4, 5, 6]);
    const before = JSON.parse(JSON.stringify(paramsData)) as JsonGraph;
    const rows = { '2': { id: '2', params: { xsize: 2, ysize: 3, zsize: 1, data: [1, 2, 3, 4, 5, 6] } } };
    const result = patchComplexFields('classes', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(paramsData, before)).toBe(true);
  });

  it('BLOCKS a dimension change (resize) without mutating', () => {
    const { table, paramsData } = classParamsTable([1, 2, 3, 4, 5, 6]);
    const rows = { '2': { id: '2', params: { xsize: 2, ysize: 4, zsize: 1, data: [1, 2, 3, 4, 5, 6, 7, 8] } } };
    const result = patchComplexFields('classes', table, rows);
    expect(result.blockers).toEqual(['classes.2.params']);
    expect(paramsData.items).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('BLOCKS a data length mismatch without mutating', () => {
    const { table, paramsData } = classParamsTable([1, 2, 3, 4, 5, 6]);
    const rows = { '2': { id: '2', params: { xsize: 2, ysize: 3, zsize: 1, data: [1, 2, 3] } } };
    const result = patchComplexFields('classes', table, rows);
    expect(result.blockers).toEqual(['classes.2.params']);
    expect(paramsData.items).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('BLOCKS a non-integer cell without mutating', () => {
    const { table, paramsData } = classParamsTable([1, 2, 3, 4, 5, 6]);
    const rows = { '2': { id: '2', params: { xsize: 2, ysize: 3, zsize: 1, data: [1, 2, 3.5, 4, 5, 6] } } };
    const result = patchComplexFields('classes', table, rows);
    expect(result.blockers).toEqual(['classes.2.params']);
    expect(paramsData.items).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('BLOCKS a shape mismatch (params not an object)', () => {
    const { table } = classParamsTable([1, 2, 3, 4, 5, 6]);
    const rows = { '2': { id: '2', params: [1, 2, 3] } };
    const result = patchComplexFields('classes', table, rows);
    expect(result.blockers).toEqual(['classes.2.params']);
  });
});

describe('dbComplexExport — scalarArray field (weapons/armors/enemies params)', () => {
  function weaponRow(id: number, params: number[]): { table: JsonGraph; paramsArr: JsonGraph } {
    const paramsArr: JsonGraph = { __class: 'Array', __id: 20, items: params };
    const weapon: JsonGraph = { __class: 'RPG::Weapon', __id: 21, ivars: { '@id': id, '@name': 'Sword', '@params': paramsArr } };
    const table: JsonGraph = { __class: 'Array', __id: 22, items: [null, weapon] };
    return { table, paramsArr };
  }

  it('patches edited param slots in place (same length)', () => {
    const { table, paramsArr } = weaponRow(1, [0, 0, 10, 0, 0, 0, 0, 0]);
    const rows = { '1': { id: '1', params: [0, 0, 15, 2, 0, 0, 0, 0] } };
    const result = patchComplexFields('weapons', table, rows);
    expect(result.blockers).toEqual([]);
    expect(paramsArr.items).toEqual([0, 0, 15, 2, 0, 0, 0, 0]);
  });

  it('leaves the array byte-identical when unchanged', () => {
    const { table, paramsArr } = weaponRow(1, [0, 0, 10, 0, 0, 0, 0, 0]);
    const before = JSON.parse(JSON.stringify(paramsArr)) as JsonGraph;
    const rows = { '1': { id: '1', params: [0, 0, 10, 0, 0, 0, 0, 0] } };
    const result = patchComplexFields('weapons', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(paramsArr, before)).toBe(true);
  });

  it('BLOCKS a length change without mutating', () => {
    const { table, paramsArr } = weaponRow(1, [0, 0, 10, 0, 0, 0, 0, 0]);
    const rows = { '1': { id: '1', params: [0, 0, 10, 0] } };
    const result = patchComplexFields('weapons', table, rows);
    expect(result.blockers).toEqual(['weapons.1.params']);
    expect(paramsArr.items).toEqual([0, 0, 10, 0, 0, 0, 0, 0]);
  });

  it('BLOCKS a non-integer slot without mutating', () => {
    const { table, paramsArr } = weaponRow(1, [0, 0, 10, 0, 0, 0, 0, 0]);
    const rows = { '1': { id: '1', params: [0, 0, 10.5, 0, 0, 0, 0, 0] } };
    const result = patchComplexFields('weapons', table, rows);
    expect(result.blockers).toEqual(['weapons.1.params']);
    expect(paramsArr.items).toEqual([0, 0, 10, 0, 0, 0, 0, 0]);
  });

  it('applies to enemy params too', () => {
    const paramsArr: JsonGraph = { __class: 'Array', __id: 30, items: [100, 10, 12, 8, 6, 5, 7, 9] };
    const enemy: JsonGraph = { __class: 'RPG::Enemy', __id: 31, ivars: { '@id': 4, '@name': 'Slime', '@params': paramsArr } };
    const table: JsonGraph = { __class: 'Array', __id: 32, items: [null, enemy] };
    const rows = { '4': { id: '4', params: [200, 10, 12, 8, 6, 5, 7, 9] } };
    const result = patchComplexFields('enemies', table, rows);
    expect(result.blockers).toEqual([]);
    expect(paramsArr.items).toEqual([200, 10, 12, 8, 6, 5, 7, 9]);
  });
});

describe('dbComplexExport — tilesets.flags Table', () => {
  function tilesetFlags(dataItems: number[], xsize = 4, ysize = 1, zsize = 1): { table: JsonGraph; flagsData: JsonGraph } {
    const flagsData: JsonGraph = { __class: 'Array', __id: 40, items: dataItems };
    const flags: JsonGraph = {
      __class: 'Table',
      __id: 41,
      ivars: { '@xsize': xsize, '@ysize': ysize, '@zsize': zsize, '@data': flagsData }
    };
    const tileset: JsonGraph = { __class: 'RPG::Tileset', __id: 42, ivars: { '@id': 1, '@name': 'Outside', '@flags': flags } };
    const table: JsonGraph = { __class: 'Array', __id: 43, items: [null, tileset] };
    return { table, flagsData };
  }

  it('patches edited flag cells in place when dims are unchanged', () => {
    const { table, flagsData } = tilesetFlags([0, 15, 16, 0]);
    const rows = { '1': { id: '1', flags: { xsize: 4, ysize: 1, zsize: 1, data: [0, 15, 32, 0] } } };
    const result = patchComplexFields('tilesets', table, rows);
    expect(result.blockers).toEqual([]);
    expect(flagsData.items).toEqual([0, 15, 32, 0]);
  });

  it('leaves flags byte-identical when unchanged', () => {
    const { table, flagsData } = tilesetFlags([0, 15, 16, 0]);
    const before = JSON.parse(JSON.stringify(flagsData)) as JsonGraph;
    const rows = { '1': { id: '1', flags: { xsize: 4, ysize: 1, zsize: 1, data: [0, 15, 16, 0] } } };
    const result = patchComplexFields('tilesets', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(flagsData, before)).toBe(true);
  });

  it('BLOCKS a dimension change without mutating', () => {
    const { table, flagsData } = tilesetFlags([0, 15, 16, 0]);
    const rows = { '1': { id: '1', flags: { xsize: 8, ysize: 1, zsize: 1, data: [0, 15, 16, 0, 0, 0, 0, 0] } } };
    const result = patchComplexFields('tilesets', table, rows);
    expect(result.blockers).toEqual(['tilesets.1.flags']);
    expect(flagsData.items).toEqual([0, 15, 16, 0]);
  });

  it('patches tilesetNames string array in place when slots change', () => {
    const namesArr: JsonGraph = { __class: 'Array', __id: 44, items: ['A1', 'A2', '', 'A4', 'A5', 'B', 'C', '', ''] };
    const tileset: JsonGraph = { __class: 'RPG::Tileset', __id: 45, ivars: { '@id': 1, '@name': 'Inside', '@tileset_names': namesArr } };
    const table: JsonGraph = { __class: 'Array', __id: 46, items: [null, tileset] };
    const rows = { '1': { id: '1', tilesetNames: ['A1', 'A2', '', 'A4', 'A5', 'B', 'C', 'Carriage_D', 'Carriage_E'] } };
    const result = patchComplexFields('tilesets', table, rows);
    expect(result.blockers).toEqual([]);
    expect(result.patchedFields).toBe(1);
    expect(namesArr.items).toEqual(['A1', 'A2', '', 'A4', 'A5', 'B', 'C', 'Carriage_D', 'Carriage_E']);
  });
});

describe('dbComplexExport — animations timings (nested Color/AudioFile)', () => {
  function seObject(name: string, volume: number, pitch: number): JsonGraph {
    const g: JsonGraph = { __class: 'RPG::AudioFile', __id: nextId, ivars: { '@name': name, '@volume': volume, '@pitch': pitch } };
    nextId += 1;
    return g;
  }
  function colorObject(red: number, green: number, blue: number, alpha: number): JsonGraph {
    const g: JsonGraph = { __class: 'Color', __id: nextId, ivars: { '@red': red, '@green': green, '@blue': blue, '@alpha': alpha } };
    nextId += 1;
    return g;
  }
  function timingObject(frame: number, se: JsonGraph, scope: number, color: JsonGraph, duration: number): JsonGraph {
    const g: JsonGraph = {
      __class: 'RPG::Animation::Timing',
      __id: nextId,
      ivars: { '@frame': frame, '@se': se, '@flash_scope': scope, '@flash_color': color, '@flash_duration': duration }
    };
    nextId += 1;
    return g;
  }
  function animationRow(id: number, timings: JsonGraph[]): JsonGraph {
    const g: JsonGraph = { __class: 'RPG::Animation', __id: nextId, ivars: { '@id': id, '@timings': rubyArray(timings) } };
    nextId += 1;
    return g;
  }
  function animationsTable(anims: JsonGraph[]): JsonGraph {
    return { __class: 'Array', __id: 5000, items: [null, ...anims] };
  }
  function timingsOf(table: JsonGraph): JsonGraph {
    const anim = (table.items as JsonGraph[])[1];
    return (anim.ivars?.['@timings'] as JsonGraph);
  }

  it('patches scalar, nested se, and nested Color channels in place', () => {
    const table = animationsTable([
      animationRow(1, [timingObject(0, seObject('', 80, 100), 1, colorObject(255, 0, 0, 255), 5)])
    ]);
    const rows = {
      '1': { id: '1', timings: [{ frame: 2, se: { name: 'Flash', volume: 90, pitch: 110 }, flashScope: 3, flashColor: { red: 0, green: 128, blue: 255, alpha: 200 }, flashDuration: 8 }] }
    };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual([]);
    expect(result.patchedFields).toBe(1);
    const timing = (timingsOf(table).items as JsonGraph[])[0];
    expect(timing.ivars).toMatchObject({ '@frame': 2, '@flash_scope': 3, '@flash_duration': 8 });
    expect((timing.ivars?.['@se'] as JsonGraph).ivars).toEqual({ '@name': 'Flash', '@volume': 90, '@pitch': 110 });
    expect((timing.ivars?.['@flash_color'] as JsonGraph).ivars).toEqual({ '@red': 0, '@green': 128, '@blue': 255, '@alpha': 200 });
  });

  it('is a byte-identical no-op when nothing changes', () => {
    const table = animationsTable([
      animationRow(1, [timingObject(0, seObject('SE', 80, 100), 1, colorObject(255, 0, 0, 255), 5)])
    ]);
    const before = clone(timingsOf(table));
    const rows = {
      '1': { id: '1', timings: [{ frame: 0, se: { name: 'SE', volume: 80, pitch: 100 }, flashScope: 1, flashColor: { red: 255, green: 0, blue: 0, alpha: 255 }, flashDuration: 5 }] }
    };
    const result = patchComplexFields('animations', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(timingsOf(table), before)).toBe(true);
  });

  it('appends a native timing with SE and Color objects', () => {
    const table = animationsTable([
      animationRow(1, [timingObject(0, seObject('', 80, 100), 1, colorObject(255, 0, 0, 255), 5)])
    ]);
    const rows = {
      '1': { id: '1', timings: [
        { frame: 0, se: { name: '', volume: 80, pitch: 100 }, flashScope: 1, flashColor: { red: 255, green: 0, blue: 0, alpha: 255 }, flashDuration: 5 },
        { frame: 5, se: { name: '', volume: 80, pitch: 100 }, flashScope: 0, flashColor: { red: 0, green: 0, blue: 0, alpha: 0 }, flashDuration: 5 }
      ] }
    };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual([]);
    expect(timingsOf(table).items).toHaveLength(2);
    expect((timingsOf(table).items as JsonGraph[])[1]).toMatchObject({ __class: 'RPG::Animation::Timing', ivars: { '@frame': 5, '@se': { __class: 'RPG::SE' }, '@flash_color': { __class: 'Color' } } });
  });

  it('BLOCKS when flash_color is a Tone (not a Color), mutating nothing', () => {
    const tone: JsonGraph = { __class: 'Tone', __id: nextId, ivars: { '@red': 0, '@green': 0, '@blue': 0, '@gray': 0 } };
    nextId += 1;
    const table = animationsTable([
      animationRow(1, [timingObject(0, seObject('', 80, 100), 1, tone, 5)])
    ]);
    const before = clone(timingsOf(table));
    const rows = { '1': { id: '1', timings: [{ frame: 3, flashColor: { red: 1, green: 2, blue: 3, alpha: 4 } }] } };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual(['animations.1.timings']);
    expect(marshalEqual(timingsOf(table), before)).toBe(true);
  });

  it('BLOCKS a non-integer frame scalar, mutating nothing (all-or-nothing)', () => {
    const table = animationsTable([
      animationRow(1, [timingObject(0, seObject('', 80, 100), 1, colorObject(255, 0, 0, 255), 5)])
    ]);
    const before = clone(timingsOf(table));
    const rows = { '1': { id: '1', timings: [{ frame: 2.5 }] } };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual(['animations.1.timings']);
    expect(marshalEqual(timingsOf(table), before)).toBe(true);
  });
});

describe('dbComplexExport — animations frames (nested cell Table)', () => {
  it('retains the selected frame unknown ivars when earlier frames are deleted', () => {
    const data = [0,0,0,100,0,0,255,0];
    const first = frameObject(1, data);
    const second = frameObject(1, data);
    if (first.ivars) first.ivars['@custom'] = 'first';
    if (second.ivars) second.ivars['@custom'] = 'second';
    const table = animationsTable([animationRow(1, [first, second])]);
    const result = patchComplexFields('animations', table, { '1': { id: '1', frames: [{ __animationOrigin: second, cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data } }] } });
    expect(result.blockers).toEqual([]);
    expect(table.items).toMatchObject([null, { ivars: { '@frames': { items: [{ ivars: { '@custom': 'second', '@cell_data': { ivars: { '@dim': 2 } } } }] } } }]);
  });
  function cellTable(cellMax: number, data: number[]): JsonGraph {
    const g: JsonGraph = {
      __class: 'Table',
      __id: nextId,
      ivars: { '@xsize': cellMax, '@ysize': 8, '@zsize': 1, '@dim': 2, '@data': rubyArray(data) }
    };
    nextId += 1;
    return g;
  }
  function frameObject(cellMax: number, data: number[]): JsonGraph {
    const g: JsonGraph = { __class: 'RPG::Animation::Frame', __id: nextId, ivars: { '@cell_max': cellMax, '@cell_data': cellTable(cellMax, data) } };
    nextId += 1;
    return g;
  }
  function animationRow(id: number, frames: JsonGraph[]): JsonGraph {
    const g: JsonGraph = { __class: 'RPG::Animation', __id: nextId, ivars: { '@id': id, '@frames': rubyArray(frames) } };
    nextId += 1;
    return g;
  }
  function animationsTable(anims: JsonGraph[]): JsonGraph {
    return { __class: 'Array', __id: 6000, items: [null, ...anims] };
  }
  function cellDataOf(table: JsonGraph): JsonGraph {
    const anim = (table.items as JsonGraph[])[1];
    const frame = ((anim.ivars?.['@frames'] as JsonGraph).items as JsonGraph[])[0];
    return (frame.ivars?.['@cell_data'] as JsonGraph).ivars?.['@data'] as JsonGraph;
  }

  it('patches cell values in place when dimensions are unchanged', () => {
    const table = animationsTable([animationRow(1, [frameObject(1, [0, 0, 0, 100, 0, 0, 255, 0])])]);
    const rows = { '1': { id: '1', frames: [{ cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [5, 10, 20, 50, 90, -1, 128, 2] } }] } };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual([]);
    expect(result.patchedFields).toBe(1);
    expect((cellDataOf(table).items)).toEqual([5, 10, 20, 50, 90, -1, 128, 2]);
  });

  it('is a byte-identical no-op when cells are unchanged', () => {
    const table = animationsTable([animationRow(1, [frameObject(1, [0, 0, 0, 100, 0, 0, 255, 0])])]);
    const before = clone(cellDataOf(table));
    const rows = { '1': { id: '1', frames: [{ cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [0, 0, 0, 100, 0, 0, 255, 0] } }] } };
    const result = patchComplexFields('animations', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(cellDataOf(table), before)).toBe(true);
  });

  it('resizes a native cell Table when cells are added', () => {
    const table = animationsTable([animationRow(1, [frameObject(1, [0, 0, 0, 100, 0, 0, 255, 0])])]);
    const rows = { '1': { id: '1', frames: [{ cellMax: 2, cellData: { xsize: 2, ysize: 8, zsize: 1, data: new Array<number>(16).fill(0) } }] } };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual([]);
    expect(cellDataOf(table).items).toEqual(new Array<number>(16).fill(0));
  });

  it('appends a native animation frame with cell data', () => {
    const table = animationsTable([animationRow(1, [frameObject(1, [0, 0, 0, 100, 0, 0, 255, 0])])]);
    const rows = { '1': { id: '1', frames: [
      { cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [0, 0, 0, 100, 0, 0, 255, 0] } },
      { cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [0, 0, 0, 100, 0, 0, 255, 0] } }
    ] } };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual([]);
    expect(cellDataOf(table).items).toEqual([0, 0, 0, 100, 0, 0, 255, 0]);
  });

  it('BLOCKS an out-of-int16-range cell value without mutating', () => {
    const table = animationsTable([animationRow(1, [frameObject(1, [0, 0, 0, 100, 0, 0, 255, 0])])]);
    const before = clone(cellDataOf(table));
    const rows = { '1': { id: '1', frames: [{ cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [40000, 0, 0, 100, 0, 0, 255, 0] } }] } };
    const result = patchComplexFields('animations', table, rows);
    expect(result.blockers).toEqual(['animations.1.frames']);
    expect(marshalEqual(cellDataOf(table), before)).toBe(true);
  });
});

describe('dbComplexExport — system sounds / partyMembers / testBattlers', () => {
  function seObject(name: string, volume: number, pitch: number): JsonGraph {
    const g: JsonGraph = { __class: 'RPG::SE', __id: nextId, ivars: { '@name': name, '@volume': volume, '@pitch': pitch } };
    nextId += 1;
    return g;
  }
  function testBattler(actorId: number, level: number, equips: number[]): JsonGraph {
    const g: JsonGraph = {
      __class: 'RPG::System::TestBattler',
      __id: nextId,
      ivars: { '@actor_id': actorId, '@level': level, '@equips': rubyArray(equips) }
    };
    nextId += 1;
    return g;
  }
  function systemWith(fields: Record<string, unknown>): JsonGraph {
    const g: JsonGraph = { __class: 'RPG::System', __id: nextId, ivars: { '@id': 1, ...fields } };
    nextId += 1;
    return g;
  }
  function ivarsOf(system: JsonGraph): Record<string, unknown> {
    return system.ivars as Record<string, unknown>;
  }

  it('patches sounds (SE array scalars) in place', () => {
    const system = systemWith({ '@sounds': rubyArray([seObject('Cursor', 80, 100), seObject('Decision', 80, 100)]) });
    const rows = { '1': { id: '1', sounds: [{ name: 'Cursor2', volume: 90, pitch: 100 }, { name: 'Decision', volume: 80, pitch: 100 }] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.blockers).toEqual([]);
    const sounds = (ivarsOf(system)['@sounds'] as JsonGraph).items as JsonGraph[];
    expect(sounds[0].ivars).toEqual({ '@name': 'Cursor2', '@volume': 90, '@pitch': 100 });
    expect(sounds[1].ivars).toEqual({ '@name': 'Decision', '@volume': 80, '@pitch': 100 });
  });

  it('patches partyMembers with a length change (bare ints are identity-free)', () => {
    const system = systemWith({ '@party_members': rubyArray([1, 2, 3]) });
    const rows = { '1': { id: '1', partyMembers: [1, 4] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.blockers).toEqual([]);
    expect((ivarsOf(system)['@party_members'] as JsonGraph).items).toEqual([1, 4]);
  });

  it('is a byte-identical no-op on unchanged partyMembers', () => {
    const system = systemWith({ '@party_members': rubyArray([1, 2, 3]) });
    const before = clone(ivarsOf(system)['@party_members']);
    const rows = { '1': { id: '1', partyMembers: [1, 2, 3] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(ivarsOf(system)['@party_members'] as JsonGraph, before as JsonGraph)).toBe(true);
  });

  it('BLOCKS a non-integer partyMembers value without mutating', () => {
    const system = systemWith({ '@party_members': rubyArray([1, 2]) });
    const before = clone(ivarsOf(system)['@party_members']);
    const rows = { '1': { id: '1', partyMembers: [1, 2.5] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.blockers).toEqual(['system.1.partyMembers']);
    expect(marshalEqual(ivarsOf(system)['@party_members'] as JsonGraph, before as JsonGraph)).toBe(true);
  });

  it('patches testBattlers scalars and nested equips in place', () => {
    const system = systemWith({ '@test_battlers': rubyArray([testBattler(1, 5, [1, 0, 0, 0, 0])]) });
    const rows = { '1': { id: '1', testBattlers: [{ actorId: 2, level: 10, equips: [3, 0, 0, 0, 0] }] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.blockers).toEqual([]);
    const battler = ((ivarsOf(system)['@test_battlers'] as JsonGraph).items as JsonGraph[])[0];
    expect(battler.ivars?.['@actor_id']).toBe(2);
    expect(battler.ivars?.['@level']).toBe(10);
    expect((battler.ivars?.['@equips'] as JsonGraph).items).toEqual([3, 0, 0, 0, 0]);
  });

  it('adds a native test battler with its equipment array', () => {
    const system = systemWith({ '@test_battlers': rubyArray([testBattler(1, 5, [1, 0, 0, 0, 0])]) });
    const rows = { '1': { id: '1', testBattlers: [{ actorId: 1, level: 5 }, { actorId: 2, level: 3 }] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.blockers).toEqual([]);
    expect(ivarsOf(system)['@test_battlers']).toMatchObject({ items: [{ ivars: { '@actor_id': 1, '@level': 5 } }, { __class: 'RPG::System::TestBattler', ivars: { '@actor_id': 2, '@level': 3, '@equips': { items: [0,0,0,0,0] } } }] });
  });

  it('BLOCKS a non-integer equip value without mutating (all-or-nothing)', () => {
    const system = systemWith({ '@test_battlers': rubyArray([testBattler(1, 5, [1, 0, 0, 0, 0])]) });
    const before = clone(ivarsOf(system)['@test_battlers']);
    const rows = { '1': { id: '1', testBattlers: [{ actorId: 9, equips: [1, 2.2, 0, 0, 0] }] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.blockers).toEqual(['system.1.testBattlers']);
    expect(marshalEqual(ivarsOf(system)['@test_battlers'] as JsonGraph, before as JsonGraph)).toBe(true);
  });
});

describe('dbComplexExport — system namedArray (singleton, leading-nil)', () => {
  function systemTable(elements: Array<string | null>): { table: JsonGraph; elementsArr: JsonGraph } {
    const elementsArr: JsonGraph = { __class: 'Array', __id: 50, items: elements };
    // The system table is a SINGLETON: the raw graph is one RPG::System object.
    const system: JsonGraph = { __class: 'RPG::System', __id: 51, ivars: { '@id': 1, '@elements': elementsArr } };
    return { table: system, elementsArr };
  }

  it('patches a renamed element, mapping row[i] to raw[i+1] (past the leading nil)', () => {
    const { table, elementsArr } = systemTable([null, 'Physical', 'Fire']);
    // The flattened row has the leading nil stripped by the mapper.
    const rows = { '1': { id: '1', elements: ['Physical', 'Flame'] } };
    const result = patchComplexFields('system', table, rows);
    expect(result.blockers).toEqual([]);
    expect(elementsArr.items).toEqual([null, 'Physical', 'Flame']);
  });

  it('patches a named array with an empty-string placeholder without coercing it to nil', () => {
    const { table, elementsArr } = systemTable(['', 'Physical', 'Fire']);
    const rows = { '1': { id: '1', elements: ['Physical', 'Flame'] } };
    const result = patchComplexFields('system', table, rows);
    expect(result.blockers).toEqual([]);
    expect(elementsArr.items).toEqual(['', 'Physical', 'Flame']);
  });

  it('leaves the array byte-identical when unchanged', () => {
    const { table, elementsArr } = systemTable([null, 'Physical', 'Fire']);
    const before = JSON.parse(JSON.stringify(elementsArr)) as JsonGraph;
    const rows = { '1': { id: '1', elements: ['Physical', 'Fire'] } };
    const result = patchComplexFields('system', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual(elementsArr, before)).toBe(true);
  });

  it('BLOCKS a slot count change (add/remove element) without mutating', () => {
    const { table, elementsArr } = systemTable([null, 'Physical', 'Fire']);
    const rows = { '1': { id: '1', elements: ['Physical', 'Fire', 'Ice'] } };
    const result = patchComplexFields('system', table, rows);
    expect(result.blockers).toEqual(['system.1.elements']);
    expect(elementsArr.items).toEqual([null, 'Physical', 'Fire']);
  });

  it('BLOCKS when the raw array lacks the leading nil', () => {
    const { table } = systemTable(['Physical', 'Fire']); // malformed: no leading nil
    const rows = { '1': { id: '1', elements: ['Physical', 'Fire'] } };
    const result = patchComplexFields('system', table, rows);
    expect(result.blockers).toEqual(['system.1.elements']);
  });

  it('patches switches and variables on the same singleton', () => {
    const switchesArr: JsonGraph = { __class: 'Array', __id: 60, items: [null, 'Intro Done'] };
    const variablesArr: JsonGraph = { __class: 'Array', __id: 61, items: [null, 'Gold'] };
    const system: JsonGraph = {
      __class: 'RPG::System',
      __id: 62,
      ivars: { '@id': 1, '@switches': switchesArr, '@variables': variablesArr }
    };
    const rows = { '1': { id: '1', switches: ['Intro Complete'], variables: ['Gold Earned'] } };
    const result = patchComplexFields('system', system, rows);
    expect(result.blockers).toEqual([]);
    expect(switchesArr.items).toEqual([null, 'Intro Complete']);
    expect(variablesArr.items).toEqual([null, 'Gold Earned']);
  });
});

describe('dbComplexExport — troops pages (span-only, list/condition read-only)', () => {
  function troopPage(span: number, listCodes: number[]): JsonGraph {
    const list = rubyArray(listCodes.map((code) => {
      const cmd: JsonGraph = { __class: 'RPG::EventCommand', __id: nextId, ivars: { '@code': code, '@indent': 0, '@parameters': rubyArray([]) } };
      nextId += 1;
      return cmd;
    }));
    const condition: JsonGraph = { __class: 'RPG::Troop::Page::Condition', __id: nextId, ivars: { '@turn_a': 0, '@turn_b': 0 } };
    nextId += 1;
    const page: JsonGraph = { __class: 'RPG::Troop::Page', __id: nextId, ivars: { '@condition': condition, '@span': span, '@list': list } };
    nextId += 1;
    return page;
  }
  function troopRow(id: number, pages: JsonGraph[]): JsonGraph {
    const g: JsonGraph = { __class: 'RPG::Troop', __id: nextId, ivars: { '@id': id, '@name': 'Slimes', '@pages': rubyArray(pages) } };
    nextId += 1;
    return g;
  }
  function troopsTable(troops: JsonGraph[]): JsonGraph {
    return { __class: 'Array', __id: 7000, items: [null, ...troops] };
  }
  function pagesOf(table: JsonGraph): JsonGraph[] {
    const troop = (table.items as JsonGraph[])[1];
    return (troop.ivars?.['@pages'] as JsonGraph).items as JsonGraph[];
  }

  it('patches a page span in place, leaving list and condition untouched', () => {
    const table = troopsTable([troopRow(1, [troopPage(0, [355, 401, 0]), troopPage(1, [])])]);
    const listBefore = clone((pagesOf(table)[0].ivars?.['@list']));
    const rows = { '1': { id: '1', pages: [{ span: 2, list: [{ code: 355 }] }, { span: 1 }] } };
    const result = patchComplexFields('troops', table, rows);
    expect(result.blockers).toEqual([]);
    expect(result.patchedFields).toBe(1);
    expect(pagesOf(table)[0].ivars?.['@span']).toBe(2);
    expect(pagesOf(table)[1].ivars?.['@span']).toBe(1);
    // The read-only command list graph is preserved exactly.
    expect(marshalEqual(pagesOf(table)[0].ivars?.['@list'] as JsonGraph, listBefore as JsonGraph)).toBe(true);
  });

  it('is a byte-identical no-op when no span changes', () => {
    const table = troopsTable([troopRow(1, [troopPage(0, [355]), troopPage(2, [])])]);
    const before = clone((table.items as JsonGraph[])[1].ivars?.['@pages']);
    const rows = { '1': { id: '1', pages: [{ span: 0 }, { span: 2 }] } };
    const result = patchComplexFields('troops', table, rows);
    expect(result.patchedFields).toBe(0);
    expect(marshalEqual((table.items as JsonGraph[])[1].ivars?.['@pages'] as JsonGraph, before as JsonGraph)).toBe(true);
  });

  it('saves edited battle commands and conditions while retaining unrelated page fields', () => {
    const table = troopsTable([troopRow(1, [troopPage(0, [0])])]);
    const page = pagesOf(table)[0];
    const condition = page.ivars?.['@condition'] as JsonGraph;
    const rows = { '1': { id: '1', pages: [{ span: 1, condition: { turnA: 3, turnB: 2 }, __commands: [{ code: 121, indent: 0, parameters: [1, 1, 0] }, { code: 0, indent: 0, parameters: [] }] }] } };
    const result = patchComplexFields('troops', table, rows);
    expect(result.blockers).toEqual([]);
    expect(condition.ivars).toEqual({ '@turn_a': 3, '@turn_b': 2 });
    const list = page.ivars?.['@list'] as JsonGraph;
    expect(list.items?.map(command => (command as JsonGraph).ivars?.['@code'])).toEqual([121, 0]);
    expect(page.ivars?.['@span']).toBe(1);
  });
  it('creates a native battle event page from an empty page list', () => {
    const table = troopsTable([troopRow(1, [])]);
    const result = patchComplexFields('troops', table, { '1': { pages: [{ span: 0, condition: { turnValid: true, turnA: 1, turnB: 0 }, __commands: [{ code: 230, indent: 0, parameters: [30] }] }] } });
    expect(result.blockers).toEqual([]);
    const page = pagesOf(table)[0];
    expect(page.__class).toBe('RPG::Troop::Page');
    expect((page.ivars?.['@condition'] as JsonGraph).ivars?.['@turn_valid']).toBe(true);
    expect(((page.ivars?.['@list'] as JsonGraph).items?.[0] as JsonGraph).ivars?.['@parameters']).toEqual({ __class: 'Array', items: [30] });
  });
  it('removes the middle battle page and preserves the third page command graph across repeat saves', () => {
    const table = troopsTable([troopRow(1, [troopPage(0, [0]), troopPage(1, [121]), troopPage(2, [230, 0])])]);
    const original = clone(pagesOf(table)[2]);
    const rows = { '1': { pages: [{ span: 0, __sourcePageIndex: 0, __pageOrigin: clone(pagesOf(table)[0]) }, { span: 2, __sourcePageIndex: 2, __pageOrigin: original }] } };
    expect(patchComplexFields('troops', table, rows).blockers).toEqual([]);
    expect(pagesOf(table)).toHaveLength(2);
    expect(marshalEqual(pagesOf(table)[1], original)).toBe(true);
    expect(patchComplexFields('troops', table, rows).blockers).toEqual([]);
    expect(marshalEqual(pagesOf(table)[1], original)).toBe(true);
  });

  it('BLOCKS a page count change without mutating', () => {
    const table = troopsTable([troopRow(1, [troopPage(0, [355])])]);
    const before = clone((table.items as JsonGraph[])[1].ivars?.['@pages']);
    const rows = { '1': { id: '1', pages: [{ span: 0 }, { span: 1 }] } };
    const result = patchComplexFields('troops', table, rows);
    expect(result.blockers).toEqual(['troops.1.pages']);
    expect(marshalEqual((table.items as JsonGraph[])[1].ivars?.['@pages'] as JsonGraph, before as JsonGraph)).toBe(true);
  });

  it('BLOCKS a non-integer span without mutating', () => {
    const table = troopsTable([troopRow(1, [troopPage(0, [355])])]);
    const before = clone((table.items as JsonGraph[])[1].ivars?.['@pages']);
    const rows = { '1': { id: '1', pages: [{ span: 1.5 }] } };
    const result = patchComplexFields('troops', table, rows);
    expect(result.blockers).toEqual(['troops.1.pages']);
    expect(marshalEqual((table.items as JsonGraph[])[1].ivars?.['@pages'] as JsonGraph, before as JsonGraph)).toBe(true);
  });
});
