import { invoke } from '@tauri-apps/api/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { isReactive, reactive } from 'vue';
import { importRmvaMap, type JsonGraph } from './mapImport';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: tauriMocks.invoke
}));

let nextRubyId = 1;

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

describe('importRmvaMap', () => {
  it('translates a parsed golden RPG::Map graph to Medot layers and events', async () => {
    const fixturePath = join(__dirname, '__fixtures__', 'Map001.rvdata2');
    const fixtureBytes = readFileSync(fixturePath);
    expect(fixtureBytes.length).toBeGreaterThan(0);
    tauriMocks.invoke.mockResolvedValue(goldenMapGraph());

    const graph = await invoke<JsonGraph>('parse_rvdata2', { path: fixturePath });
    const imported = importRmvaMap(graph);

    expect(tauriMocks.invoke).toHaveBeenCalledWith('parse_rvdata2', { path: fixturePath });
    expect(imported.width).toBe(4);
    expect(imported.height).toBe(4);
    expect(imported.layers.map((layer) => layer.name)).toEqual(['z0', 'z1', 'z2', 'shadow']);
    expect(imported.layers[0]?.data[0]?.[0]).toBe(200004);
    expect(imported.layers[1]?.data[1]?.[1]).toBe(400008);
    expect(imported.layers[3]?.data[2]?.[2]).toBe(1);
    expect(isReactive(reactive(imported.layers[0]?.data))).toBe(false);

    expect(imported.events).toHaveLength(1);
    expect(imported.events[0]).toMatchObject({
      eventId: '1',
      x: 2,
      y: 1,
      triggerType: 'Action'
    });
    expect(imported.events[0]?._rmvaEvent.__class).toBe('RPG::Event');
    expect(imported._rmvaOpaque).toHaveProperty('@scroll_type', 0);
    expect(imported._rmvaOpaque).toHaveProperty('@display_name', '');
    expect(imported._rmvaOpaque).not.toHaveProperty('@data');
  });
});
