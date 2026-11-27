import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, vi } from 'vitest';
import { clearEventService, getProjectEventService } from '@core/services/EventFileService';
import { projectMapHistory } from '@core/services/mapHistoryOwner';
import { registerPluginProjectTemplate, unregisterPluginProjectTemplate } from '@core/services/projectTemplate';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { createRmvaNativeMapOwner, type RmvaNativeMapCommand, type RmvaNativeMapTransactions } from './agentNativeMapCommands';
import { initializeRmvaProject, collectRmvaSaveFiles } from './projectWorkflow';
import { newEventPage } from './database/eventPage';
import { buildMapInfosGraph } from './mapInfos';
import { RMVA_DATABASE_FILES } from './importer';
import { buildMapGraph } from './mapExport';

const native = vi.hoisted(() => ({
  invoke: undefined as ((command: string, value: unknown) => Promise<unknown>) | undefined
}));
export { native };
vi.mock('@tauri-apps/plugin-fs', async () => {
  const { promises: fs } = await import('node:fs');
  return {
    exists: async (path: string) => { try { await fs.stat(path); return true; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; } },
    mkdir: fs.mkdir, readFile: async (path: string) => new Uint8Array(await fs.readFile(path)),
    readTextFile: async (path: string) => fs.readFile(path, 'utf8'),
    readDir: async (path: string) => (await fs.readdir(path, { withFileTypes: true })).map(entry => ({ name: entry.name, isFile: entry.isFile(), isDirectory: entry.isDirectory() }))
  };
});
vi.mock('@core/services/persistence', () => ({ safeWriteFile: async (path: string, contents: string | Uint8Array) => {
  await fs.mkdir(dirname(path), { recursive: true });
  await fs.writeFile(path, contents);
} }));
vi.mock('./rmvaProjectRoot', () => ({ resolveRmvaProjectRoot: async (root: string) => join(root, 'RMProject') }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (command: string, request: { method: string; params: Record<string, unknown> }) => {
    if (command !== 'template_invoke' || !native.invoke) throw new Error('Unexpected native fixture command');
    if (request.method === 'serialize_rvdata2_bytes') return native.invoke('serialize-json', request.params.jsonGraph);
    if (request.method === 'parse_rvdata2') return native.invoke('parse-json', request.params.path);
    throw new Error(`Unexpected native fixture method: ${request.method}`);
  }
}));

const rubyObject = (__class: string, ivars: Record<string, unknown>) => ({ __class, ivars });
const list = (items: unknown[]) => ({ __class: 'Array', items });
export const firstPage = 'map1-ev1-p0';
export const secondPage = 'map1-ev1-p1';
const run = promisify(execFile);
let temporary = '';
export let projectPath = '';
let serial = 0;
const manifestPath = resolve(__dirname, '../backend/Cargo.toml');

export async function setup(useMarshal = false, twoMaps = false) {
  if (useMarshal) {
    native.invoke = async (command, value) => {
      let filename = String(value);
      if (command === 'serialize-json') {
        filename = join(temporary, `marshal-input-${++serial}.json`);
        await fs.writeFile(filename, JSON.stringify(value));
      }
      const fixtureBinary = process.env.RMVA_FIXTURES_BIN;
      const args = fixtureBinary ? [command, filename] : ['run', '--quiet', '--manifest-path', manifestPath, '--bin', 'rmva-fixtures', '--', command, filename];
      const { stdout } = await run(fixtureBinary ?? 'cargo', args, { windowsHide: true, timeout: 120_000, maxBuffer: 8 * 1024 * 1024 });
      return JSON.parse(stdout);
    };
  } else {
    // Atomicity tests isolate the TypeScript owners; the native case below uses Marshal bytes.
    native.invoke = async (command, value) => command === 'serialize-json' ? [...Buffer.from(JSON.stringify(value))] : JSON.parse(await fs.readFile(String(value), 'utf8'));
  }
  const retained = newEventPage();
  Object.assign(retained.ivars ?? {}, {
    '@custom_page': list(['retained']), '@trigger': 4,
    '@list': list([rubyObject('RPG::EventCommand', { '@code': 999, '@indent': 0, '@parameters': list(['opaque']), '@native_tag': 97 }),
      rubyObject('RPG::EventCommand', { '@code': 0, '@indent': 0, '@parameters': list([]) })])
  });
  const layers = [
    { name: 'z0', data: [[11, 12], [13, 14]] }, { name: 'z1', data: [[21, 22], [23, 24]] },
    { name: 'z2', data: [[31, 32], [33, 34]] }, { name: 'shadow', data: [[0xc303, 0x4310], [0x0412, 0x8308]] }
  ];
  const map = buildMapGraph({ width: 2, height: 2, layers, tilesetId: 1, events: [], _rmvaOpaque: { '@unknown_map': 'keep' } });
  const seeded = structuredClone(map);
  const { '@events': _oldEvents, ...mapIvars } = seeded.ivars;
  seeded.ivars = { ...mapIvars, '@shared_event_data': { ...list(['cross-reference']), __id: 300 },
    '@events': { __class: 'Hash', entries: [[1, rubyObject('RPG::Event', {
      '@id': 1, '@name': 'Original', '@x': 0, '@y': 0, '@foreign_event': 42,
      '@external_event_data': { __ref: 300 }, '@pages': list([newEventPage(), retained])
    })]] } };
  const seed = {
    ...Object.fromEntries(RMVA_DATABASE_FILES.map(file => [file.path.slice(5), file.tableId === 'system' ? rubyObject('RPG::System', {
      '@start_map_id': 1, '@start_x': 1, '@start_y': 1, '@system_opaque': list(['preserve']), '@game_title': 'Test title',
      ...Object.fromEntries(['elements', 'skill_types', 'weapon_types', 'armor_types', 'switches', 'variables'].map(ivar => [`@${ivar}`, list([null])])),
      '@sounds': list([]), '@party_members': list([]), '@test_battlers': list([])
    }) : list([])])),
    'Map001.rvdata2': seeded, 'Map007.rvdata2': map,
    'MapInfos.rvdata2': buildMapInfosGraph({
      '1': { name: 'Origin', parentId: 0, order: 1, expanded: false, scrollX: 13, scrollY: 27, _rmvaOpaque: { '@foreign_map_info': 'preserve' } },
      ...(twoMaps ? { '7': { name: 'Second map', parentId: 0, order: 2, expanded: false, scrollX: 0, scrollY: 0, _rmvaOpaque: {} } } : {})
    }),
    Event: rubyObject('RPG::Event', { '@id': 0, '@name': 'Seed', '@x': 0, '@y': 0, '@seed_event': 123, '@pages': list([newEventPage()]) })
  };
  const store = useProjectStore();
  const project = { templateId: 'native-authoring-test', projectPath, assetConfig: {
    dataDir: join(projectPath, 'data', 'maps'), tilesetsDir: '', pluginsDir: '', globalTileSize: 32
  }, maps: {} };
  await initializeRmvaProject(project, seed);
  store.project = project;
  const database = useDatabaseStore();
  await database.loadDatabase(projectPath);
  const service = getProjectEventService(projectPath, project.templateId);
  const sharedHistory = projectMapHistory();
  const history: Parameters<RmvaNativeMapTransactions['recordHistory']>[0][] = [];
  const transactions: RmvaNativeMapTransactions = {
    prepareDocuments: changes => service.prepareDraftMutation(changes),
    canRecordHistory: () => !sharedHistory.readHeads().busy,
    recordHistory: entry => { history.push(entry); sharedHistory.recordTransaction(entry); }
  };
  const owner = createRmvaNativeMapOwner(projectPath, transactions);
  const apply = async (commands: RmvaNativeMapCommand[]) => {
    const prepared = await owner.prepare((await owner.read()).revision, commands);
    await prepared.apply();
    return prepared;
  };
  const captureSave = () => ({ project: JSON.parse(JSON.stringify(store.project)), databaseEntries: database.collectDatabaseEntries(projectPath),
    eventEntries: service.collectSerializedEntries() });
  const save = async (snapshot = captureSave(), acknowledgeOperation?: import('@core/plugins/core/projectHooks').ProjectSaveContext['acknowledgeOperation']) => {
    const context = { ...snapshot, eventEntries: await snapshot.eventEntries, acknowledgeOperation };
    for (const file of [...context.eventEntries, ...context.databaseEntries, ...await collectRmvaSaveFiles(context)]) await fs.writeFile(file.path, file.contents);
  };
  return { owner, service, store, history, sharedHistory, apply, captureSave, save, database };
}

beforeEach(async () => {
  setActivePinia(createPinia());
  temporary = await fs.mkdtemp(join(tmpdir(), 'medot-native-authoring-'));
  projectPath = join(temporary, 'Project');
  registerPluginProjectTemplate({ id: 'native-authoring-test', name: 'Native fixture', description: 'Native fixture', capabilities: { transactionalSave: true, protectedTileLayers: [3] }, scaffold: async () => useProjectStore().project });
});

afterEach(async () => {
  clearEventService();
  unregisterPluginProjectTemplate('native-authoring-test');
  await fs.rm(temporary, { recursive: true, force: true });
});
