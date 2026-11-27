import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toolRegistry } from '@core/agent/ToolRegistry';
import { createDatabaseOwnerTools } from '@core/agent/databaseOwnerTools';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { runProjectOpenHooks, unregisterProjectOpenHook, unregisterProjectSaveHook } from '@core/plugins/core/projectHooks';
import { schemaRegistry } from '@core/schema/SchemaRegistry';
import { clearEventService, getProjectEventService } from '@core/services/EventFileService';
import { saveProjectWithFeedback } from '@core/services/projectSaveFlow';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { createRmvaDatabaseCommandTools } from './agentDatabaseCommandTools';
import { isCommandRecord } from './database/eventDatabaseDrafts';
import { registerRmvaDatabaseCommandSeed } from './database/eventDatabaseSeed';
import { RMVA_DATABASE_FILES } from './importer';
import { buildMapGraph } from './mapExport';
import { initializeRmvaProject, registerRmvaProjectWorkflow } from './projectWorkflow';
import { rmvaSchemas } from './schemas/schemas';

const disk = vi.hoisted(() => ({ files: new Map<string, Uint8Array>(), dirs: new Set<string>() }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => disk.files.has(path) || disk.dirs.has(path),
  readTextFile: async (path: string) => new TextDecoder().decode(disk.files.get(path)),
  readFile: async (path: string) => disk.files.get(path),
  mkdir: async (path: string) => { disk.dirs.add(path); },
  readDir: async (path: string) => [...disk.files.keys()].filter(file => file.startsWith(`${path}/`) && !file.slice(path.length + 1).includes('/'))
    .map(file => ({ isFile: true, name: file.slice(path.length + 1) }))
}));
vi.mock('@tauri-apps/api/core', async original => ({ ...await original<typeof import('@tauri-apps/api/core')>(),
  invoke: async (command: string, args: { path: string; contents: readonly number[]; files: readonly { path: string; contents: readonly number[] }[];
    method: string; params: { jsonGraph: unknown; path: string } }) => {
    switch (command) {
      case 'safe_write_file': disk.files.set(args.path, Uint8Array.from(args.contents)); return;
      case 'transaction_save': for (const file of args.files) disk.files.set(file.path, Uint8Array.from(file.contents)); return;
      case 'template_invoke': {
        if (args.method === 'serialize_rvdata2_bytes') return [...serialize(args.params.jsonGraph)];
        if (args.method === 'parse_rvdata2') {
          const bytes = disk.files.get(args.params.path);
          if (bytes) return parse(bytes);
        }
        break;
      }
    }
    throw new TypeError(`Unexpected fixture operation ${command}/${args.method}`);
  }
}));

const native = process.env.RMVA_FIXTURES_BIN;
let scratch: string;
function oracle(command: string, filename: string, value: Uint8Array | string): unknown {
  if (!native) throw new TypeError('RMVA_FIXTURES_BIN is required');
  const path = join(scratch, filename);
  writeFileSync(path, value);
  return JSON.parse(execFileSync(native, [command, path], { encoding: 'utf8', timeout: 15_000 }));
}
function serialize(graph: unknown): Uint8Array {
  const bytes = oracle('serialize-json', 'input.json', JSON.stringify(graph));
  if (!Array.isArray(bytes)) throw new TypeError('Expected Marshal bytes');
  return Uint8Array.from(bytes);
}
const parse = (bytes: Uint8Array) => oracle('parse-json', 'reopen.rvdata2', bytes);
const object = (__class: string, ivars: Record<string, unknown>) => ({ __class, ivars });
const array = (items: readonly unknown[]) => ({ __class: 'Array', items });
const cmd = (code: number, params: unknown[]) => object('RPG::EventCommand', { '@code': code, '@indent': 0, '@parameters': array(params), '@custom': `keep-${code}` });
const commands = (text: string) => [cmd(101, ['Face', 1, 0, 2]), cmd(401, [text, 44]), cmd(241, [object('RPG::BGM', { '@name': 'Theme', '@volume': 77, '@pitch': 88 })]), cmd(0, [])];
const common = (text: string) => array([null, object('RPG::CommonEvent', { '@id': 1, '@name': 'Intro', '@trigger': 0, '@switch_id': 1,
  '@list_alias': { ...array(commands(text)), __id: 40 }, '@list': { __ref: 40 } })]);
const battle = (text: string) => {
  const page = (list: Record<string, unknown>, span: number) => object('RPG::Troop::Page', {
    '@span': span, '@condition': object('RPG::Troop::Page::Condition', { '@turn_valid': false }), '@list': list, '@custom': `keep-page-${span}`
  });
  const first = page({ ...array(commands(text)), __id: 41 }, 0);
  return array([null, object('RPG::Troop', { '@id': 1, '@name': 'Fight', '@members': array([]), '@pages': array([
    { ...first, ivars: { ...first.ivars, '@list_alias': { __ref: 41 } } },
    page(array(commands('Other page')), 1)
  ]) })]);
};
const root = '/rmva-command-fixture';
const edit = 'rmva-support.database.commands.edit';
const readPage = 'rmva-support.database.commands.read';
const bm = { table: 'troops', rowId: '1', pageKey: 'native-0' };
const intro = { table: 'common_events', rowId: '1', pageKey: 'common' };
const database = () => useDatabaseStore();

beforeEach(() => { setActivePinia(createPinia()); scratch = mkdtempSync(join(tmpdir(), 'medot-db-command-')); });
afterEach(() => {
  disk.files.clear(); disk.dirs.clear(); toolRegistry.clear(); schemaRegistry.clear(); pluginRegistry.clear(); clearEventService();
  unregisterProjectOpenHook('rmva-support.database-commands'); unregisterProjectSaveHook('rmva-support');
  rmSync(scratch, { recursive: true, force: true });
});

async function openFixture() {
  const project = useProjectStore().project;
  project.templateId = 'rmva'; project.projectPath = root;
  project.assetConfig.dataDir = `${root}/data/maps`;
  const map = buildMapGraph({ width: 1, height: 1, tilesetId: 1, layers: ['z0', 'z1', 'z2', 'shadow'].map(name => ({ name, data: [[0]] })), events: [], _rmvaOpaque: {} });
  const seed = { ...Object.fromEntries(RMVA_DATABASE_FILES.map(file => [file.path.slice(5), array([])])),
    'System.rvdata2': object('RPG::System', { '@game_title': 'Fixture',
      ...Object.fromEntries(['elements', 'skill_types', 'weapon_types', 'armor_types', 'switches', 'variables'].map(key => [`@${key}`, array([null])])),
      '@sounds': array([]), '@party_members': array([]), '@test_battlers': array([]) }), 'Map001.rvdata2': map,
    'MapInfos.rvdata2': { __class: 'Hash', entries: [] }, 'CommonEvents.rvdata2': common('Original intro'), 'Troops.rvdata2': battle('Original battle'),
    Event: object('RPG::Event', { '@id': 0, '@pages': array([]) }) };
  for (const [name, graph] of Object.entries(seed)) if (name.endsWith('.rvdata2')) {
    disk.files.set(`${root}/RMProject/Data/${name}`, serialize(graph));
  }
  await initializeRmvaProject(project, seed);
  // Simulate a project created before common commands moved into the shared database.
  disk.files.set(`${root}/data/database/common_events.json`, new TextEncoder().encode(JSON.stringify({ '1': { id: '1', name: 'Intro', list: [] } })));
  pluginRegistry.register({ id: 'rmva-support', name: 'RMVA', version: '1.0.0', description: '', author: 'Test', category: 'custom', executionOnly: true }, new Map(), new Map());
  for (const table of rmvaSchemas) schemaRegistry.registerTable(table);
  registerRmvaProjectWorkflow(); registerRmvaDatabaseCommandSeed();
  await database().loadDatabase(root, true);
  await runProjectOpenHooks({ projectPath: root, templateId: 'rmva', required: true });
  for (const tool of [...createDatabaseOwnerTools(root), ...createRmvaDatabaseCommandTools(root)]) toolRegistry.register(tool);
  return project;
}

async function basis(target: typeof intro | typeof bm) {
  const reply = await toolRegistry.callTool(readPage, target);
  if (!isCommandRecord(reply) || typeof reply.revision !== 'string' || !Array.isArray(reply.nodes)) throw new TypeError('Expected exact graph revision and nodes');
  const text = reply.nodes.find((node: unknown) => isCommandRecord(node) && node.code === 101);
  if (!isCommandRecord(text) || typeof text.id !== 'string' || typeof text.commandIndex !== 'number') throw new TypeError('Expected retained native text');
  return { expectedRevision: reply.revision, nodeId: text.id, commandIndex: text.commandIndex };
}

it.runIf(!!native)('saves command-only edits as real Marshal bytes, then undoes and reopens both database rows', async () => {
  const project = await openFixture();
  const save = () => saveProjectWithFeedback({ project, currentMapId: '1', conditionDefinitions: [], setStatusMessage: () => undefined, savedAt: '2026-01-01' });
  const { expectedRevision, commandIndex } = await basis(intro);
  await expect(toolRegistry.callTool(edit, { ...intro, expectedRevision, sequence: { commandIndex, text: 'Edited intro' } })).resolves.toMatchObject({ state: 'confirmed' });
  const troop = await basis(bm);
  await expect(toolRegistry.callTool(edit, { ...bm, expectedRevision: troop.expectedRevision,
    commands: [{ kind: 'updateParams', nodeId: troop.nodeId, text: 'Edited battle' }] })).resolves.toMatchObject({ state: 'confirmed' });
  expect(await save()).toBe(true);
  const files = (commonText: string, troopText: string) => {
    for (const [name, graph] of [['CommonEvents', common(commonText)], ['Troops', battle(troopText)]] as const) {
      const bytes = disk.files.get(`${root}/RMProject/Data/${name}.rvdata2`);
      if (!bytes) throw new TypeError(`Missing native file ${name}`);
      const expected = serialize(graph);
      expect(bytes, name).toEqual(expected);
      expect(parse(bytes), name).toEqual(parse(expected));
    }
  };
  files('Edited intro', 'Edited battle');
  await database().undoRows(await database().getRowRevision());
  await database().undoRows(await database().getRowRevision());
  expect(await save()).toBe(true);
  files('Original intro', 'Original battle');
  clearEventService();
  await database().loadDatabase(root, true);
  await runProjectOpenHooks({ projectPath: root, templateId: 'rmva', required: true });
  await expect(toolRegistry.callTool(readPage, intro)).resolves.toMatchObject({ nodes: expect.arrayContaining([expect.objectContaining({ multiline: { preview: 'Original intro' } })]) });
  await expect(toolRegistry.callTool(readPage, bm)).resolves.toMatchObject({ nodes: expect.arrayContaining([expect.objectContaining({ multiline: { preview: 'Original battle' } })]) });
  expect(await getProjectEventService(root, 'rmva').loadEventData('common-1')).not.toBeNull();
});

it.runIf(!!native)('keeps database content, history and audit files unchanged for stale targets and missing native references', async () => {
  await openFixture();
  const troop = await basis(bm);
  const before = await database().getRowRevision();
  const heads = database().readRowHistoryHeads();
  await expect(toolRegistry.callTool(edit, { ...intro, expectedRevision: troop.expectedRevision, sequence: { commandIndex: 0, text: 'Wrong target' } }))
    .rejects.toMatchObject({ cause: { message: expect.stringContaining('revision changed') } });
  const reply = await toolRegistry.callTool(readPage, bm);
  if (!isCommandRecord(reply) || !Array.isArray(reply.edges) || !isCommandRecord(reply.edges[0])) throw new TypeError('Expected graph splice location');
  const first = reply.edges[0];
  await expect(toolRegistry.callTool(edit, { ...bm, expectedRevision: troop.expectedRevision, commands: [
    { kind: 'disconnect', edgeId: first.id }, { kind: 'createNode', nodeId: 'call', nodeType: 'rmva.callCommonEvent', position: { x: 0, y: 0 } },
    { kind: 'updateParams', nodeId: 'call', fields: [{ index: 0, value: 999 }] },
    { kind: 'connect', edgeId: 'first', source: first.source, sourceHandle: 'out', target: 'call' },
    { kind: 'connect', edgeId: 'next', source: 'call', sourceHandle: 'out', target: first.target }
  ] })).rejects.toMatchObject({ cause: { message: expect.stringContaining('Invalid native parameter 117[0]') } });
  expect(await database().getRowRevision()).toBe(before);
  expect(database().readRowHistoryHeads()).toEqual(heads);
  expect([...disk.files.keys()].filter(path => path.includes('/operations/'))).toEqual([]);
});

it.runIf(!!native)('resolves a troop page by the same stored key after a preceding page is removed', async () => {
  await openFixture();
  const target = { ...bm, pageKey: 'native-1' };
  const previous = await basis(target);
  const rows = database().getRow('troops', '1')?.pages;
  if (!Array.isArray(rows) || !isCommandRecord(rows[1])) throw new TypeError('Missing the target page');
  await database().applyRowCommands(await database().getRowRevision(), [{ op: 'patch', table: 'troops', id: '1', changes: [{ path: ['pages'], value: rows.slice(1) }] }]);
  await expect(toolRegistry.callTool(readPage, { table: 'troops', rowId: '1' })).resolves.toMatchObject({ pages: [{ pageKey: 'native-1', pageIndex: 0 }] });
  await expect(toolRegistry.callTool(edit, { ...target, expectedRevision: previous.expectedRevision, sequence: { commandIndex: previous.commandIndex, text: 'Stale' } }))
    .rejects.toMatchObject({ cause: { message: expect.stringContaining('revision changed') } });
  const latest = await basis(target);
  await expect(toolRegistry.callTool(edit, { ...target, expectedRevision: latest.expectedRevision, sequence: { commandIndex: latest.commandIndex, text: 'Same page' } }))
    .resolves.toMatchObject({ state: 'confirmed' });
  await expect(toolRegistry.callTool(readPage, target)).resolves.toMatchObject({ nodes: expect.arrayContaining([expect.objectContaining({ multiline: { preview: 'Same page' } })]) });
});
