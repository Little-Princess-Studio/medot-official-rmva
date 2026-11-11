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
import type { ImportedRmvaMap } from './importer';
import {
  buildMapInfosGraph,
  importMapInfosGraph,
  importRmvaMapInfos,
  type ImportedRmvaMapInfos
} from './mapInfos';
import { marshalDiff, marshalEqual } from './marshalEqual';

function mapInfo(name: string, opaque: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    __class: 'RPG::MapInfo',
    ivars: {
      ...opaque,
      '@name': name,
      '@parent_id': 0,
      '@order': 1,
      '@expanded': false,
      '@scroll_x': 2,
      '@scroll_y': 3
    }
  };
}

function mapInfosGraph(): Record<string, unknown> {
  return {
    __class: 'Hash',
    entries: [
      [1, mapInfo('Synthetic Start', { '@future_flag': { __symbol: 'kept' } })],
      [7, mapInfo('Synthetic Branch')]
    ]
  };
}

function importedMapInfos(): ImportedRmvaMapInfos {
  const source = mapInfosGraph();
  return importMapInfosGraph(source, '/source/Data/MapInfos.rvdata2');
}

function importedMap(): ImportedRmvaMap {
  const imported: ImportedRmvaMap['imported'] = {
    width: 1,
    height: 1,
    tilesetId: 1,
    layers: [],
    events: [],
    _rmvaOpaque: {}
  };
  return {
    mapId: '1',
    fileName: 'Map001.rvdata2',
    sourcePath: '/source/Data/Map001.rvdata2',
    source: {
      __class: 'RPG::Map',
      ivars: {
        '@width': 1,
        '@height': 1,
        '@tileset_id': 1,
        '@data': { __class: 'Table', ivars: { '@xsize': 1, '@ysize': 1, '@zsize': 4, '@data': { __class: 'Array', items: [0, 0, 0, 0] } } },
        '@events': { __class: 'Hash', entries: [] }
      }
    },
    imported,
    eventPages: []
  };
}

describe('MapInfos import and export', () => {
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
      if (command === 'parse_rvdata2') {
        const path = String(args['path']);
        return writtenGraphs.get(path) ?? mapInfosGraph();
      }
      throw new Error(`Unexpected Tauri command: ${command}`);
    });
  });

  it('parses numeric Hash keys into camelCase map info fields', () => {
    const imported = importMapInfosGraph(mapInfosGraph(), '/project/Data/MapInfos.rvdata2');

    expect(Object.keys(imported.entries)).toEqual(['1', '7']);
    expect(imported.entries['1']).toMatchObject({
      name: 'Synthetic Start',
      parentId: 0,
      order: 1,
      expanded: false,
      scrollX: 2,
      scrollY: 3
    });
  });

  it('reads Data/MapInfos.rvdata2 through the native parser', async () => {
    const imported = await importRmvaMapInfos('/project');

    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_invoke', {
      templateId: 'rmva',
      method: 'parse_rvdata2',
      params: { path: '/project/Data/MapInfos.rvdata2' }
    });
    expect(imported.entries['7'].name).toBe('Synthetic Branch');
  });

  it('round-trips an unchanged synthetic MapInfos graph and preserves unknown ivars', () => {
    const imported = importedMapInfos();

    const rebuilt = buildMapInfosGraph(imported.entries);

    expect(marshalEqual(imported.source, rebuilt)).toBe(true);
    expect(imported.entries['1']._rmvaOpaque).toEqual({ '@future_flag': { __symbol: 'kept' } });
    expect(rebuilt['entries']).toEqual(expect.arrayContaining([
      [1, expect.objectContaining({
        ivars: expect.objectContaining({ '@future_flag': { __symbol: 'kept' } })
      })]
    ]));
  });

  it('reports only the renamed map info name ivar', () => {
    const imported = importedMapInfos();
    imported.entries['7'].name = 'Renamed Branch';

    expect(marshalDiff(imported.source, buildMapInfosGraph(imported.entries))).toEqual(['[7].@name']);
  });

  it('exports and verifies MapInfos as a real fidelity target', async () => {
    const result = await exportRmvaProject([importedMap()], importedMapInfos(), '/out', {
      sourceDir: '/source',
      rawTables: new Map(),
      rows: {}
    });
    const mapInfosResult = result.fileResults.find((file) => file.kind === 'mapInfos');

    expect(result.unsupportedFields).not.toContain('Data/MapInfos.rvdata2');
    expect(mapInfosResult).toMatchObject({
      kind: 'mapInfos',
      written: true,
      compared: true,
      marshalEqual: true
    });
  });
});
