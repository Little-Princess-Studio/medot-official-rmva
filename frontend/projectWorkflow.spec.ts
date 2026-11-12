import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameProject } from '@core/store/useProjectStore';
import type { ProjectSaveContext } from '@core/plugins/core/projectHooks';
import { buildMapGraph } from './mapExport';
import { buildMapInfosGraph } from './mapInfos';
import { RMVA_DATABASE_FILES } from './importer';
import { commandListToEventDefinition } from './database/eventConvert';

const mocks = vi.hoisted(() => ({
  disk: new Map<string, Uint8Array>(), graphs: new Map<string, unknown>(), serialize: vi.fn(), seed: vi.fn(), write: vi.fn(),
  saveHook: vi.fn(), runProvider: vi.fn()
}));
const pathKey = (path: string): string => path.replace(/\\/g, '/');
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: vi.fn(async (path: string) => mocks.disk.has(path.replace(/\\/g, '/'))),
  readFile: vi.fn(async (path: string) => {
    const bytes = mocks.disk.get(path.replace(/\\/g, '/'));
    if (!bytes) throw new Error(`Missing ${path}`);
    return bytes;
  }),
  readDir: vi.fn(async (path: string) => [...mocks.disk.keys()].filter((key) => key.startsWith(path.replace(/\\/g, '/') + '/') && !key.slice(path.length + 1).includes('/')).map((key) => ({ name: key.split('/').pop(), isFile: true }))),
  mkdir: vi.fn()
}));
vi.mock('@core/services/persistence', () => ({ safeWriteFile: mocks.write }));
vi.mock('@core/plugins/core/projectHooks', () => ({ registerProjectSaveHook: mocks.saveHook }));
vi.mock('@core/services/projectRun', () => ({ registerProjectRunProvider: mocks.runProvider }));
vi.mock('./rmvaProjectRoot', () => ({ resolveRmvaProjectRoot: async (root: string) => `${root}/RMProject` }));
vi.mock('./templateBridge', () => ({
  createRmvaSeed: mocks.seed,
  parseRvdata2: vi.fn(async (path: string) => structuredClone(mocks.graphs.get(path.replace(/\\/g, '/')))),
  serializeRvdata2Bytes: mocks.serialize
}));

import { collectRmvaSaveFiles, hashRmvaBytes, initializeRmvaProject, prepareRmvaProject, registerRmvaProjectWorkflow, rmvaRunTargets, type RmvaProjectState } from './projectWorkflow';

const encode = (value: unknown): Uint8Array => new TextEncoder().encode(JSON.stringify(value));
const object = (__class: string, ivars: Record<string, unknown>): Record<string, unknown> => ({ __class, ivars });
const list = (items: unknown[]): Record<string, unknown> => ({ __class: 'Array', items });
function defaults(): Record<string, Record<string, unknown>> {
  const map = buildMapGraph({ width: 2, height: 2, tilesetId: 1, layers: ['z0', 'z1', 'z2', 'shadow'].map((name) => ({ name, data: [[0, 0], [0, 0]] })), events: [], _rmvaOpaque: { '@note': 'opaque survives' } });
  return {
    ...Object.fromEntries(RMVA_DATABASE_FILES.map((file) => [file.path.slice(5), file.tableId === 'system' ? object('RPG::System', { '@game_title': 'Seed' }) : list([])])),
    'Map001.rvdata2': map,
    'MapInfos.rvdata2': buildMapInfosGraph({ '1': { name: 'First', parentId: 0, order: 1, expanded: false, scrollX: 0, scrollY: 0, _rmvaOpaque: { '@custom': 'keep' } } }),
    Event: object('RPG::Event', { '@id': 0, '@name': 'New', '@x': 0, '@y': 0, '@pages': list([object('RPG::Event::Page', { '@trigger': 0, '@list': list([object('RPG::EventCommand', { '@code': 0, '@indent': 0, '@parameters': list([]) })]) })]) })
  };
}
function project(): GameProject {
  return { templateId: 'rmva', projectPath: '/project', assetConfig: { dataDir: '/project/data/maps', tilesetsDir: '/project/RMProject/Graphics', pluginsDir: '/project/Plugins', globalTileSize: 32 }, maps: {} };
}
function snapshot(project: GameProject): ProjectSaveContext {
  return { project, databaseEntries: [], eventEntries: [] };
}
async function seedProject(): Promise<GameProject> {
  const value = project();
  await initializeRmvaProject(value, defaults());
  return value;
}
function apply(files: readonly { path: string; contents: string | Uint8Array }[]): void {
  for (const file of files) mocks.disk.set(pathKey(file.path), typeof file.contents === 'string' ? new TextEncoder().encode(file.contents) : file.contents);
}
const state = (): RmvaProjectState => JSON.parse(new TextDecoder().decode(mocks.disk.get('/project/.medot/rmva/state.json')));

describe('persisted RMVA project workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks(); mocks.disk.clear(); mocks.graphs.clear();
    mocks.seed.mockResolvedValue(defaults());
    mocks.serialize.mockImplementation(async (graph: unknown) => encode(graph));
    mocks.write.mockImplementation(async (path: string, contents: string | Uint8Array) => {
      const bytes = typeof contents === 'string' ? new TextEncoder().encode(contents) : contents;
      mocks.disk.set(pathKey(path), bytes);
      if (path.endsWith('.rvdata2')) mocks.graphs.set(pathKey(path), JSON.parse(new TextDecoder().decode(bytes)));
    });
  });

  it('creates native data and editable documents with durable graph and hash baselines', async () => {
    const value = await seedProject();
    expect(value.maps['1'].formatData).toEqual({ rmvaMapId: 1 });
    expect(mocks.disk.has('/project/data/maps/1.map.json')).toBe(true);
    expect(mocks.disk.has('/project/data/database/actors.json')).toBe(true);
    expect(mocks.disk.has('/project/editor_project.json')).toBe(false);
    expect(Object.keys(state().hashes)).toHaveLength(15);
    expect(mocks.disk.has('/project/RMProject/Game.exe')).toBe(false);
  });

  it('saves current tiles and database snapshots then reopens without any session importer', async () => {
    const value = await seedProject();
    value.maps['1'].layers[0].data[0][0] = 100001;
    const context = { ...snapshot(value), databaseEntries: [{ path: '/project/data/database/system.json', contents: JSON.stringify({ '1': { gameTitle: 'Changed' } }) }] };
    const before = state().hashes['Map001.rvdata2'];
    const files = await collectRmvaSaveFiles(context);
    expect(files.find((file) => file.path.endsWith('Map001.rvdata2'))?.expectedHash).toBe(before);
    expect(mocks.write).toHaveBeenCalledTimes(30);
    apply(files);
    const reopened = JSON.parse(JSON.stringify(value)) as GameProject;
    const next = await prepareRmvaProject(snapshot(reopened));
    expect(next.maps[0].imported.layers[0].data[0][0]).toBe(100001);
    expect(next.state.graphs['System.rvdata2'].ivars).toMatchObject({ '@game_title': 'Changed' });
    expect(next.state.graphs['Map001.rvdata2'].ivars).toMatchObject({ '@note': 'opaque survives' });
  });

  it('keeps numeric native identity and opaque metadata when an imported map is renamed', async () => {
    const value = await seedProject();
    value.maps['folder/renamed'] = value.maps['1']; delete value.maps['1'];
    const prepared = await prepareRmvaProject(snapshot(value));
    expect(prepared.maps[0].fileName).toBe('Map001.rvdata2');
    expect(prepared.maps[0].imported._rmvaOpaque['@note']).toBe('opaque survives');
    expect(prepared.state.mapIds['folder/renamed']).toBe(1);
  });

  it('allocates stable native IDs for generic nested maps and excludes deleted maps', async () => {
    const value = await seedProject();
    value.maps['folder/map_001'] = { ...structuredClone(value.maps['1']), formatData: undefined };
    delete value.maps['1'];
    const files = await collectRmvaSaveFiles(snapshot(value));
    expect(value.maps['folder/map_001'].formatData).toEqual({ rmvaMapId: 2 });
    expect(files.find((file) => file.path.endsWith('Map002.rvdata2'))?.expectedHash).toBe('missing');
    apply(files);
    expect((state().graphs['MapInfos.rvdata2'].entries as unknown[][]).map((entry) => entry[0])).toEqual([2]);
    expect(mocks.disk.has('/project/RMProject/Data/Map001.rvdata2')).toBe(true);
    mocks.disk.delete('/project/RMProject/Data/Map001.rvdata2');
    expect((await collectRmvaSaveFiles(snapshot(value))).some((file) => file.path.endsWith('Map002.rvdata2'))).toBe(false);
  });

  it('creates moves edits and deletes map events using current raw event definitions', async () => {
    const value = await seedProject();
    value.maps['1'].events['event-uuid'] = { eventId: 'event-uuid', x: 1, y: 1, triggerType: 'Touch' };
    const definition = commandListToEventDefinition('event-uuid', 'New event', []);
    const context = { ...snapshot(value), eventEntries: [{ path: '/project/data/events/event-uuid.event.json', contents: JSON.stringify(definition) }] };
    apply(await collectRmvaSaveFiles(context));
    let prepared = await prepareRmvaProject(context);
    expect(prepared.maps[0].imported.events[0]).toMatchObject({ x: 1, y: 1, eventId: '1' });
    value.maps['1'].events['event-uuid'].x = 0;
    value.maps['1'].events['event-uuid'].triggerType = 'Auto';
    prepared = await prepareRmvaProject(context);
    expect((prepared.maps[0].imported.events[0]._rmvaEvent.ivars as Record<string, unknown>)['@x']).toBe(0);
    expect(JSON.stringify(prepared.maps[0].imported.events[0]._rmvaEvent)).toContain('"@trigger":3');
    delete value.maps['1'].events['event-uuid'];
    prepared = await prepareRmvaProject(context);
    expect(prepared.maps[0].imported.events).toEqual([]);
  });

  it('preserves an unchanged native parallel trigger when the editor groups it as Auto', async () => {
    const seed = defaults();
    const event = structuredClone(seed.Event);
    const ivars = event.ivars as Record<string, unknown>;
    ivars['@id'] = 1;
    const pages = ivars['@pages'] as { items: { ivars: Record<string, unknown> }[] };
    pages.items[0].ivars['@trigger'] = 4;
    const mapIvars = seed['Map001.rvdata2'].ivars as Record<string, unknown>;
    mapIvars['@events'] = { __class: 'Hash', entries: [[1, event]] };
    const value = project();
    await initializeRmvaProject(value, seed);
    const files = await collectRmvaSaveFiles({ ...snapshot(value), eventEntries: [...mocks.disk.entries()]
      .filter(([path]) => path.endsWith('.event.json')).map(([path, contents]) => ({ path, contents })) });
    expect(files.some((file) => file.path.endsWith('Map001.rvdata2'))).toBe(false);
  });

  it('fails before any write for missing event documents conversion errors and serialization failure', async () => {
    const value = await seedProject();
    value.maps['1'].events['new'] = { eventId: 'new', x: 0, y: 0, triggerType: 'Action' };
    const writes = mocks.write.mock.calls.length;
    await expect(collectRmvaSaveFiles(snapshot(value))).rejects.toThrow('Missing RMVA event document');
    const invalid = { metadata: { id: 'new' }, logic: null };
    await expect(collectRmvaSaveFiles({ ...snapshot(value), eventEntries: [{ path: '/project/data/events/new.event.json', contents: JSON.stringify(invalid) }] })).rejects.toThrow();
    delete value.maps['1'].events['new'];
    value.maps['1'].layers[0].data[0][0] = 100001;
    mocks.serialize.mockRejectedValueOnce(new Error('native serialization failed'));
    await expect(collectRmvaSaveFiles(snapshot(value))).rejects.toThrow('native serialization failed');
    expect(mocks.write).toHaveBeenCalledTimes(writes);
  });

  it('keeps unchanged native bytes out of the transaction instead of normalizing Marshal encoding', async () => {
    const value = await seedProject();
    mocks.serialize.mockClear();
    const files = await collectRmvaSaveFiles(snapshot(value));
    expect(files.some((file) => file.path.endsWith('.rvdata2'))).toBe(false);
    expect(mocks.serialize).not.toHaveBeenCalled();
  });

  it('rejects external native edits and missing migration baselines without writes', async () => {
    const value = await seedProject();
    mocks.disk.set('/project/RMProject/Data/Map001.rvdata2', encode('external'));
    await expect(collectRmvaSaveFiles(snapshot(value))).rejects.toThrow('changed outside Medot');
    mocks.disk.delete('/project/.medot/rmva/state.json');
    await expect(collectRmvaSaveFiles(snapshot(value))).rejects.toThrow('Import existing game');
  });

  it('returns native runtime cwd and configured Godot .NET target with actionable availability', async () => {
    const value = await seedProject();
    expect((await rmvaRunTargets(value))[0].unavailableReason).toContain('Game.exe');
    mocks.disk.set('/licensed/Game.exe', new Uint8Array([1]));
    mocks.disk.set('/godot/Godot.exe', new Uint8Array([1]));
    mocks.disk.set('/project/project.godot', new Uint8Array([1]));
    value.settings = { backendEngineId: 'godot-rmva', runtimeExecutables: { 'rmva-native': '/licensed/Game.exe', 'rmva-godot': '/godot/Godot.exe' } };
    const targets = await rmvaRunTargets(value);
    expect(targets[0]).toMatchObject({ executable: '/licensed/Game.exe', workingDirectory: '/project/RMProject' });
    expect(targets[1]).toMatchObject({ executable: '/godot/Godot.exe', args: ['--path', '/project'], workingDirectory: '/project' });
    expect(targets.every((target) => !target.unavailableReason)).toBe(true);
    registerRmvaProjectWorkflow();
    expect(mocks.saveHook).toHaveBeenCalledWith('rmva-support', 'rmva', collectRmvaSaveFiles);
    expect(mocks.runProvider).toHaveBeenCalledWith('rmva-support', 'rmva', rmvaRunTargets);
  });

  it('computes standard SHA-256 baselines', async () => {
    expect(await hashRmvaBytes(new Uint8Array())).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});
