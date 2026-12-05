import { contentRevision, runEditOperation } from '@core/agent/editOperations';
import { canonicalProjectIdentity } from '@core/agent/projectDiscovery';
import type { ToolDefinition, ToolInvocationContext } from '@core/agent/ToolRegistry';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { projectExecutionBinding } from '@core/workspace/projectExecution';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { commandListToFlow } from './database/eventConvert';
import { COMMON_EVENT_PAGE_KEY, isCommandRecord, RmvaDatabaseCommandError, troopPageKey, type RmvaCommandTarget } from './database/eventDatabaseDrafts';
import { prepareDatabaseCommands, resolveDatabaseCommandTarget } from './database/eventDatabaseOwner';
import { dbCommandFields, dbCommandObject, dbCommandOffset, dbCommandRevision, dbCommandTarget, dbGraphBatch, parseDatabaseCommandTarget, parseDatabaseGraphCommand } from './database/eventDatabaseToolInput';
import { applyRmvaGraphCommands, readRmvaGraphProjection, rmvaGraphCatalog, rmvaGraphNodeSummary } from './database/eventGraphCommands';
import { rmvaNodeDefinitions } from './nodes/registerRmvaNodes';

const namespace = 'rmva-support.database.commands';
const pageLimit = 32;
const string = { type: 'string' };
const required = ['table', 'rowId', 'pageKey'];
const sequence = dbCommandObject({ commandIndex: { type: 'integer', minimum: 0 }, text: { type: 'string', maxLength: 4096 },
  fields: dbCommandFields }, ['commandIndex']);
const catalog = () => rmvaGraphCatalog(rmvaNodeDefinitions());

export function createRmvaDatabaseCommandTools(projectPath: string): ToolDefinition[] {
  const store = useProjectStore();
  const database = useDatabaseStore();
  const project = store.project;
  const projectId = canonicalProjectIdentity(projectPath);
  const provider = pluginRegistry.getPlugin('rmva-support');
  if (project.templateId !== 'rmva' || !provider) return [];
  const bindingIsCurrent = projectExecutionBinding();
  const current = (context?: ToolInvocationContext) => {
    context?.signal?.throwIfAborted();
    if (!projectId || store.project !== project || canonicalProjectIdentity(project.projectPath) !== projectId
      || project.templateId !== 'rmva' || pluginRegistry.getPlugin('rmva-support') !== provider
      || context?.isCurrentProject?.() === false) throw new RmvaDatabaseCommandError('The RMVA database project or provider changed');
  };
  const load = async (target: RmvaCommandTarget, context?: ToolInvocationContext) => {
    current(context);
    const basis = database.database;
    const commands = resolveDatabaseCommandTarget(target).commands;
    const exact = JSON.stringify(commands);
    const dbRevision = await database.getRowRevision();
    const revision = await contentRevision([target.table, target.rowId, target.pageKey, dbRevision]);
    current(context);
    if (database.database !== basis || JSON.stringify(resolveDatabaseCommandTarget(target).commands) !== exact)
      throw new RmvaDatabaseCommandError('Database commands changed; read again');
    return { commands, exact, dbRevision, revision };
  };
  const snapshot = async (keys: readonly string[]) => {
    current();
    const fields: Readonly<Record<string, unknown>> = JSON.parse(JSON.stringify(Object.fromEntries(keys.map(key => {
      const [table, id]: [string, string] = JSON.parse(key);
      return [key, database.getRow(table, id) ?? null];
    }))));
    const revision = await database.getRowRevision();
    current();
    return { fields, revision };
  };
  const referenceExists = (target: RmvaCommandTarget, source: string, id: number): boolean => {
    if (source === 'maps') return Object.values(project.maps).some(map => map.formatData?.rmvaMapId === id);
    if (source === 'events') return false;
    if (source === 'pictures') return id >= 1 && id <= 100;
    if (source === 'switches' || source === 'variables') {
      const names = database.getRow('system', '1')?.[source];
      return Array.isArray(names) && id >= 1 && id <= names.length;
    }
    if (source === 'troopMembers') {
      const members = target.table === 'troops' ? database.getRow('troops', target.rowId)?.members : undefined;
      return Array.isArray(members) && id >= 0 && id < members.length;
    }
    const row = database.getRow(source, String(id));
    return row !== undefined && row.__deleted !== true;
  };
  const tool = { owner: 'rmva-support', majorVersion: 1, scope: 'project' } as const;
  return [
    { ...tool, name: `${namespace}.catalog`, effect: 'read', audience: 'readers',
      description: 'Read the supported native command nodes, field types and output handles. Opaque commands can be retained but not authored.',
      inputSchema: dbCommandObject({ offset: dbCommandOffset }, []),
      async invoke(args, context) {
        current(context);
        const offset = typeof args.offset === 'number' ? args.offset : 0;
        const entries = [...catalog()].map(([type, entry]) => ({ ...rmvaGraphNodeSummary(entry.node, { code: entry.code, indent: 0, parameters: entry.defaults }), type, name: entry.name, id: undefined, position: undefined }));
        return { entries: entries.slice(offset, offset + pageLimit), nextOffset: offset + pageLimit < entries.length ? offset + pageLimit : null };
      } },
    { ...tool, name: `${namespace}.read`, effect: 'read', audience: 'readers', codeModeOnly: true,
      description: 'List page keys of a common event or troop by table and rowId. Include pageKey to read graph nodes and edges with sequence commandIndex values. Subsequent offsets require the exact revision from the first page.',
      inputSchema: dbCommandObject({ ...dbCommandTarget, offset: dbCommandOffset, expectedRevision: dbCommandRevision }, ['table', 'rowId']),
      async invoke(args, context) {
        current(context);
        if (args.pageKey === undefined) {
          const target = parseDatabaseCommandTarget({ ...args, pageKey: COMMON_EVENT_PAGE_KEY });
          const row = database.getRow(target.table, target.rowId);
          if (!row || row.__deleted === true) throw new RmvaDatabaseCommandError('The database row is missing or deleted');
          const pages = target.table === 'common_events' ? [{ pageKey: COMMON_EVENT_PAGE_KEY, pageIndex: 0 }]
            : Array.isArray(row.pages) ? row.pages.flatMap((page: unknown, index) =>
              isCommandRecord(page) ? [{ pageKey: troopPageKey(page, index), pageIndex: index }] : []) : [];
          return { table: target.table, rowId: target.rowId, pages };
        }
        const target = parseDatabaseCommandTarget(args);
        const { commands, revision, dbRevision } = await load(target, context);
        const offset = typeof args.offset === 'number' ? args.offset : 0;
        if ((offset || args.expectedRevision !== undefined) && args.expectedRevision !== revision)
          throw new RmvaDatabaseCommandError('Database command revision changed; restart at offset zero');
        const flow = commandListToFlow(commands);
        const projection = readRmvaGraphProjection(flow);
        const nodes = flow.nodes.slice(offset, offset + pageLimit);
        const ids = new Set(nodes.map(node => node.id));
        return { ...target, revision, databaseRevision: dbRevision, ...database.readRowHistoryHeads(),
          nodes: nodes.map(node => {
            const commandIndex = projection.nodeCommandIndices.get(node.id);
            return { ...rmvaGraphNodeSummary(node, commandIndex === undefined ? undefined : projection.commands[commandIndex]), commandIndex };
          }), edges: flow.edges.filter(edge => ids.has(edge.source)),
          nextOffset: offset + pageLimit < flow.nodes.length ? offset + pageLimit : null };
      } },
    { ...tool, name: `${namespace}.edit`, effect: 'edit', audience: 'specialist', audited: true, persistence: 'draftApplied', batchPlan: 'allow', codeModeOnly: true,
      description: 'Apply an atomic native graph batch, or edit text and typed parameters by sequence commandIndex. Both use the same native command validator and shared database undo/redo. Supply the exact page revision from read; save with the normal project save.',
      inputSchema: { anyOf: [
        dbCommandObject({ ...dbCommandTarget, expectedRevision: dbCommandRevision, operationId: string, commands: dbGraphBatch }, [...required, 'expectedRevision', 'commands']),
        dbCommandObject({ ...dbCommandTarget, expectedRevision: dbCommandRevision, operationId: string, sequence }, [...required, 'expectedRevision', 'sequence'])
      ] },
      async invoke(args, context) {
        const target = parseDatabaseCommandTarget(args);
        const check = () => {
          current(context);
          if (!bindingIsCurrent()) throw new RmvaDatabaseCommandError('The RMVA database project binding expired');
        };
        check();
        const { operationId, ...request } = args;
        return runEditOperation(projectPath, { tool: `${namespace}.edit`, request, operationId, context, prepare: async () => {
          check();
          const draft = await load(target, context);
          if (draft.revision !== args.expectedRevision) throw new RmvaDatabaseCommandError('Database command revision changed; read again before editing');
          const flow = commandListToFlow(draft.commands);
          const projection = readRmvaGraphProjection(flow);
          let edits;
          if (Array.isArray(args.commands)) edits = args.commands.map(parseDatabaseGraphCommand);
          else {
            const entry = args.sequence;
            if (!isCommandRecord(entry)) throw new RmvaDatabaseCommandError('Expected a sequence command edit');
            const match = [...projection.nodeCommandIndices].find(([, index]) => index === entry.commandIndex);
            if (!match) throw new RmvaDatabaseCommandError('Sequence index must identify an editable command header');
            edits = [parseDatabaseGraphCommand({ kind: 'updateParams', nodeId: match[0], fields: entry.fields, text: entry.text })];
          }
          const updated = applyRmvaGraphCommands(flow, edits, catalog(), (source, id) => referenceExists(target, source, id));
          const nextProjection = readRmvaGraphProjection(updated);
          const originalIds = new Set(flow.nodes.map(node => node.id));
          for (const node of updated.nodes) {
            if (originalIds.has(node.id)) continue;
            const command = nextProjection.commands[nextProjection.nodeCommandIndices.get(node.id) ?? -1];
            const fields = rmvaGraphNodeSummary(node, command).fields;
            for (const field of fields) {
              if (field.kind !== 'reference') continue;
              const value = field.value;
              if (!field.specials?.some(option => option.value === value) && (typeof value !== 'number' || !referenceExists(target, field.source, value))) {
                throw new RmvaDatabaseCommandError(`Native command ${command?.code} has a missing ${field.source} reference`);
              }
            }
          }
          const next = nextProjection.commands;
          const prepared = await prepareDatabaseCommands(target, { commands: draft.exact, revision: draft.dbRevision }, next);
          return { objectRef: { projectId, kind: 'databaseRows', ...target }, before: prepared.before, after: prepared.after,
            persistence: 'memory', read: () => snapshot(Object.keys(prepared.after.fields)), apply: async () => { check(); prepared.apply(); } };
        } });
      } }
  ];
}
