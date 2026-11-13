import { beforeEach, describe, expect, it, vi } from 'vitest';
import { unwrapInvoke } from './testing/unwrapInvoke';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  exists: vi.fn().mockResolvedValue(true),
  readFile: vi.fn(async (path: string) => new TextEncoder().encode(path))
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: tauriMocks.invoke }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: tauriMocks.exists,
  readFile: tauriMocks.readFile
}));

import { commandListToFlow, flowToCommandList } from './database/eventConvert';
import { RICH_COALESCERS } from './database/eventCoalesce';
import { STRUCTURAL_COALESCERS } from './database/eventStructural';
import { exportEventCommands, importEventCommands, type RmvaEventCommand } from './eventCommands';
import { exportRmvaProject, type FidelityResult } from './exporter';
import { RMVA_DATABASE_FILES, type ImportedRmvaMap } from './importer';
import { buildMapGraph } from './mapExport';
import { importMapInfosGraph } from './mapInfos';
import { mapRmvaTable, type RmvaTableId } from './mapper';
import { marshalEqual } from './marshalEqual';

type JsonObject = Record<string, unknown>;

const TABLE_CLASSES: Record<RmvaTableId, string> = {
  actors: 'RPG::Actor',
  classes: 'RPG::Class',
  skills: 'RPG::Skill',
  items: 'RPG::Item',
  weapons: 'RPG::Weapon',
  armors: 'RPG::Armor',
  enemies: 'RPG::Enemy',
  troops: 'RPG::Troop',
  states: 'RPG::State',
  animations: 'RPG::Animation',
  tilesets: 'RPG::Tileset',
  common_events: 'RPG::CommonEvent',
  system: 'RPG::System'
};

function rubyArray(items: unknown[]): JsonObject {
  return { __class: 'Array', items };
}

function rubyObject(className: string, ivars: JsonObject): JsonObject {
  return { __class: className, ivars };
}

function tableGraph(tableId: RmvaTableId, ivars: JsonObject = {}): JsonObject {
  const row = rubyObject(TABLE_CLASSES[tableId], { '@id': 1, ...ivars });
  return tableId === 'system' ? row : rubyArray([null, row]);
}

function tableData(data: number[]): JsonObject {
  return rubyObject('Table', {
    '@xsize': data.length,
    '@ysize': 1,
    '@zsize': 1,
    '@data': rubyArray(data)
  });
}

function feature(dataId: number): JsonObject {
  return rubyObject('RPG::BaseItem::Feature', { '@code': 11, '@data_id': dataId, '@value': 1 });
}

function damage(formula: string): JsonObject {
  return rubyObject('RPG::UsableItem::Damage', {
    '@type': 1,
    '@element_id': 2,
    '@formula': formula,
    '@variance': 10,
    '@critical': false
  });
}

function effect(value: number): JsonObject {
  return rubyObject('RPG::UsableItem::Effect', {
    '@code': 21,
    '@data_id': 2,
    '@value1': value,
    '@value2': 0
  });
}

function makeMap(mapId = '1'): ImportedRmvaMap {
  const imported: ImportedRmvaMap['imported'] = {
    width: 2,
    height: 2,
    tilesetId: 1,
    layers: [],
    events: [],
    _rmvaOpaque: { '@display_name': 'Coverage Map', '@scroll_type': 0 }
  };
  return {
    mapId,
    fileName: `Map${mapId.padStart(3, '0')}.rvdata2`,
    sourcePath: `/source/Data/Map${mapId.padStart(3, '0')}.rvdata2`,
    source: buildMapGraph(imported),
    imported,
    eventPages: []
  };
}

function makeMapInfos() {
  return importMapInfosGraph({
    __class: 'Hash',
    entries: [[1, rubyObject('RPG::MapInfo', {
      '@name': 'Coverage Map',
      '@parent_id': 0,
      '@order': 1,
      '@expanded': false,
      '@scroll_x': 0,
      '@scroll_y': 0
    })]]
  }, '/source/Data/MapInfos.rvdata2');
}

function makeDatabase(overrides: ReadonlyMap<RmvaTableId, JsonObject> = new Map()) {
  const rawTables = new Map<string, unknown>();
  const rows: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const file of RMVA_DATABASE_FILES) {
    rawTables.set(file.tableId, overrides.get(file.tableId) ?? tableGraph(file.tableId));
    rows[file.tableId] = {};
  }
  return { sourceDir: '/source', rawTables, rows };
}

function databaseFile(result: FidelityResult, tableId: RmvaTableId) {
  const file = RMVA_DATABASE_FILES.find((candidate) => candidate.tableId === tableId);
  if (file === undefined) throw new Error(`Missing RMVA database file for ${tableId}`);
  return result.fileResults.find((candidate) => candidate.outputPath === `/out/${file.path}`);
}

type ComplexCase = {
  readonly tableId: RmvaTableId;
  readonly graph: JsonObject;
  readonly editedRow: Record<string, unknown>;
  readonly fields: readonly string[];
};

const COMPLEX_CASES: readonly ComplexCase[] = [
  { tableId: 'actors', graph: tableGraph('actors', { '@features': rubyArray([feature(1)]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }] }, fields: ['features'] },
  { tableId: 'classes', graph: tableGraph('classes', { '@features': rubyArray([feature(1)]), '@learnings': rubyArray([rubyObject('RPG::Class::Learning', { '@level': 2, '@skill_id': 3, '@note': 'old' })]), '@params': tableData([1, 2]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }], learnings: [{ level: 3, skillId: 4, note: 'new' }], params: { xsize: 2, ysize: 1, zsize: 1, data: [1, 9] } }, fields: ['features', 'learnings', 'params'] },
  { tableId: 'skills', graph: tableGraph('skills', { '@features': rubyArray([feature(1)]), '@damage': damage('a.atk'), '@effects': rubyArray([effect(0.5)]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }], damage: { type: 1, elementId: 2, formula: 'a.mat', variance: 10, critical: false }, effects: [{ code: 21, dataId: 2, value1: 1, value2: 0 }] }, fields: ['features', 'damage', 'effects'] },
  { tableId: 'items', graph: tableGraph('items', { '@features': rubyArray([feature(1)]), '@damage': damage('1'), '@effects': rubyArray([effect(0.5)]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }], damage: { type: 1, elementId: 2, formula: '2', variance: 10, critical: false }, effects: [{ code: 21, dataId: 2, value1: 1, value2: 0 }] }, fields: ['features', 'damage', 'effects'] },
  { tableId: 'weapons', graph: tableGraph('weapons', { '@features': rubyArray([feature(1)]), '@params': rubyArray([1, 2]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }], params: [1, 9] }, fields: ['features', 'params'] },
  { tableId: 'armors', graph: tableGraph('armors', { '@features': rubyArray([feature(1)]), '@params': rubyArray([1, 2]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }], params: [1, 9] }, fields: ['features', 'params'] },
  { tableId: 'enemies', graph: tableGraph('enemies', { '@features': rubyArray([feature(1)]), '@params': rubyArray([1, 2]), '@drop_items': rubyArray([rubyObject('RPG::Enemy::DropItem', { '@kind': 1, '@data_id': 2, '@denominator': 3 })]), '@actions': rubyArray([rubyObject('RPG::Enemy::Action', { '@skill_id': 1, '@condition_type': 0, '@condition_param1': 0, '@condition_param2': 0, '@rating': 5 })]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }], params: [1, 9], dropItems: [{ kind: 1, dataId: 4, denominator: 3 }], actions: [{ skillId: 2, conditionType: 0, conditionParam1: 0, conditionParam2: 0, rating: 5 }] }, fields: ['features', 'params', 'dropItems', 'actions'] },
  { tableId: 'states', graph: tableGraph('states', { '@features': rubyArray([feature(1)]) }), editedRow: { features: [{ code: 11, dataId: 2, value: 1 }] }, fields: ['features'] },
  { tableId: 'troops', graph: tableGraph('troops', { '@members': rubyArray([rubyObject('RPG::Troop::Member', { '@enemy_id': 1, '@x': 10, '@y': 20, '@hidden': false })]), '@pages': rubyArray([rubyObject('RPG::Troop::Page', { '@span': 0, '@condition': rubyObject('RPG::Troop::Page::Condition', {}), '@list': rubyArray([]) })]) }), editedRow: { members: [{ enemyId: 2, x: 10, y: 20, hidden: false }], pages: [{ span: 1, condition: {}, list: [] }] }, fields: ['members', 'pages'] },
  { tableId: 'tilesets', graph: tableGraph('tilesets', { '@flags': tableData([1, 2]) }), editedRow: { flags: { xsize: 2, ysize: 1, zsize: 1, data: [1, 9] } }, fields: ['flags'] },
  { tableId: 'system', graph: tableGraph('system', { '@elements': rubyArray([null, 'Physical']), '@skill_types': rubyArray([null, 'Magic']), '@weapon_types': rubyArray([null, 'Sword']), '@armor_types': rubyArray([null, 'Shield']), '@switches': rubyArray([null, 'Start']), '@variables': rubyArray([null, 'Score']), '@sounds': rubyArray([rubyObject('RPG::SE', { '@name': 'Old', '@volume': 80, '@pitch': 100 })]), '@party_members': rubyArray([1]), '@test_battlers': rubyArray([rubyObject('RPG::System::TestBattler', { '@actor_id': 1, '@level': 2, '@equips': rubyArray([0, 0]) })]) }), editedRow: { elements: ['Fire'], skillTypes: ['Technique'], weaponTypes: ['Axe'], armorTypes: ['Mail'], switches: ['Ready'], variables: ['Points'], sounds: [{ name: 'New', volume: 90, pitch: 100 }], partyMembers: [2, 3], testBattlers: [{ actorId: 2, level: 3, equips: [1, 0] }] }, fields: ['elements', 'skillTypes', 'weaponTypes', 'armorTypes', 'switches', 'variables', 'sounds', 'partyMembers', 'testBattlers'] },
  { tableId: 'animations', graph: tableGraph('animations', { '@timings': rubyArray([rubyObject('RPG::Animation::Timing', { '@frame': 0, '@se': rubyObject('RPG::SE', { '@name': 'Old', '@volume': 80, '@pitch': 100 }), '@flash_scope': 1, '@flash_color': rubyObject('Color', { '@red': 1, '@green': 2, '@blue': 3, '@alpha': 4 }), '@flash_duration': 5 })]), '@frames': rubyArray([rubyObject('RPG::Animation::Frame', { '@cell_max': 1, '@cell_data': rubyObject('Table', { '@xsize': 1, '@ysize': 8, '@zsize': 1, '@dim': 2, '@data': rubyArray([0, 0, 0, 100, 0, 0, 255, 0]) }) })]) }), editedRow: { timings: [{ frame: 1, se: { name: 'New', volume: 90, pitch: 100 }, flashScope: 2, flashColor: { red: 4, green: 3, blue: 2, alpha: 1 }, flashDuration: 6 }], frames: [{ cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, dim: 2, data: [1, 2, 3, 90, 4, 5, 200, 1] } }] }, fields: ['timings', 'frames'] }
];

describe('RMVA commercial-delivery coverage matrix', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const writtenGraphs = new Map<string, unknown>();
    tauriMocks.invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      ({ command: command, args: args } = unwrapInvoke(command, args));
      if (command === 'template_export_batch') {
        const files = args['files'];
        if (!Array.isArray(files)) throw new Error('Expected RMVA export files');
        for (const file of files) {
          if (typeof file !== 'object' || file === null) throw new Error('Expected RMVA export file');
          const entry = file as { readonly path?: unknown; readonly payload?: unknown };
          const payload = entry.payload;
          if (typeof payload !== 'object' || payload === null) throw new Error('Expected RMVA export payload');
          writtenGraphs.set(String(entry.path), (payload as { readonly jsonGraph?: unknown }).jsonGraph);
        }
        return undefined;
      }
      if (command === 'parse_rvdata2') return writtenGraphs.get(String(args['path']));
      throw new Error(`Unexpected Tauri command: ${command}`);
    });
  });

  it.each(RMVA_DATABASE_FILES)('round-trips database table $tableId Marshal-equal', async ({ tableId }) => {
    const result = await exportRmvaProject([makeMap()], makeMapInfos(), '/out', makeDatabase());
    expect(databaseFile(result, tableId)?.marshalEqual, `${tableId} marshalEqual`).toBe(true);
  });

  it('round-trips an exported map Marshal-equal', async () => {
    const result = await exportRmvaProject([makeMap()], makeMapInfos(), '/out', makeDatabase());
    expect(result.fileResults.find((file) => file.kind === 'map')?.marshalEqual).toBe(true);
  });

  it('round-trips a registry-derived unknown event code through rmva.command', () => {
    const unknownCode = Array.from({ length: 10_000 }, (_value, code) => code + 1).find((code) => {
      const command: RmvaEventCommand = { code, indent: 0, parameters: ['opaque'] };
      const tree = [{ command, children: [] }];
      return RICH_COALESCERS.every((coalescer) => coalescer.match(tree, 0) === null)
        && STRUCTURAL_COALESCERS.every((coalescer) => coalescer.matchStructural(tree, 0) === null);
    });
    if (unknownCode === undefined) throw new Error('Could not derive an unregistered RMVA event code');
    const sourceGraph = exportEventCommands([{ code: unknownCode, indent: 0, parameters: ['opaque'] }]);
    const source = importEventCommands(sourceGraph);
    const flow = commandListToFlow(source);
    expect(flow.nodes).toContainEqual(expect.objectContaining({ type: 'rmva.command' }));
    expect(marshalEqual(rubyArray(sourceGraph), rubyArray(exportEventCommands(flowToCommandList(flow))))).toBe(true);
  });

  it.each(COMPLEX_CASES)('writes every declared complex field for $tableId', async ({ tableId, graph, editedRow, fields }) => {
    const database = makeDatabase(new Map([[tableId, graph]]));
    database.rows[tableId] = { '1': { id: '1', ...editedRow } };
    const result = await exportRmvaProject([makeMap()], makeMapInfos(), '/out', database);
    const mappedRow = mapRmvaTable(tableId, graph).rows['1'];
    expect(databaseFile(result, tableId)?.marshalEqual, `${tableId} marshalEqual`).toBe(true);
    expect(result.droppedFields, `${tableId} blockers`).toEqual([]);
    for (const field of fields) {
      if (tableId === 'animations' && Array.isArray(editedRow[field])) {
        const actual = mappedRow?.[field];
        const values = Array.isArray(actual) ? actual.map(entry => {
          if (!entry || typeof entry !== 'object') return entry;
          const { __animationOrigin: _origin, ...fields } = entry;
          return fields;
        }) : actual;
        expect(values, `${tableId}.${field} writeback`).toEqual(editedRow[field]);
      } else expect(mappedRow?.[field], `${tableId}.${field} writeback`).toEqual(editedRow[field]);
    }
  });

  it('preserves an injected unknown database ivar and remains Marshal-equal', async () => {
    const opaquePath = 'actors.1.@medot_unknown';
    const actors = tableGraph('actors', { '@medot_unknown': 'opaque-invented-value' });
    const result = await exportRmvaProject(
      [makeMap()],
      makeMapInfos(),
      '/out',
      makeDatabase(new Map([['actors', actors]]))
    );
    expect(result.preservedOpaqueFields).toContain(opaquePath);
    expect(databaseFile(result, 'actors')?.marshalEqual, 'actors unknown ivar round-trip').toBe(true);
  });
});
