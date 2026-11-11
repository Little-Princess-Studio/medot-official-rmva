import { beforeEach, describe, expect, it, vi } from 'vitest';
import { unwrapInvoke } from './testing/unwrapInvoke';

// T3.3 cases 2 and 5 stay out of this suite deliberately: exporter.spec.ts already
// covers unsupported complex fields, while Rust and App.open.spec.ts cover RecoveryBlocked.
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

import { exportRmvaProject } from './exporter';
import { RMVA_DATABASE_FILES, type ImportedRmvaMap } from './importer';
import { buildMapGraph } from './mapExport';
import { importMapInfosGraph } from './mapInfos';

const mapOutputPath = '/out/Data/Map001.rvdata2';

function makeMap(): ImportedRmvaMap {
  const imported: ImportedRmvaMap['imported'] = {
    width: 4,
    height: 4,
    tilesetId: 1,
    layers: [],
    events: [],
    _rmvaOpaque: { '@display_name': 'Negative Test Map', '@scroll_type': 0 }
  };
  return {
    mapId: '1',
    fileName: 'Map001.rvdata2',
    sourcePath: '/source/Data/Map001.rvdata2',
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
        '@name': 'Negative Test Map',
        '@parent_id': 0,
        '@order': 1,
        '@expanded': false,
        '@scroll_x': 0,
        '@scroll_y': 0
      }
    }]]
  }, '/source/Data/MapInfos.rvdata2');
}

function tableGraph(tableId: string): Record<string, unknown> {
  if (tableId === 'system') return { __class: 'RPG::System', ivars: {} };
  const className = tableId === 'actors' ? 'RPG::Actor' : `RPG::${tableId}`;
  return {
    __class: 'Array',
    items: [null, { __class: className, ivars: { '@id': 1 } }]
  };
}

function makeDatabase() {
  const rawTables = new Map<string, unknown>();
  const rows: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const file of RMVA_DATABASE_FILES) {
    rawTables.set(file.tableId, tableGraph(file.tableId));
    rows[file.tableId] = {};
  }
  return { sourceDir: '/source', rawTables, rows };
}

describe('RMVA export negative paths', () => {
  const writtenGraphs = new Map<string, unknown>();

  beforeEach(() => {
    vi.clearAllMocks();
    writtenGraphs.clear();
    tauriMocks.exists.mockResolvedValue(true);
    tauriMocks.invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      ({ command, args } = unwrapInvoke(command, args));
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
      const path = String(args['path']);
      if (command === 'parse_rvdata2') return writtenGraphs.get(path);
      throw new Error(`Unexpected Tauri command: ${command}`);
    });
  });

  it('rejects when a dump fails partway through a multi-file export', async () => {
    const writeFailure = new Error('Injected MapInfos write failure');
    tauriMocks.invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      ({ command, args } = unwrapInvoke(command, args));
      if (command === 'template_export_batch') throw writeFailure;
      const path = String(args['path']);
      if (command === 'parse_rvdata2') return writtenGraphs.get(path);
      throw new Error(`Unexpected Tauri command: ${command}`);
    });

    await expect(
      exportRmvaProject([makeMap()], makeMapInfos(), '/out', makeDatabase())
    ).rejects.toBe(writeFailure);
    expect(writtenGraphs.size).toBe(0);
    expect(tauriMocks.invoke).not.toHaveBeenCalledWith('template_invoke', expect.objectContaining({ method: 'parse_rvdata2' }));
  });

  it('reports false fidelity when an exported file disappears before verification', async () => {
    tauriMocks.exists.mockImplementation(async (path: string) => path !== mapOutputPath);

    const result = await exportRmvaProject([makeMap()], makeMapInfos(), '/out', makeDatabase());
    const missingMap = result.fileResults.find((file) => file.outputPath === mapOutputPath);

    expect(result.roundTripEqual).toBe(false);
    expect(missingMap).toMatchObject({ written: false, compared: false, marshalEqual: false });
  });

  it('reports the ivar path when exported Marshal data does not round-trip', async () => {
    tauriMocks.invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
      ({ command, args } = unwrapInvoke(command, args));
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
      const path = String(args['path']);
      if (command === 'parse_rvdata2' && path === mapOutputPath) {
        const changedMap = makeMap().imported;
        return buildMapGraph({ ...changedMap, width: changedMap.width + 1 });
      }
      if (command === 'parse_rvdata2') return writtenGraphs.get(path);
      throw new Error(`Unexpected Tauri command: ${command}`);
    });

    const result = await exportRmvaProject([makeMap()], makeMapInfos(), '/out', makeDatabase());
    const mismatchedMap = result.fileResults.find((file) => file.outputPath === mapOutputPath);

    expect(result.roundTripEqual).toBe(false);
    expect(mismatchedMap?.marshalEqual).toBe(false);
    expect(mismatchedMap?.diffSummary).toContain('RPG::Map.@width');
  });
});
