import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ProjectSaveContext } from '@core/plugins/core/projectHooks';
import { commandListToEventDefinition } from './database/eventConvert';
import { importRmvaMapGraph } from './importer';
import { readRmvaMapPropertiesFromGraph } from './mapProperties';
import { patchComplexFields } from './database/dbComplexExport';
import { marshalEqual } from './marshalEqual';

const native = vi.hoisted(() => ({
  invoke: null as null | ((command: string, value?: unknown) => Promise<unknown>),
  write: null as null | ((path: string, contents: string | Uint8Array) => Promise<void>)
}));
vi.mock('./rtpResolver', () => ({
  setupRmvaRtp: async () => null,
  validateRmvaRtpPath: async (path: string) => ({ valid: Boolean(path.trim()), rtpPath: path.trim(), reason: 'empty' }),
  isSelfContainedRmvaProject: async () => false
}));

vi.mock('@tauri-apps/plugin-fs', async () => {
  const { promises: fs } = await import('node:fs');
  return {
    exists: async (path: string) => { try { await fs.stat(path); return true; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; } },
    mkdir: fs.mkdir,
    readFile: async (path: string) => new Uint8Array(await fs.readFile(path)),
    readTextFile: async (path: string) => fs.readFile(path, 'utf8'),
    readDir: async (path: string) => (await fs.readdir(path, { withFileTypes: true })).map((entry) => ({ name: entry.name, isDirectory: entry.isDirectory(), isFile: entry.isFile(), isSymlink: entry.isSymbolicLink() }))
  };
});
vi.mock('@core/services/persistence', () => ({ safeWriteFile: async (path: string, contents: string | Uint8Array) => {
  if (!native.write) throw new Error('Native fixture setup did not initialize');
  await native.write(path, contents);
} }));
vi.mock('./templateBridge', () => ({
  createRmvaSeed: async () => native.invoke?.('seed-json'),
  readRmvaDefaultProject: async () => {
    // Keep this portable workflow regression independent of a licensed local
    // installation; the real installed-template path is covered separately.
    const seed = await native.invoke?.('seed-json') as Record<string, unknown>;
    const files: Record<string, number[]> = {};
    for (const [name, graph] of Object.entries(seed)) {
      if (name.endsWith('.rvdata2')) files[name] = await native.invoke?.('serialize-json', graph) as number[];
    }
    return { installationPath: '/fixture/VX Ace', files };
  },
  parseRvdata2: async (path: string) => native.invoke?.('parse-json', path),
  serializeRvdata2Bytes: async (graph: unknown) => new Uint8Array(await native.invoke?.('serialize-json', graph) as number[]),
  dumpRvdata2Batch: async (files: readonly { path: string; jsonGraph: unknown }[]) => {
    for (const file of files) await native.write?.(file.path, new Uint8Array(await native.invoke?.('serialize-json', file.jsonGraph) as number[]));
  }
}));

import { scaffoldRmva } from './scaffold';
import { collectRmvaSaveFiles, prepareRmvaProject, rmvaRunTargets, readRmvaState } from './projectWorkflow';
import { exportRmvaProject } from './exporter';
import { importMapInfosGraph } from './mapInfos';
import { RMVA_DATABASE_FILES } from './importer';

const run = promisify(execFile);
const backend = resolve(__dirname, '../backend');
let temporary = '';
let serial = 0;
const entries = async (directory: string): Promise<ProjectSaveContext['databaseEntries']> => (await fs.readdir(directory)).filter((name) => name.endsWith('.json')).map((name) => join(directory, name)).reduce(async (previous, path) => [...await previous, { path, contents: await fs.readFile(path, 'utf8') }], Promise.resolve([] as { path: string; contents: string }[]));

describe('RMVA workflow with real native serialization and filesystem', () => {
  beforeAll(async () => {
    temporary = await fs.mkdtemp(join(tmpdir(), 'medot-rmva-workflow-'));
    native.write = async (path, contents) => { await fs.mkdir(dirname(path), { recursive: true }); await fs.writeFile(path, contents); };
    native.invoke = async (command, value) => {
      const args = [command];
      if (command === 'serialize-json') {
        const path = join(temporary, `graph-${serial++}.json`);
        await fs.writeFile(path, JSON.stringify(value));
        args.push(path);
      } else if (typeof value === 'string') args.push(value);
      const executable = process.env.RMVA_FIXTURES_BIN;
      const result = await run(executable ?? 'cargo', executable ? args : ['run', '--quiet', '--manifest-path', join(backend, 'Cargo.toml'), '--bin', 'rmva-fixtures', '--', ...args], { env: process.env, windowsHide: true, timeout: 120_000, maxBuffer: 32 * 1024 * 1024 });
      return JSON.parse(result.stdout);
    };
  }, 120_000);

  afterAll(async () => { if (temporary) await fs.rm(temporary, { recursive: true, force: true }); });

  it.each(RMVA_DATABASE_FILES)('preserves native $tableId database through Marshal save and reopen', async ({ path }) => {
    const seed = await native.invoke?.('seed-json') as Record<string, unknown>;
    const name = path.slice(5);
    const original = seed[name];
    const file = join(temporary, name);
    await native.write?.(file, new Uint8Array(await native.invoke?.('serialize-json', original) as number[]));
    const parsed = await native.invoke?.('parse-json', file);
    expect(marshalEqual(original, parsed)).toBe(true);
  });

  it('serializes newly created animation frames and timings as real RGSS objects', async () => {
    const graph = { __class: 'Array', items: [null, { __class: 'RPG::Animation', ivars: { '@id': 1, '@frames': { __class: 'Array', items: [] }, '@timings': { __class: 'Array', items: [] } } }] };
    const row = { id: '1', frames: [{ cellMax: 1, cellData: { xsize: 1, ysize: 8, zsize: 1, data: [0, 10, -20, 100, 0, 0, 255, 1] } }], timings: [{ frame: 0, se: { name: 'Bell', volume: 80, pitch: 100 }, flashScope: 1, flashColor: { red: 255, green: 64, blue: 32, alpha: 128 }, flashDuration: 5 }] };
    expect(patchComplexFields('animations', graph, { '1': row }).blockers).toEqual([]);
    const file = join(temporary, 'Animations.rvdata2');
    await native.write?.(file, new Uint8Array(await native.invoke?.('serialize-json', graph) as number[]));
    const parsed = await native.invoke?.('parse-json', file);
    expect(parsed).toMatchObject({ items: [null, { ivars: { '@frames': { items: [{ __class: 'RPG::Animation::Frame', ivars: { '@cell_max': 1, '@cell_data': { __class: 'Table', ivars: { '@xsize': 1, '@ysize': 8 } } } }] }, '@timings': { items: [{ __class: 'RPG::Animation::Timing', ivars: { '@frame': 0, '@se': { __class: 'RPG::SE', ivars: { '@name': 'Bell' } }, '@flash_color': { __class: 'Color' } } }] } } }] });
  });

  it('saves a resized test party with actor levels and equipment in native System data', async () => {
    const seed = await native.invoke?.('seed-json') as Record<string, unknown>;
    const graph = seed['System.rvdata2'];
    expect(patchComplexFields('system', graph, { '1': { id: '1', testBattlers: [{ actorId: 1, level: 12, equips: [1,2,0,0,0] }, { actorId: 2, level: 8, equips: [0,0,0,0,0] }] } }).blockers).toEqual([]);
    const file = join(temporary, 'TestSystem.rvdata2');
    await native.write?.(file, new Uint8Array(await native.invoke?.('serialize-json', graph) as number[]));
    expect(await native.invoke?.('parse-json', file)).toMatchObject({ ivars: { '@test_battlers': { items: [{ __class: 'RPG::System::TestBattler', ivars: { '@actor_id': 1, '@level': 12, '@equips': { items: [1,2,0,0,0] } } }, { ivars: { '@actor_id': 2, '@level': 8 } }] } } });
  });

  it('creates imports saves reopens and exports native graphs without a session source dependency', async () => {
    const root = join(temporary, 'new');
    const project = await scaffoldRmva(root);
    expect(Object.keys(project.maps)).toEqual(['1']);
    await expect(collectRmvaSaveFiles({ project, databaseEntries: await entries(join(root, 'data', 'database')), eventEntries: await entries(join(root, 'data', 'events')) })).resolves.toEqual([
      expect.objectContaining({ path: expect.stringContaining('state.json') })
    ]);
    expect((await rmvaRunTargets(project, true))[0].unavailableReason).toContain('Game.exe');
    const before = await fs.readFile(join(root, 'RMProject', 'Data', 'Map001.rvdata2'));
    expect([...before.subarray(0, 2)]).toEqual([4, 8]);
    const map = project.maps['1'];
    map.layers[0].data[0][0] = 100001;
    map.layers[3].data[0][0] = (63 << 8) | 5;
    map.formatData = { ...map.formatData, rmvaProperties: { ...readRmvaMapPropertiesFromGraph((await readRmvaState(root)).state.graphs['Map001.rvdata2']), displayName: 'Native region', scrollType: 3, disableDashing: true, encounterStep: 12, encounters: [{ troopId: 1, weight: 20, regionSet: [63], sourceIndex: -1 }], parallaxName: 'Sky', parallaxLoopX: true, parallaxSx: -2 } };
    map.events['new-event'] = { eventId: 'new-event', x: 2, y: 3, triggerType: 'Action' };
    Object.assign(map.events['new-event'], { nativeEventId: 4 });
    project.maps['folder/map_001'] = { ...JSON.parse(JSON.stringify(map)), formatData: undefined, events: {} };
    const definition = commandListToEventDefinition('new-event', 'Native event', [{ code: 203, indent: 0, parameters: [4, 0, 1, 2, 0] }, { code: 0, indent: 0, parameters: [] }]);
    const context: ProjectSaveContext = { project, databaseEntries: await entries(join(root, 'data', 'database')), eventEntries: [...await entries(join(root, 'data', 'events')), { path: join(root, 'data', 'events', 'new-event.event.json'), contents: JSON.stringify(definition) }] };
    const plan = await collectRmvaSaveFiles(context);
    for (const file of plan) await native.write?.(file.path, file.contents);
    const parsed = await native.invoke?.('parse-json', join(root, 'RMProject', 'Data', 'Map001.rvdata2')) as Record<string, unknown>;
    const imported = importRmvaMapGraph('Map001.rvdata2', parsed);
    expect(imported.imported.layers[0].data[0][0]).toBe(100001);
    expect(imported.imported.layers[3].data[0][0]).toBe((63 << 8) | 5);
    expect(readRmvaMapPropertiesFromGraph(parsed)).toMatchObject({ displayName: 'Native region', scrollType: 3, disableDashing: true, encounterStep: 12, encounters: [{ troopId: 1, weight: 20, regionSet: [63] }], parallaxName: 'Sky', parallaxLoopX: true, parallaxSx: -2 });
    expect(imported.imported.events[0]).toMatchObject({ eventId: '4', x: 2, y: 3 });
    expect(imported.eventPages[0][0]).toMatchObject({ code: 203, parameters: [4, 0, 1, 2, 0] });
    const reopened = await prepareRmvaProject({ ...context, project: JSON.parse(JSON.stringify(project)) });
    expect(reopened.maps.map((entry) => entry.fileName)).toEqual(['Map001.rvdata2', 'Map002.rvdata2']);
    map.events['new-event'].triggerType = 'Auto';
    for (const file of await collectRmvaSaveFiles(context)) await native.write?.(file.path, file.contents);
    const triggered = await native.invoke?.('parse-json', join(root, 'RMProject', 'Data', 'Map001.rvdata2')) as Record<string, unknown>;
    expect(importRmvaMapGraph('Map001.rvdata2', triggered).imported.events[0]).toMatchObject({ triggerType: 'Auto' });
    // Export edited and newly created maps before those changes have native source files.
    project.maps['unsaved-map'] = { ...JSON.parse(JSON.stringify(map)), formatData: undefined, events: {} };
    const edited = await prepareRmvaProject(context);
    const result = await exportRmvaProject(edited.maps, importMapInfosGraph(edited.state.graphs['MapInfos.rvdata2']), join(temporary, 'actual-export'), {
      sourceDir: edited.nativeRoot,
      rawTables: new Map(RMVA_DATABASE_FILES.map((file) => [file.tableId, edited.state.graphs[file.path.slice(5)]])),
      rows: edited.database,
      extraGraphs: { 'Scripts.rvdata2': edited.state.graphs['Scripts.rvdata2'] }
    });
    expect(result.roundTripEqual).toBe(true);
    // Export conversion uses the same persisted state and actual native serializer.
    for (const map of reopened.maps) {
      const bytes = await native.invoke?.('serialize-json', reopened.state.graphs[map.fileName]) as number[];
      const output = join(temporary, 'export', 'Data', map.fileName);
      await native.write?.(output, new Uint8Array(bytes));
      expect(importRmvaMapGraph(map.fileName, await native.invoke?.('parse-json', output) as Record<string, unknown>).imported.width).toBe(map.imported.width);
    }
    // Import reads a complete, separate source copy and preserves every byte.
    const copied = await scaffoldRmva(join(temporary, 'imported'), { backendEngineId: null, source: { id: 'import', path: join(root, 'RMProject') } });
    expect(Object.keys(copied.maps)).toHaveLength(2);
    expect(await fs.readFile(join(copied.projectPath, 'RMProject', 'Data', 'Map001.rvdata2'))).toEqual(await fs.readFile(join(root, 'RMProject', 'Data', 'Map001.rvdata2')));
    expect(await fs.readFile(join(root, 'RMProject', 'Data', 'Map001.rvdata2'))).not.toEqual(before);
  }, 120_000);

});
