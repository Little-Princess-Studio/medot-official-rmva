// @vitest-environment node
import { execFile } from 'node:child_process';
import { access, cp, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createPinia, setActivePinia } from 'pinia';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const execAsync = promisify(execFile);

const harness = vi.hoisted(() => ({
  workRoot: '',
  projectRoot: '',
  fixtureBin: process.env.MEDOT_RMVA_FIXTURES_BIN ?? '',
  sourceProject: process.env.MEDOT_QUEST_SOURCE_PROJECT ?? '',
  counter: 0
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => access(path).then(() => true, () => false),
  mkdir: async (path: string) => { await mkdir(path, { recursive: true }); },
  readFile: async (path: string) => new Uint8Array(await readFile(path)),
  readTextFile: async (path: string) => readFile(path, 'utf8'),
  readDir: async (path: string) => (await readdir(path, { withFileTypes: true })).map((entry) => ({
    name: entry.name,
    isFile: entry.isFile(),
    isDirectory: entry.isDirectory(),
    isSymlink: entry.isSymbolicLink()
  })),
  lstat: async (path: string) => {
    const info = await stat(path);
    return {
      isFile: info.isFile(),
      isDirectory: info.isDirectory(),
      isSymlink: info.isSymbolicLink(),
      size: info.size
    };
  },
  remove: async (path: string) => { await rm(path, { recursive: true, force: true }); }
}));

vi.mock('@core/services/persistence', () => ({
  safeWriteFile: async (path: string, contents: string | Uint8Array) => {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, contents);
  }
}));

vi.mock('@core/services/fsSystem', () => ({
  loadProjectJson: async (path: string) => readFile(path, 'utf8')
}));

vi.mock('@tauri-apps/api/core', () => ({
  isTauri: () => false,
  invoke: async (command: string, args: { method?: string; params?: { path?: string; jsonGraph?: unknown } }) => {
    if (command !== 'template_invoke') {
      throw new Error(`Unexpected Tauri command: ${command}`);
    }
    const runFixture = async (subcommand: string, targetPath?: string) => {
      const { stdout } = await execAsync(
        harness.fixtureBin,
        [subcommand, ...(targetPath ? [targetPath] : [])],
        { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }
      );
      return JSON.parse(stdout) as unknown;
    };
    switch (args.method) {
      case 'parse_rvdata2':
        return runFixture('parse-json', args.params?.path);
      case 'serialize_rvdata2_bytes': {
        const graphPath = join(harness.workRoot, `marshal-${++harness.counter}.json`);
        await writeFile(graphPath, JSON.stringify(args.params?.jsonGraph));
        return runFixture('serialize-json', graphPath);
      }
      case 'create_rmva_seed':
        return runFixture('seed-json');
      default:
        throw new Error(`Unexpected template_invoke method: ${String(args.method)}`);
    }
  }
}));

import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { toolRegistry, type ToolDefinition } from '@core/agent/ToolRegistry';
import { createProjectDiscoveryTools } from '@core/agent/projectDiscovery';
import { createMapHistoryTools } from '@core/agent/mapHistoryTools';
import { createOperationTools } from '@core/agent/editOperations';
import { createToolBatchTools } from '@core/agent/orchestration/toolBatchRun';
import { clearEventService, getProjectEventService } from '@core/services/EventFileService';
import { registerPluginProjectTemplate, unregisterPluginProjectTemplate } from '@core/services/projectTemplate';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore, type GameProject } from '@core/store/useProjectStore';
import type { SavePlanFile } from '@core/services/persistence';
import { ensureRmvaEventNodesRegistered } from './nodes/registerRmvaNodes';
import { createRmvaMapTools } from './agentMapTools';
import { createRmvaEventGraphTools } from './agentEventGraphTools';
import { createRmvaDatabaseCommandTools } from './agentDatabaseCommandTools';
import { applyRmvaMapOrganization, collectRmvaSaveFiles, readRmvaState } from './projectWorkflow';
import { importMapInfosGraph } from './mapInfos';
import { parseRvdata2 } from './templateBridge';
import rmvaManifest from './manifest.json';

const sha256 = (data: Uint8Array | string): string => createHash('sha256').update(data).digest('hex');

async function loadExistingRmvaProject(projectRoot: string): Promise<GameProject> {
  const manifest = JSON.parse(await readFile(join(projectRoot, 'editor_project.json'), 'utf8')) as GameProject;
  const dataDir = manifest.assetConfig.dataDir.startsWith('/')
    ? manifest.assetConfig.dataDir
    : join(projectRoot, manifest.assetConfig.dataDir);
  const loadedMaps: GameProject['maps'] = {};
  const mapFiles = (await readdir(dataDir)).filter((name) => name.endsWith('.map.json'));
  for (const file of mapFiles) {
    const id = file.slice(0, -'.map.json'.length);
    loadedMaps[id] = JSON.parse(await readFile(join(dataDir, file), 'utf8'));
  }
  const project: GameProject = {
    ...manifest,
    projectPath: projectRoot,
    assetConfig: {
      ...manifest.assetConfig,
      dataDir,
      tilesetsDir: manifest.assetConfig.tilesetsDir.startsWith('/')
        ? manifest.assetConfig.tilesetsDir
        : join(projectRoot, manifest.assetConfig.tilesetsDir),
      pluginsDir: manifest.assetConfig.pluginsDir.startsWith('/')
        ? manifest.assetConfig.pluginsDir
        : join(projectRoot, manifest.assetConfig.pluginsDir)
    },
    maps: loadedMaps
  };
  const { state } = await readRmvaState(projectRoot);
  applyRmvaMapOrganization(project, importMapInfosGraph(state.graphs['MapInfos.rvdata2']).entries, state.mapIds);
  return project;
}

async function saveRmvaProject(projectRoot: string): Promise<void> {
  const store = useProjectStore();
  const database = useDatabaseStore();
  const service = getProjectEventService(projectRoot, 'rmva');
  const projectSnapshot: GameProject = JSON.parse(JSON.stringify(store.project));
  const databaseEntries = database.collectDatabaseEntries(projectRoot);
  const eventEntries = await service.collectSerializedEntries();
  const rmvaFiles = await collectRmvaSaveFiles({
    project: projectSnapshot,
    databaseEntries,
    eventEntries
  });
  const mapEntries: SavePlanFile[] = Object.entries(projectSnapshot.maps).map(([id, map]) => ({
    path: join(projectSnapshot.assetConfig.dataDir, `${id}.map.json`),
    contents: JSON.stringify(map, null, 2)
  }));
  const allFiles: SavePlanFile[] = [...mapEntries, ...eventEntries, ...databaseEntries, ...rmvaFiles];
  for (const file of allFiles) {
    await mkdir(dirname(file.path), { recursive: true });
    await writeFile(file.path, file.contents);
  }
}

interface InterpreterBranchOutcome {
  readonly messages: readonly string[];
  readonly potionCount: number;
  readonly gold: number;
  readonly switch250: boolean;
}

async function executeExportedRmvaNpcWithRuby(
  map038Path: string,
  eventName: string,
  initialPotionCount: number
): Promise<InterpreterBranchOutcome> {
  const parsedMap = await parseRvdata2<{
    ivars: {
      '@events': {
        entries: [number, {
          ivars: {
            '@id': number;
            '@name': string;
            '@x': number;
            '@y': number;
            '@pages': { items: { ivars: { '@list': { items: { ivars: { '@code': number; '@indent': number; '@parameters': { items: unknown[] } } }[] } } }[] };
          };
        }][];
      };
    };
  }>(map038Path);

  const match = parsedMap.ivars['@events'].entries.find(([, ev]) => ev.ivars['@name'] === eventName);
  if (!match) {
    throw new Error(`Exported Map038.rvdata2 does not contain event named ${eventName}`);
  }
  const rawCommands = match[1].ivars['@pages'].items[0].ivars['@list'].items.map((cmd) => ({
    code: cmd.ivars['@code'],
    indent: cmd.ivars['@indent'],
    parameters: cmd.ivars['@parameters'].items
  }));

  const rubyRunner = `
require 'json'

payload = JSON.parse(STDIN.read)
list = payload['commands']
items = { 1 => payload['initialPotionCount'] }
gold = 0
switches = {}
messages = []
branch = {}
index = 0

skip_branch = lambda do |target_indent|
  while list[index + 1] && list[index + 1]['indent'] > target_indent
    index += 1
  end
end

while index < list.length
  cmd = list[index]
  code = cmd['code']
  indent = cmd['indent']
  params = cmd['parameters']
  case code
  when 0
    break if indent == 0
  when 101
    lines = []
    while list[index + 1] && list[index + 1]['code'] == 401
      index += 1
      lines << list[index]['parameters'][0].to_s
    end
    messages << lines.join("\\n")
  when 111
    result = false
    if params[0] == 8
      result = (items[params[1]] || 0) > 0
    elsif params[0] == 0
      result = (switches[params[1]] == true) == (params[2] == 0)
    else
      raise "Unsupported condition type #{params[0]}"
    end
    branch[indent] = result
    skip_branch.call(indent) unless branch[indent]
  when 411
    skip_branch.call(indent) if branch[indent]
  when 412
  when 121
    (params[0]..params[1]).each { |id| switches[id] = (params[2] == 0) }
  when 125
    amount = params[2]
    gold += (params[0] == 0 ? amount : -amount)
  when 126
    item_id = params[0]
    amount = params[3]
    delta = (params[1] == 0 ? amount : -amount)
    items[item_id] = [0, (items[item_id] || 0) + delta].max
  else
    raise "Unexpected command code #{code}"
  end
  index += 1
end

puts JSON.generate({
  messages: messages,
  potionCount: items[1] || 0,
  gold: gold,
  switch250: switches[250] == true
})
`;

  const { stdout } = await new Promise<{ stdout: string }>((resolvePromise, rejectPromise) => {
    const child = execFile('ruby', ['-e', rubyRunner], { maxBuffer: 4 * 1024 * 1024 }, (err, stdoutStr, stderrStr) => {
      if (err) rejectPromise(new Error(`Ruby interpreter failed: ${err.message}\n${stderrStr}`));
      else resolvePromise({ stdout: stdoutStr });
    });
    child.stdin?.end(JSON.stringify({ commands: rawCommands, initialPotionCount }));
  });
  return JSON.parse(stdout) as InterpreterBranchOutcome;
}

describe('RMVA Agent batchPlan opt-in and programmer role admission', () => {
  it('declares batchPlan allow on map authoring, event graph, and database command edit tools and exposes them to rmva-support.programmer', () => {
    setActivePinia(createPinia());
    const store = useProjectStore();
    store.project.projectPath = '/rmva-batch-check';
    store.project.templateId = 'rmva';
    pluginRegistry.register(
      {
        id: 'rmva-support',
        name: 'RMVA Support',
        version: '1.0.0',
        description: 'Fixture',
        author: 'Medot',
        category: 'custom',
        executionOnly: true
      },
      new Map(),
      new Map()
    );
    registerPluginProjectTemplate({
      id: 'rmva',
      name: 'RPG Maker VX Ace',
      description: 'RMVA template',
      capabilities: { transactionalSave: true, protectedTileLayers: [3] },
      scaffold: async () => store.project
    });

    try {
      const tools = [
        ...createRmvaMapTools('/rmva-batch-check'),
        ...createRmvaEventGraphTools('/rmva-batch-check'),
        ...createRmvaDatabaseCommandTools('/rmva-batch-check')
      ];
      for (const expectedName of [
        'rmva-support.map.authoring.apply',
        'rmva-support.event.graph.apply',
        'rmva-support.database.commands.edit'
      ]) {
        const entry = tools.find((tool) => tool.name === expectedName);
        expect(entry?.batchPlan).toBe('allow');
      }

      const programmerRole = rmvaManifest.contributes.agentRoles.find((role) => role.id === 'rmva-support.programmer');
      expect(programmerRole?.toolIds).toEqual(expect.arrayContaining([
        'rmva-support.map.authoring.read',
        'rmva-support.map.authoring.apply',
        'rmva-support.event.graph.apply',
        'rmva-support.database.commands.read',
        'rmva-support.database.commands.edit',
        'map.history.read',
        'map.history.undo',
        'map.history.redo'
      ]));
    } finally {
      clearEventService();
      pluginRegistry.clear();
      unregisterPluginProjectTemplate('rmva');
    }
  });
});

const canRunLiveProject = Boolean(harness.fixtureBin && harness.sourceProject);
const questDescribe = canRunLiveProject ? describe : describe.skip;

beforeAll(async () => {
  if (!canRunLiveProject) return;
  harness.workRoot = await mkdtemp(join(tmpdir(), 'medot-quest-e2e-'));
  harness.projectRoot = join(harness.workRoot, 'AlmostHeroic-medot');
  await cp(harness.sourceProject, harness.projectRoot, { recursive: true });
});

afterAll(async () => {
  clearEventService();
  pluginRegistry.clear();
  unregisterPluginProjectTemplate('rmva');
  if (harness.workRoot) {
    await rm(harness.workRoot, { recursive: true, force: true });
  }
});

questDescribe('Card 309668283 Plan A: unmodified production RMVA tools end-to-end quest workflow', () => {
  it('locates map, previews unmodified RMVA tools via batch.preview, authors potion NPC branches, saves/reopens, verifies both branches, and recovers via map.history.undo', async () => {
    setActivePinia(createPinia());
    ensureRmvaEventNodesRegistered('rmva-support');
    pluginRegistry.register(
      {
        id: 'rmva-support',
        name: 'RMVA Support',
        version: '1.0.0',
        description: 'Acceptance fixture',
        author: 'Medot',
        category: 'custom',
        executionOnly: true
      },
      new Map(),
      new Map()
    );
    registerPluginProjectTemplate({
      id: 'rmva',
      name: 'RPG Maker VX Ace',
      description: 'RMVA template',
      capabilities: { transactionalSave: true, protectedTileLayers: [3] },
      scaffold: async () => useProjectStore().project
    });

    const projectRoot = harness.projectRoot;
    const map038NativePath = join(projectRoot, 'RMProject', 'Data', 'Map038.rvdata2');
    const originalMap038Hash = sha256(await readFile(map038NativePath));

    const store = useProjectStore();
    store.project = await loadExistingRmvaProject(projectRoot);
    const database = useDatabaseStore();
    await database.loadDatabase(projectRoot);

    const programmerRole = rmvaManifest.contributes.agentRoles.find((role) => role.id === 'rmva-support.programmer');
    const allowedToolIds = new Set(programmerRole?.toolIds ?? []);

    const tools = new Map<string, ToolDefinition>();
    const registeredList: ToolDefinition[] = [
      ...createProjectDiscoveryTools(projectRoot),
      ...createOperationTools(projectRoot),
      ...createMapHistoryTools(() => undefined),
      ...createRmvaMapTools(projectRoot),
      ...createRmvaEventGraphTools(projectRoot),
      ...createRmvaDatabaseCommandTools(projectRoot)
    ];
    for (const tool of registeredList) {
      if (!allowedToolIds.has(tool.name)) continue;
      tools.set(tool.name, tool);
      toolRegistry.register(tool);
    }

    const callTool = async (name: string, args: Record<string, unknown> = {}) => {
      const tool = tools.get(name);
      if (!tool) throw new Error(`Tool ${name} is not granted to rmva-support.programmer`);
      return tool.invoke(args, { isCurrentProject: () => true });
    };

    const mapsDiscovery = await callTool('project.elements', { kind: 'map', mapId: '38' }) as {
      items: { ref: { mapId: string }; state: string; data: { width: number; height: number; eventCount: number } }[];
    };
    expect(mapsDiscovery.items).toHaveLength(1);
    expect(mapsDiscovery.items[0]).toMatchObject({
      ref: { mapId: '38' },
      state: 'ready',
      data: { width: 17, height: 13, eventCount: 9 }
    });
    expect(database.getRow('items', '1')).toMatchObject({ id: '1', name: 'Potion' });

    const authoringBefore = await callTool('rmva-support.map.authoring.read') as {
      revision: string;
      playerStart: { startMapId: number; startX: number; startY: number };
    };
    expect(authoringBefore.playerStart).toMatchObject({ startMapId: 38, startX: 8, startY: 3 });

    const batchTools = createToolBatchTools({
      binding: {
        projectPath: projectRoot,
        taskId: 'quest-acceptance-task',
        attemptId: 'attempt-1',
        roleId: 'rmva-support.programmer',
        generation: 1
      },
      policy: {
        resolve: (name: string) => tools.get(name)
      },
      current: () => true,
      step: async (call) => ({
        output: await callTool(call.tool, { ...call.arguments })
      })
    });
    const batchPreviewTool = batchTools.find((t) => t.name === 'core.workspace.batch.preview');
    const batchApplyTool = batchTools.find((t) => t.name === 'core.workspace.batch.apply');
    if (!batchPreviewTool || !batchApplyTool) throw new Error('Missing batch tools');

    const preview1 = await batchPreviewTool.invoke({
      plan: {
        version: 1,
        calls: [
          {
            tool: 'rmva-support.map.authoring.apply',
            majorVersion: 1,
            arguments: {
              expectedRevision: authoringBefore.revision,
              operationId: 'quest-place-npc',
              commands: [
                { op: 'event.create', mapId: '38', eventId: 'potion_npc', name: 'Alchemist', x: 5, y: 2 }
              ]
            }
          }
        ]
      }
    }) as { status: string; planId: string; effects: { read: number; edit: number } };
    expect(preview1).toMatchObject({ status: 'preview', effects: { read: 0, edit: 1 } });
    expect(store.project.maps['38'].events.potion_npc).toBeUndefined();

    const apply1 = await batchApplyTool.invoke({ planId: preview1.planId }) as { status: string };
    expect(apply1.status).toBe('completed');

    const placedEvent = store.project.maps['38'].events.potion_npc;
    expect(placedEvent).toMatchObject({ x: 5, y: 2 });
    const npcDocId = placedEvent.pages?.[0]?.documentId ?? placedEvent.eventId;

    const npcGraphBefore = await callTool('rmva-support.event.graph.read', { documentId: npcDocId }) as {
      revision: string;
      nodes: { id: string; type: string }[];
    };
    expect(npcGraphBefore.nodes.map((n) => n.type)).toEqual(['start']);

    const preview2 = await batchPreviewTool.invoke({
      plan: {
        version: 1,
        calls: [
          {
            tool: 'rmva-support.event.graph.apply',
            majorVersion: 1,
            arguments: {
              documentId: npcDocId,
              expectedRevision: npcGraphBefore.revision,
              operationId: 'quest-author-branches',
              commands: [
                { kind: 'createNode', nodeId: 'check_potion', nodeType: 'rmva.if', position: { x: 0, y: 100 } },
                { kind: 'updateParams', nodeId: 'check_potion', fields: [{ index: 0, value: 8 }, { index: 1, value: 1 }] },
                { kind: 'setElse', nodeId: 'check_potion', enabled: true },
                { kind: 'createNode', nodeId: 'then_text', nodeType: 'rmva.text', position: { x: -160, y: 220 } },
                { kind: 'updateParams', nodeId: 'then_text', text: 'Thank you for the Potion!\nTake this 100G reward.' },
                { kind: 'createNode', nodeId: 'take_potion', nodeType: 'rmva.item', position: { x: -160, y: 340 } },
                { kind: 'updateParams', nodeId: 'take_potion', fields: [{ index: 0, value: 1 }, { index: 1, value: 1 }, { index: 2, value: 0 }, { index: 3, value: 1 }] },
                { kind: 'createNode', nodeId: 'give_gold', nodeType: 'rmva.gold', position: { x: -160, y: 460 } },
                { kind: 'updateParams', nodeId: 'give_gold', fields: [{ index: 0, value: 0 }, { index: 1, value: 0 }, { index: 2, value: 100 }] },
                { kind: 'createNode', nodeId: 'mark_done', nodeType: 'rmva.switch', position: { x: -160, y: 580 } },
                { kind: 'updateParams', nodeId: 'mark_done', fields: [{ index: 0, value: 250 }, { index: 1, value: 250 }, { index: 2, value: 0 }] },
                { kind: 'createNode', nodeId: 'else_text', nodeType: 'rmva.text', position: { x: 160, y: 220 } },
                { kind: 'updateParams', nodeId: 'else_text', text: 'Please bring me a Potion!' },
                { kind: 'connect', edgeId: 'e_start', source: 'start_node', sourceHandle: 'out', target: 'check_potion' },
                { kind: 'connect', edgeId: 'e_then_1', source: 'check_potion', sourceHandle: 'then', target: 'then_text' },
                { kind: 'connect', edgeId: 'e_then_2', source: 'then_text', sourceHandle: 'out', target: 'take_potion' },
                { kind: 'connect', edgeId: 'e_then_3', source: 'take_potion', sourceHandle: 'out', target: 'give_gold' },
                { kind: 'connect', edgeId: 'e_then_4', source: 'give_gold', sourceHandle: 'out', target: 'mark_done' },
                { kind: 'connect', edgeId: 'e_else_1', source: 'check_potion', sourceHandle: 'else', target: 'else_text' }
              ]
            }
          }
        ]
      }
    }) as { status: string; planId: string; effects: { read: number; edit: number } };
    expect(preview2).toMatchObject({ status: 'preview', effects: { read: 0, edit: 1 } });

    const duringPreview2 = await callTool('rmva-support.event.graph.read', { documentId: npcDocId }) as {
      revision: string;
    };
    expect(duringPreview2.revision).toBe(npcGraphBefore.revision);

    const apply2 = await batchApplyTool.invoke({ planId: preview2.planId }) as { status: string };
    expect(apply2.status).toBe('completed');

    await saveRmvaProject(projectRoot);
    const savedMap038Hash = sha256(await readFile(map038NativePath));
    expect(savedMap038Hash).not.toBe(originalMap038Hash);

    const reopenedProject = await loadExistingRmvaProject(projectRoot);
    expect(reopenedProject.maps['38'].events.potion_npc).toMatchObject({ x: 5, y: 2 });
    const persistedEventJson = JSON.parse(
      await readFile(join(projectRoot, 'data', 'events', `${npcDocId}.event.json`), 'utf8')
    ) as { logic: { nodes: { type: string }[] } };
    expect(persistedEventJson.logic.nodes.map((n) => n.type)).toEqual(
      expect.arrayContaining(['start', 'rmva.if', 'rmva.text', 'rmva.item', 'rmva.gold', 'rmva.switch'])
    );

    const savedWithoutPotion = await executeExportedRmvaNpcWithRuby(map038NativePath, 'Alchemist', 0);
    expect(savedWithoutPotion).toEqual({
      messages: ['Please bring me a Potion!'],
      potionCount: 0,
      gold: 0,
      switch250: false
    });

    const savedWithPotion = await executeExportedRmvaNpcWithRuby(map038NativePath, 'Alchemist', 1);
    expect(savedWithPotion).toEqual({
      messages: ['Thank you for the Potion!\nTake this 100G reward.'],
      potionCount: 0,
      gold: 100,
      switch250: true
    });

    const historyRead1 = await callTool('map.history.read') as { revision: string; undoHeadToken: string | null };
    expect(historyRead1.undoHeadToken).not.toBeNull();
    await callTool('map.history.undo', {
      expectedRevision: historyRead1.revision,
      expectedHeadToken: historyRead1.undoHeadToken
    });

    const historyRead2 = await callTool('map.history.read') as { revision: string; undoHeadToken: string | null };
    expect(historyRead2.undoHeadToken).not.toBeNull();
    await callTool('map.history.undo', {
      expectedRevision: historyRead2.revision,
      expectedHeadToken: historyRead2.undoHeadToken
    });

    expect(store.project.maps['38'].events.potion_npc).toBeUndefined();
    expect(Object.keys(store.project.maps['38'].events)).toHaveLength(9);

    await saveRmvaProject(projectRoot);
    clearEventService();
    store.project = await loadExistingRmvaProject(projectRoot);
    expect(store.project.maps['38'].events.potion_npc).toBeUndefined();
    expect(Object.keys(store.project.maps['38'].events)).toHaveLength(9);

    const recoveredMap038 = await parseRvdata2<{
      ivars: { '@events': { entries: [number, { ivars: { '@name': string } }][] } };
    }>(map038NativePath);
    expect(recoveredMap038.ivars['@events'].entries).toHaveLength(9);
    expect(recoveredMap038.ivars['@events'].entries.some(([, ev]) => ev.ivars['@name'] === 'Alchemist')).toBe(false);
  }, 120_000);
});
