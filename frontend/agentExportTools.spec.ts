import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolInvocationContext } from '@core/agent/ToolRegistry';
import { getProjectEventService, clearEventService } from '@core/services/EventFileService';
import { registerPluginProjectTemplate, unregisterPluginProjectTemplate } from '@core/services/projectTemplate';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { createRmvaExportTools } from './agentExportTools';
import { commonCommandDraft, commonCommands, databaseCommandOrigins, isCommandList, isCommandRecord } from './database/eventDatabaseDrafts';
import { commandListToEventDefinition } from './database/eventConvert';
import { newEventPage } from './database/eventPage';
import { importRmvaMapGraph, RMVA_DATABASE_FILES } from './importer';
import { buildMapGraph } from './mapExport';
import { buildMapInfosGraph } from './mapInfos';
import { initializeRmvaProject, type PreparedRmvaProject } from './projectWorkflow';

const ipc = vi.hoisted(() => ({ invoke: vi.fn() }));
const preparation = vi.hoisted(() => ({ alter: undefined as ((prepared: PreparedRmvaProject) => void) | undefined }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: ipc.invoke }));
vi.mock('./projectWorkflow', async (importOriginal) => {
  const workflow = await importOriginal<typeof import('./projectWorkflow')>();
  return { ...workflow, async prepareRmvaProject(...args: Parameters<typeof workflow.prepareRmvaProject>) {
    const prepared = await workflow.prepareRmvaProject(...args);
    preparation.alter?.(prepared);
    return prepared;
  } };
});
vi.mock('@tauri-apps/plugin-fs', async () => {
  const { promises: fs } = await import('node:fs');
  return {
    exists: async (path: string) => { try { await fs.stat(path); return true; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; } },
    mkdir: fs.mkdir,
    readFile: async (path: string) => new Uint8Array(await fs.readFile(path)),
    readTextFile: async (path: string) => fs.readFile(path, 'utf8'),
    readDir: async (path: string) => (await fs.readdir(path, { withFileTypes: true })).map(entry => ({ name: entry.name, isFile: entry.isFile(), isDirectory: entry.isDirectory() })),
    lstat: async (path: string) => {
      const info = await fs.lstat(path);
      return { isSymlink: info.isSymbolicLink(), isDirectory: info.isDirectory() };
    }
  };
});

const run = promisify(execFile);
const localBinary = resolve(__dirname, '../backend/target/debug', process.platform === 'win32' ? 'rmva-fixtures.exe' : 'rmva-fixtures');
const native = process.env.RMVA_FIXTURES_BIN || (existsSync(localBinary) ? localBinary : undefined);
const authorized: ToolInvocationContext = { authorization: { materialWrites: true, projectSave: true, source: 'workspaceDefault' },
  nativeAuthority: { token: 'fixture', projectPath: '', conversationId: 'c', taskId: 't', attemptId: 'a', compositionGeneration: 1 } };
const ruby = (__class: string, ivars: Record<string, unknown>) => ({ __class, ivars });
const list = (items: unknown[]) => ({ __class: 'Array', items });
const commandFixture = (commonText: string, troopText: string) => {
  const commands = (text: string) => list([
    ruby('RPG::EventCommand', { '@code': 101, '@indent': 0, '@parameters': list(['Face', 1, 0, 2]) }),
    ruby('RPG::EventCommand', { '@code': 401, '@indent': 0, '@parameters': list([text, 44]), '@foreign_ivar': 'retained command' }),
    ruby('RPG::EventCommand', { '@code': 0, '@indent': 0, '@parameters': list([]) })
  ]);
  return {
    'CommonEvents.rvdata2': list([null, ruby('RPG::CommonEvent', { '@id': 1, '@name': 'Intro', '@trigger': 0, '@switch_id': 1,
      '@list_alias': { ...commands(commonText), __id: 40 }, '@list': { __ref: 40 } })]),
    'Troops.rvdata2': list([null, ruby('RPG::Troop', { '@id': 1, '@name': 'Battle', '@members': list([]), '@pages': list([
      ruby('RPG::Troop::Page', { '@span': 0, '@condition': ruby('RPG::Troop::Page::Condition', { '@turn_valid': false }),
        '@list': commands(troopText), '@foreign_ivar': 'retained page' })
    ]) })])
  };
};
let temporary: string;
let serial: number;
let rejectBatch: boolean;
let alterReadback: string | undefined;

async function fixtureCommand(command: string, input: unknown): Promise<unknown> {
  const path = command === 'serialize-json' ? join(temporary, `graph${serial++}.json`) : String(input);
  if (command === 'serialize-json') await fs.writeFile(path, JSON.stringify(input));
  if (native) {
    const { stdout } = await run(native, [command, path], { windowsHide: true, timeout: 10_000, maxBuffer: 8 * 1024 * 1024 });
    return JSON.parse(stdout);
  }
  return command === 'serialize-json' ? [...await fs.readFile(path)] : JSON.parse(await fs.readFile(path, 'utf8'));
}

beforeEach(async () => {
  setActivePinia(createPinia());
  temporary = await fs.mkdtemp(join(tmpdir(), 'medot-rmva-agent-export-'));
  serial = 0;
  rejectBatch = false;
  alterReadback = undefined;
  preparation.alter = undefined;
  registerPluginProjectTemplate({ id: 'rmva', name: 'RMVA fixture', description: 'RMVA fixture', capabilities: { transactionalSave: true }, scaffold: async () => useProjectStore().project });
  ipc.invoke.mockReset().mockImplementation(async (command: string, args: Record<string, unknown>) => {
    if (command === 'agent_authority_check') return;
    if (command === 'safe_write_file') {
      const path = String(args.path);
      await fs.mkdir(dirname(path), { recursive: true });
      await fs.writeFile(path, new Uint8Array(args.contents as number[]));
      return;
    }
    if (command === 'template_invoke') {
      const params = args.params as Record<string, unknown>;
      if (args.method === 'serialize_rvdata2_bytes') return fixtureCommand('serialize-json', params.jsonGraph);
      if (args.method === 'parse_rvdata2') {
        if (params.path === alterReadback) return ruby('RPG::Actor', {});
        return fixtureCommand('parse-json', params.path);
      }
    }
    if (command === 'agent_scoped_export') {
      expect(args.authority).toEqual({ ...authorized.nativeAuthority, projectPath: useProjectStore().project.projectPath });
      if (!args.request || typeof args.request !== 'object') throw new Error('Expected scoped export request');
      const request = Object.fromEntries(Object.entries(args.request));
      if (rejectBatch) throw new Error('injected batch failure');
      expect(request.templateId).toBe('rmva');
      expect(request.method).toBe('dump_rvdata2_serialize');
      const files = request.files as { path: string; payload: { jsonGraph: unknown } }[];
      // Only the desktop IPC transport is simulated. The production exporter
      // builds the payload and parses the emitted bytes through the bridge.
      const staged = await Promise.all(files.map(async file => ({ ...file,
        bytes: new Uint8Array(await fixtureCommand('serialize-json', file.payload.jsonGraph) as number[]) })));
      for (const file of staged) await fs.writeFile(file.path, file.bytes);
      return;
    }
    throw new Error(`Unexpected IPC ${command} ${JSON.stringify(args)}`);
  });
});

afterEach(async () => {
  clearEventService();
  unregisterPluginProjectTemplate('rmva');
  await fs.rm(temporary, { recursive: true, force: true });
});

async function setup(graphs: Record<string, unknown> = {}) {
  const projectPath = join(temporary, 'Project');
  const store = useProjectStore();
  store.project = { templateId: 'rmva', projectPath, maps: {}, assetConfig: {
    dataDir: join(projectPath, 'data', 'maps'), tilesetsDir: '', pluginsDir: '', globalTileSize: 32
  } };
  const map = buildMapGraph({ width: 2, height: 2, tilesetId: 1, events: [],
    layers: ['z0', 'z1', 'z2', 'shadow'].map(name => ({ name, data: [[0, 0], [0, 0]] })), _rmvaOpaque: { '@unknown_map': 'retained' } });
  const system = ruby('RPG::System', { '@start_map_id': 1,
    ...Object.fromEntries(['elements', 'skill_types', 'weapon_types', 'armor_types', 'switches', 'variables'].map(name => [`@${name}`, list([null])])),
    '@sounds': list([]), '@party_members': list([]), '@test_battlers': list([])
  });
  await initializeRmvaProject(store.project, {
    ...Object.fromEntries(RMVA_DATABASE_FILES.map(file => [file.path.slice(5), file.tableId === 'system' ? system : list([])])),
    'Actors.rvdata2': list([null, ruby('RPG::Actor', { '@id': 1, '@name': 'Original', '@features': list([]), '@foreign_ivar': 'opaque' })]),
    'Map001.rvdata2': map,
    'MapInfos.rvdata2': buildMapInfosGraph({ '1': { name: 'Origin', parentId: 0, order: 1, expanded: false, scrollX: 0, scrollY: 0, _rmvaOpaque: {} } }),
    Event: ruby('RPG::Event', { '@id': 0, '@name': 'Seed', '@x': 0, '@y': 0, '@pages': list([newEventPage()]) }),
    ...graphs
  });
  await useDatabaseStore().loadDatabase(projectPath);
  const outputDir = join(temporary, 'Export').replace(/\\/g, '/');
  await fs.mkdir(join(outputDir, 'Data'), { recursive: true });
  const [preflight, exportTool] = createRmvaExportTools(projectPath);
  const context = { ...authorized, nativeAuthority: authorized.nativeAuthority && { ...authorized.nativeAuthority, projectPath } };
  const inspect = async () => await preflight.invoke({ outputDir }) as { status: string; revision: string; droppedFields: string[] };
  const write = (expectedRevision: string) => exportTool.invoke({ outputDir, expectedRevision }, context);
  const batchCalls = () => ipc.invoke.mock.calls.filter(([command]) => command === 'agent_scoped_export');
  return { store, preflight, exportTool, context, inspect, write, batchCalls, outputDir, projectPath };
}

describe(`RMVA agent export ownership (${native ? 'native Marshal' : 'filesystem IPC'})`, () => {
  it('exports unsaved database and event drafts and reports actual file fidelity', async () => {
    const { store, inspect, write, batchCalls, outputDir, projectPath, context } = await setup();
    const first = await inspect();
    expect(first).toMatchObject({ status: 'ready', nativeSerializationVerified: false, retainedOpaqueFields: ['actors.1.@foreign_ivar'] });
    useDatabaseStore().setRow('actors', '1', { id: '1', name: 'Unsaved name' });
    const next = await inspect();
    expect(next.revision).not.toBe(first.revision);
    const events = getProjectEventService(projectPath, 'rmva');
    store.project.maps['1'].events['draft-event'] = { eventId: 'draft-event', x: 1, y: 1, triggerType: 'Action' };
    const commands = (x: number) => [{ code: 203, indent: 0, parameters: [0, 0, x, 1, 0] }, { code: 0, indent: 0, parameters: [] }];
    await events.saveEventData('draft-event', commandListToEventDefinition('draft-event', 'Draft', commands(0)));
    const beforeEventEdit = await inspect();
    await events.saveEventData('draft-event', commandListToEventDefinition('draft-event', 'Draft', commands(1)));
    await expect(write(beforeEventEdit.revision)).rejects.toThrow('revision changed');
    const current = await inspect();
    expect(current).toMatchObject({ status: 'ready' });
    expect(batchCalls()).toHaveLength(0);
    const result = await write(current.revision);
    expect(result).toMatchObject({ ok: true, status: 'exported', revision: current.revision,
      fidelity: { roundTripEqual: true, filesExpected: 15, filesWritten: 15, filesCompared: 15,
        preservedOpaqueFields: expect.arrayContaining(['actors.1.@foreign_ivar']) } });
    expect(batchCalls()).toHaveLength(1);
    expect(ipc.invoke).toHaveBeenCalledWith('agent_scoped_export', expect.objectContaining({ authority: context.nativeAuthority,
      request: expect.objectContaining({ projectRoot: projectPath }) }));
    const actors = await fixtureCommand('parse-json', join(outputDir, 'Data', 'Actors.rvdata2'));
    expect(actors).toMatchObject({ items: [null, { ivars: { '@name': 'Unsaved name', '@foreign_ivar': 'opaque' } }] });
    const map = await fixtureCommand('parse-json', join(outputDir, 'Data', 'Map001.rvdata2')) as Record<string, unknown>;
    expect(importRmvaMapGraph('Map001.rvdata2', map).imported.events[0]).toMatchObject({ x: 1, y: 1,
      _rmvaEvent: { ivars: { '@pages': { items: [{ ivars: { '@list': { items: [
        { ivars: { '@code': 203, '@parameters': { items: [0, 0, 1, 1, 0] } } }, { ivars: { '@code': 0 } }
      ] } } }] } } } });
    expect(await fixtureCommand('parse-json', join(projectPath, 'RMProject', 'Data', 'Actors.rvdata2'))).toMatchObject({ items: [null, { ivars: { '@name': 'Original' } }] });
  }, 30_000);

  it('reports actual unsupported and dropped fields with no batch write', async () => {
    const { inspect, write, batchCalls } = await setup();
    useDatabaseStore().setRow('actors', '1', { id: '1', customDraftField: 'cannot export' });
    useDatabaseStore().setRow('custom', '1', { id: '1', note: 'cannot export' });
    const report = await inspect();
    expect(report).toMatchObject({ status: 'blocked', droppedFields: ['actors.1.customDraftField'], unsupportedFields: ['custom'] });
    await expect(write(report.revision)).resolves.toMatchObject({ ok: false, status: 'blocked' });
    expect(batchCalls()).toHaveLength(0);
  }, 30_000);

  it('preflights owned command DTOs and exports the exact edited native lists', async () => {
    const seed = commandFixture('Original intro', 'Original battle');
    const { inspect, write, batchCalls, outputDir, projectPath } = await setup(seed);
    const db = useDatabaseStore();
    const common = db.getRow('common_events', '1');
    const troop = db.getRow('troops', '1');
    if (!common || !troop) throw new Error('Missing database rows');
    const commands = commonCommands(common.list);
    const pages: unknown = troop.pages;
    const page: unknown = Array.isArray(pages) ? pages[0] : undefined;
    if (!commands || !isCommandRecord(page) || !isCommandList(page.__commands)) throw new Error('Missing command drafts');
    const edit = (original: typeof commands, text: string) => original.map(command =>
      command.code === 401 ? { ...command, parameters: [text, command.parameters[1]] } : command);
    db.setRow('common_events', '1', { ...common, list: commonCommandDraft(edit(commands, 'Edited intro')) });
    db.setRow('troops', '1', { ...troop, pages: [{ ...page, __commands: edit(page.__commands, 'Edited battle') }] });
    const report = await inspect();
    expect(report).toMatchObject({ status: 'ready', droppedFields: [], unsupportedFields: [] });

    const items = (value: unknown): unknown[] => {
      if (!isCommandRecord(value) || !Array.isArray(value.items)) throw new Error('Missing fixture array');
      return value.items;
    };
    const ivars = (value: unknown) => {
      if (!isCommandRecord(value) || !isCommandRecord(value.ivars)) throw new Error('Missing fixture ivars');
      return value.ivars;
    };
    preparation.alter = ({ state }) => {
      const commonGraph = state.graphs['CommonEvents.rvdata2'];
      const commonList = databaseCommandOrigins(commonGraph)(ivars(items(commonGraph)[1])['@list']);
      items(commonList).splice(1, 1);
      const troopGraph = state.graphs['Troops.rvdata2'];
      delete ivars(items(ivars(items(troopGraph)[1])['@pages'])[0])['@foreign_ivar'];
    };
    expect(await inspect()).toMatchObject({ status: 'blocked', droppedFields: ['common_events.1.list', 'troops.1.pages'] });
    await expect(write(report.revision)).resolves.toMatchObject({ ok: false, status: 'blocked' });
    expect(batchCalls()).toHaveLength(0);
    preparation.alter = undefined;

    await expect(write(report.revision)).resolves.toMatchObject({ ok: true, fidelity: { roundTripEqual: true } });
    for (const [file, graph] of Object.entries(commandFixture('Edited intro', 'Edited battle'))) {
      const exported = await fs.readFile(join(outputDir, 'Data', file));
      const source = await fs.readFile(join(projectPath, 'RMProject', 'Data', file));
      if (native) {
        expect([...exported], file).toEqual(await fixtureCommand('serialize-json', graph));
        expect([...source], file).toEqual(await fixtureCommand('serialize-json', seed[file as keyof typeof seed]));
      }
    }
  }, 30_000);

  it('rejects native root aliases, missing authorization, and stale project bindings', async () => {
    const { store, preflight, exportTool, inspect, batchCalls, outputDir, projectPath, context } = await setup();
    const { revision } = await inspect();
    const nativeRoot = join(projectPath, 'RMProject');
    await expect(preflight.invoke({ outputDir: nativeRoot })).rejects.toThrow('native RMVA project');
    await expect(preflight.invoke({ outputDir: `${outputDir}/../Project/RMProject` })).rejects.toThrow('path traversal');
    const alias = join(temporary, 'alias');
    await fs.symlink(nativeRoot, alias, process.platform === 'win32' ? 'junction' : 'dir');
    await expect(preflight.invoke({ outputDir: alias })).rejects.toThrow('not an alias');
    await expect(exportTool.invoke({ outputDir, expectedRevision: revision })).rejects.toThrow('authorization');
    await expect(exportTool.invoke({ outputDir, expectedRevision: revision }, { ...context, isCurrentProject: () => false })).rejects.toThrow('no longer current');
    store.project = { ...store.project };
    await expect(preflight.invoke({ outputDir })).rejects.toThrow('no longer current');
    expect(batchCalls()).toHaveLength(0);
  }, 30_000);

  it('propagates batch failure and reports verification failure without success', async () => {
    const { inspect, write, outputDir } = await setup();
    const { revision } = await inspect();
    rejectBatch = true;
    await expect(write(revision)).rejects.toThrow('injected batch failure');
    expect(await fs.readdir(join(outputDir, 'Data'))).toEqual([]);
    rejectBatch = false;
    alterReadback = `${outputDir}/Data/Actors.rvdata2`;
    await expect(write(revision)).resolves.toMatchObject({ ok: false, status: 'failed', fidelity: { roundTripEqual: false, filesCompared: 15 } });
  }, 30_000);
});
