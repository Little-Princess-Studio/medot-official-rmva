import { beforeEach, describe, expect, it, vi } from 'vitest';
import { unwrapInvoke } from './testing/unwrapInvoke';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  exists: vi.fn().mockResolvedValue(true),
  readFile: vi.fn(async (path: string) => new TextEncoder().encode(path))
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: tauriMocks.invoke
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: tauriMocks.exists,
  readFile: tauriMocks.readFile
}));

import { exportRmvaProject } from './exporter';
import { RMVA_DATABASE_FILES, type ImportedRmvaMap } from './importer';
import { buildMapGraph } from './mapExport';
import { importMapInfosGraph } from './mapInfos';

function makeMap(mapId: string): ImportedRmvaMap {
  const imported: ImportedRmvaMap['imported'] = {
    width: 4,
    height: 4,
    tilesetId: 1,
    layers: [],
    events: [],
    _rmvaOpaque: { '@display_name': 'Test Map', '@scroll_type': 0 }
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
    entries: [[1, {
      __class: 'RPG::MapInfo',
      ivars: {
        '@name': 'Test Map',
        '@parent_id': 0,
        '@order': 1,
        '@expanded': false,
        '@scroll_x': 0,
        '@scroll_y': 0
      }
    }]]
  }, '/source/Data/MapInfos.rvdata2');
}

function tableGraph(tableId: string, id: number, ivars: Record<string, unknown> = {}) {
  if (tableId === 'system') {
    return { __class: 'RPG::System', ivars };
  }
  const classNames: Record<string, string> = {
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
    common_events: 'RPG::CommonEvent'
  };
  return {
    __class: 'Array',
    items: [null, { __class: classNames[tableId], ivars: { '@id': id, ...ivars } }]
  };
}

function makeDatabase() {
  const rawTables = new Map<string, unknown>();
  const rows: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const file of RMVA_DATABASE_FILES) {
    rawTables.set(file.tableId, tableGraph(file.tableId, 1));
    rows[file.tableId] = {};
  }
  return { sourceDir: '/source', rawTables, rows };
}

describe('exportRmvaProject', () => {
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

  it('commits every map, MapInfos, and database graph in one native batch', async () => {
    const { invoke } = await import('@tauri-apps/api/core');
    await exportRmvaProject([makeMap('1'), makeMap('2')], makeMapInfos(), '/out', makeDatabase());
    const calls = (invoke as ReturnType<typeof vi.fn>).mock.calls;
    const dumpCalls = calls.filter((call) => call[0] === 'template_export_batch');
    expect(dumpCalls).toHaveLength(1);
    expect(dumpCalls[0]?.[1]).toMatchObject({
      templateId: 'rmva',
      method: 'dump_rvdata2_serialize',
      allowedRoot: '/out'
    });
    expect(dumpCalls[0]?.[1].files).toHaveLength(16);
    expect(dumpCalls[0]?.[1].files[0]).toMatchObject({
      path: '/out/Data/Map001.rvdata2',
      payload: { jsonGraph: expect.any(Object) }
    });
  });

  it('verifies all 13 database files and removes their unsupported placeholders', async () => {
    const result = await exportRmvaProject([makeMap('1')], makeMapInfos(), '/out', makeDatabase());

    expect(result.filesExpected).toBe(15);
    expect(result.filesWritten).toBe(15);
    expect(result.filesCompared).toBe(15);
    expect(result.fileResults).toHaveLength(15);
    expect(result.fileResults[0]).toMatchObject({
      kind: 'map',
      written: true,
      compared: true,
      marshalEqual: true
    });
    expect(result.fileResults.filter((file) => file.kind === 'database')).toHaveLength(13);
    expect(result.fileResults.filter((file) => file.kind === 'database').every((file) => file.marshalEqual)).toBe(true);
    expect(result.fileResults.filter((file) => file.kind === 'database').map((file) => file.outputPath)).toEqual(
      RMVA_DATABASE_FILES.map((file) => `/out/${file.path}`)
    );
    expect(result.fileResults).toContainEqual(expect.objectContaining({
      outputPath: '/out/Data/CommonEvents.rvdata2',
      kind: 'database',
      marshalEqual: true
    }));
    expect(result.unsupportedFields).toEqual([]);
    expect(result.fileResults[1]).toMatchObject({
      kind: 'mapInfos',
      written: true,
      compared: true,
      marshalEqual: true
    });
    expect(result.unsupportedFields).not.toContain('Data/MapInfos.rvdata2');
    expect(result.roundTripEqual).toBe(true);
  });

  it('compares an edited scalar against the intended patched graph', async () => {
    const database = makeDatabase();
    database.rawTables.set('actors', tableGraph('actors', 1, { '@name': 'Before' }));
    database.rows.actors = { '1': { id: '1', name: 'After' } };

    const result = await exportRmvaProject([makeMap('1')], makeMapInfos(), '/out', database);
    const actors = result.fileResults.find((file) => file.outputPath.endsWith('/Actors.rvdata2'));

    expect(actors).toMatchObject({ kind: 'database', marshalEqual: true });
    expect(result.mappedFields).toContain('actors.1.name');
    expect(result.roundTripEqual).toBe(true);
  });

  it('reports a structural complex-field blocker as dropped and fails fidelity', async () => {
    const database = makeDatabase();
    database.rawTables.set('classes', tableGraph('classes', 2, {
      '@params': {
        __class: 'Table',
        ivars: {
          '@xsize': 2,
          '@ysize': 3,
          '@zsize': 1,
          '@data': { __class: 'Array', items: [1, 2, 3, 4, 5, 6] }
        }
      }
    }));
    database.rows.classes = {
      '2': { id: '2', params: { xsize: 2, ysize: 4, zsize: 1, data: [1, 2, 3, 4, 5, 6, 7, 8] } }
    };

    const result = await exportRmvaProject([makeMap('1')], makeMapInfos(), '/out', database);

    expect(result.droppedFields).toEqual(['classes.2.params']);
    expect(result.roundTripEqual).toBe(false);
  });
});
