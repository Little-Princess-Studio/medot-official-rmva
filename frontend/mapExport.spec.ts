import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportRmvaMap } from './mapExport';
import { importRmvaMap, type JsonGraph } from './mapImport';
import { marshalEqual } from './marshalEqual';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: tauriMocks.invoke
}));

interface RubyObjectNode extends JsonGraph {
  __class: string;
  ivars: Record<string, unknown>;
}

interface RubyArrayNode extends JsonGraph {
  __class: 'Array';
  items: unknown[];
}

let nextRubyId = 1;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRubyObject(value: unknown): value is RubyObjectNode {
  return isRecord(value) && typeof value.__class === 'string' && isRecord(value.ivars);
}

function isRubyArray(value: unknown): value is RubyArrayNode {
  return isRecord(value) && value.__class === 'Array' && Array.isArray(value.items);
}

function rubyObject(className: string, ivars: Record<string, unknown>): JsonGraph {
  const value = {
    __class: className,
    __id: nextRubyId,
    ivars
  };
  nextRubyId += 1;
  return value;
}

function rubyArray(items: unknown[]): JsonGraph {
  const value = {
    __class: 'Array',
    __id: nextRubyId,
    items
  };
  nextRubyId += 1;
  return value;
}

function rubyHash(entries: [unknown, unknown][]): JsonGraph {
  const value = {
    __class: 'Hash',
    __id: nextRubyId,
    entries
  };
  nextRubyId += 1;
  return value;
}

function tableData(width: number, height: number, depth: number): number[] {
  return Array.from({ length: width * height * depth }, () => 0);
}

function setTableCell(data: number[], width: number, height: number, x: number, y: number, z: number, value: number): void {
  data[x + y * width + z * width * height] = value;
}

function goldenMapGraph(): JsonGraph {
  nextRubyId = 1;
  const width = 4;
  const height = 4;
  const data = tableData(width, height, 4);
  setTableCell(data, width, height, 0, 0, 0, 100);
  setTableCell(data, width, height, 1, 1, 1, 200);
  setTableCell(data, width, height, 2, 2, 3, 1);

  const commandList = rubyArray([
    rubyObject('RPG::EventCommand', { '@code': 355, '@indent': 0, '@parameters': rubyArray(["puts 'hello'"]) }),
    rubyObject('RPG::EventCommand', { '@code': 655, '@indent': 0, '@parameters': rubyArray(["puts 'world'"]) }),
    rubyObject('RPG::EventCommand', { '@code': 401, '@indent': 0, '@parameters': rubyArray(['text line']) }),
    rubyObject('RPG::EventCommand', { '@code': 0, '@indent': 0, '@parameters': rubyArray([]) })
  ]);
  const page = rubyObject('RPG::Event::Page', { '@trigger': 0, '@list': commandList });
  const event = rubyObject('RPG::Event', {
    '@id': 1,
    '@name': 'Synthetic Script Event',
    '@x': 2,
    '@y': 1,
    '@pages': rubyArray([page])
  });

  return rubyObject('RPG::Map', {
    '@display_name': '',
    '@tileset_id': 1,
    '@width': width,
    '@height': height,
    '@scroll_type': 0,
    '@data': rubyObject('Table', {
      '@xsize': width,
      '@ysize': height,
      '@zsize': 4,
      '@data': rubyArray(data)
    }),
    '@events': rubyHash([[1, event]])
  });
}

// Single-file writes now go through the batch command so staging/rollback stay
// in the editor, so the graph sits inside `files[0]`.
function capturedDumpGraph(): JsonGraph {
  const call = tauriMocks.invoke.mock.calls[0];
  if (call === undefined) throw new Error('Expected template_export_batch to be invoked');
  const args = call[1];
  if (!isRecord(args)) throw new Error('Expected template_export_batch args to be a record');
  const files = args.files;
  if (!Array.isArray(files) || files.length !== 1) {
    throw new Error('Expected exactly one staged export file');
  }
  const entry = files[0];
  if (!isRecord(entry)) throw new Error('Expected the export file to be a record');
  const payload = entry.payload;
  if (!isRecord(payload)) throw new Error('Expected the export file payload to be a record');
  const graph = payload.jsonGraph;
  if (!isRecord(graph)) throw new Error('Expected template_export_batch jsonGraph to be a record');
  return graph;
}

function graphTableItems(graph: JsonGraph): number[] {
  if (!isRubyObject(graph)) throw new Error('Expected graph root to be a Ruby object');
  const table = graph.ivars['@data'];
  if (!isRubyObject(table)) throw new Error('Expected map @data to be a Table object');
  const data = table.ivars['@data'];
  if (!isRubyArray(data)) throw new Error('Expected table @data to be an Array node');

  return data.items.map((item) => {
    if (typeof item !== 'number') throw new Error('Expected table item to be a number');
    return item;
  });
}

describe('exportRmvaMap', () => {
  beforeEach(() => {
    tauriMocks.invoke.mockReset();
    tauriMocks.invoke.mockResolvedValue(undefined);
  });

  it('round-trips an imported RPG::Map graph with marshal equality', async () => {
    const sourceGraph = goldenMapGraph();
    const imported = importRmvaMap(sourceGraph);

    await exportRmvaMap(imported, '001', 'Data/Map001.rvdata2', 'Data');

    const exportedGraph = capturedDumpGraph();
    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_export_batch', {
      templateId: 'rmva',
      method: 'dump_rvdata2_serialize',
      files: [{ path: 'Data/Map001.rvdata2', payload: { jsonGraph: exportedGraph } }],
      allowedRoot: 'Data'
    });
    expect(marshalEqual(exportedGraph, sourceGraph)).toBe(true);
  });

  it('exports an edited z0 tile while leaving every other table cell unchanged', async () => {
    const sourceGraph = goldenMapGraph();
    const imported = importRmvaMap(sourceGraph);
    const z0 = imported.layers.find((layer) => layer.name === 'z0');
    const firstRow = z0?.data[0];
    if (firstRow === undefined) throw new Error('Expected z0 first row to exist');
    firstRow[0] = 999;

    await exportRmvaMap(imported, '001', 'Data/Map001.rvdata2', 'Data');

    const exportedItems = graphTableItems(capturedDumpGraph());
    const originalItems = graphTableItems(sourceGraph);
    const changedIndexes = exportedItems.flatMap((value, index) => (value === originalItems[index] ? [] : [index]));

    expect(changedIndexes).toEqual([0]);
    expect(originalItems[0]).toBe(100);
    expect(exportedItems[0]).toBe(999);
  });
  it('round-trips region IDs in the fourth plane without losing shadow or reserved bits', async () => {
    const source = goldenMapGraph();
    const imported = importRmvaMap(source);
    const shadow = imported.layers.find(layer => layer.name === 'shadow');
    if (!shadow) throw new Error('Missing fourth plane');
    shadow.data[1][2] = (63 << 8) | 0x40 | 5;
    await exportRmvaMap(imported, '001', 'Data/Map001.rvdata2', 'Data');
    const exported = capturedDumpGraph();
    expect(graphTableItems(exported)[3 * 16 + 1 * 4 + 2]).toBe((63 << 8) | 0x40 | 5);
    expect(importRmvaMap(exported).layers[3].data[1][2]).toBe((63 << 8) | 0x40 | 5);
  });
});
