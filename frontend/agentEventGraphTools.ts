import { contentRevision, runEditOperation, type OperationSnapshot } from '@core/agent/editOperations';
import { canonicalProjectIdentity } from '@core/agent/projectDiscovery';
import type { ToolDefinition, ToolInvocationContext } from '@core/agent/ToolRegistry';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { getProjectEventService } from '@core/services/EventFileService';
import { inspectEventGraphView } from '@core/components/EventLogicEditor.vue';
import { projectMapHistory } from '@core/services/mapHistoryOwner';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import type { EventDefinition } from '@core/types/eventFile';
import { applyRmvaGraphCommands, MAX_RMVA_GRAPH_COMMANDS, readRmvaGraphProjection, rmvaGraphCatalog, rmvaGraphNodeSummary, type RmvaGraphCommand } from './database/eventGraphCommands';
import { rmvaNodeDefinitions } from './nodes/registerRmvaNodes';
import { rmvaEventGraphView } from './eventGraphView';
import { pageGraph } from './database/eventPage';

const namespace = 'rmva-support.event.graph';
const pageLimit = 32;
const name = { type: 'string', pattern: '^[a-zA-Z0-9_.:-]{1,160}$' };
const edgeId = { type: 'string', minLength: 1, maxLength: 384 };
const documentIdSchema = { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,160}$' };
const revisionSchema = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const integer = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
const object = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required, additionalProperties: false });
const position = object({ x: { type: 'number' }, y: { type: 'number' } }, ['x', 'y']);
const flag = { type: 'boolean' };
const variant = (kind: RmvaGraphCommand['kind'], fields: Record<string, unknown>, required: string[]) => object({ kind: { const: kind }, ...fields }, ['kind', ...required]);
const batch = { type: 'array', minItems: 1, maxItems: MAX_RMVA_GRAPH_COMMANDS, items: { anyOf: [
  variant('createNode', { nodeId: name, nodeType: name, position }, ['nodeId', 'nodeType', 'position']),
  variant('deleteNode', { nodeId: name }, ['nodeId']),
  variant('setPosition', { nodeId: name, position }, ['nodeId', 'position']),
  variant('updateParams', { nodeId: name, fields: { type: 'array', minItems: 1, maxItems: 16, items: object({ index: integer(0,63),
    value: { anyOf: [{ type: 'string', maxLength: 4096 }, { type: 'integer' }, flag] } }, ['index', 'value']) }, text: { type: 'string', maxLength: 4096 } }, ['nodeId']),
  variant('setElse', { nodeId: name, enabled: flag }, ['nodeId', 'enabled']),
  variant('setChoices', { nodeId: name, labels: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'string', minLength: 1, maxLength: 255 } }, cancel: integer(0,5) }, ['nodeId', 'labels', 'cancel']),
  variant('setBattleResults', { nodeId: name, win: flag, escape: flag, lose: flag }, ['nodeId', 'win', 'escape', 'lose']),
  variant('connect', { edgeId: name, source: name, sourceHandle: name, target: name }, ['edgeId', 'source', 'sourceHandle', 'target']),
  variant('disconnect', { edgeId }, ['edgeId'])
] } };
const snapshot = (document: EventDefinition, revision: string): OperationSnapshot => ({ revision, fields: { '/logic': document.logic, '/metadata/version': document.metadata.version } });

function offsetOf(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 2048) throw new Error('Invalid graph inspection offset');
  return value;
}

export function createRmvaEventGraphTools(projectPath: string): ToolDefinition[] {
  const store = useProjectStore();
  const db = useDatabaseStore();
  const project = store.project;
  const projectId = canonicalProjectIdentity(projectPath);
  const provider = pluginRegistry.getPlugin('rmva-support');
  if (project.templateId !== 'rmva' || !provider) return [];
  const service = getProjectEventService(projectPath, project.templateId);
  const history = projectMapHistory();
  if (typeof service.prepareDraftMutation !== 'function' || typeof history.recordTransaction !== 'function') return [];
  const current = (context?: ToolInvocationContext) => {
    context?.signal?.throwIfAborted();
    if (!projectId || canonicalProjectIdentity(store.project.projectPath) !== projectId || store.project !== project || store.project.templateId !== 'rmva'
      || pluginRegistry.getPlugin('rmva-support') !== provider || context?.isCurrentProject?.() === false) throw new Error('VX Ace event graph project or provider changed');
  };
  const location = (id: string) => {
    for (const [mapId, map] of Object.entries(project.maps)) {
      for (const [eventId, event] of Object.entries(map.events ?? {})) {
        const pageIndex = event.pages?.findIndex(page => page.documentId === id) ?? -1;
        if (pageIndex >= 0 || (!event.pages?.length && event.eventId === id)) return { mapId, eventId, pageIndex: Math.max(0,pageIndex) };
      }
    }
    return null;
  };
  const load = async (id: unknown, context?: ToolInvocationContext) => {
    current(context);
    if (typeof id !== 'string' || !new RegExp(documentIdSchema.pattern).test(id)) throw new Error('Invalid event document ID');
    const page = location(id);
    if (!page && !/^common-[1-9][0-9]*$/.test(id)) throw new Error('No active VX Ace event page or common event owns this document');
    const document = await service.loadEventData(id);
    current(context);
    if (!document || document.metadata.id !== id || JSON.stringify(page) !== JSON.stringify(location(id))) throw new Error('VX Ace event page changed or is missing');
    return { id, page, document };
  };
  const writable = (id: string, revision: string) => {
    const view = rmvaEventGraphView(project, provider, id);
    if (store.activeEventId !== id && !view) return undefined;
    if (!view?.canInstall(revision)) throw new Error('The open VX Ace event editor is dirty, busy, or stale; save or reopen before editing');
    return view;
  };
  const catalog = () => rmvaGraphCatalog(rmvaNodeDefinitions());
  const persistDraft = async (id: string, basis: EventDefinition, expectedPage: ReturnType<typeof location>, target: EventDefinition, before: string, after: string,
    context?: ToolInvocationContext, installed?: () => void) => {
    current(context);
    writable(id, before);
    const install = await service.prepareDraftMutation([{ documentId: id, definition: target }]);
    const latest = await load(id, context);
    if (JSON.stringify(latest.document) !== JSON.stringify(basis) || JSON.stringify(latest.page) !== JSON.stringify(expectedPage)) throw new Error('VX Ace event revision or page changed during the edit');
    const view = writable(id, before);
    if (!view && installed && history.readHeads().busy) throw new Error('Finish the active map edit before changing this page');
    if (view && !installed) throw new Error('Close the VX Ace event editor before replaying its map history');
    // The draft mutation checks the buffer stamp and installs synchronously;
    // there is no await between the live editor guard and the write.
    install();
    if (view) view.install(target, after);
    else installed?.();
    store.bumpResourceVersion();
  };
  const metadata = { owner: 'rmva-support', majorVersion: 1, scope: 'project' } as const;
  const viewActions = (['undo', 'redo', 'save', 'setTrigger'] as const).map((action): ToolDefinition => ({
    ...metadata, name: `${namespace}.${action}`, effect: 'edit', persistence: 'draftApplied', audience: 'specialist',
    ...(action === 'setTrigger' ? { batchPlan: 'allow' as const, codeModeOnly: true as const } : {}),
    description: action === 'save'
      ? 'Save the exact open page through its editor, including unsaved page settings. A clean page stages no edit. Project save is separate.'
      : action === 'setTrigger' ? 'Set the exact map event page trigger (0 action, 1 player touch, 2 event touch, 3 autorun, 4 parallel). When the page is mounted in the editor, pass `expectedViewRevision` (from `read`) and follow with `save`; when the page is NOT mounted, you may omit `expectedViewRevision` and update the draft directly using `expectedRevision` alone.'
        : `${action === 'undo' ? 'Undo' : 'Redo'} one step of the exact open page editor history. Closed page transactions use map history.`,
    inputSchema: object({
      documentId: documentIdSchema,
      expectedRevision: revisionSchema,
      expectedViewRevision: revisionSchema,
      ...(action === 'setTrigger' ? { trigger: integer(0, 4) } : {})
    },
    action === 'setTrigger'
      ? ['documentId', 'expectedRevision', 'trigger']
      : ['documentId', 'expectedRevision', 'expectedViewRevision']),
    async invoke(args, context) {
      const { expectedRevision, expectedViewRevision } = args;
      if (typeof expectedRevision !== 'string') throw new Error('Invalid event editor revision');
      const { id, page, document } = await load(args.documentId, context);
      const revision = await contentRevision(document);
      const view = rmvaEventGraphView(project, provider, id);
      const editor = view?.install.actions?.inspect();
      const pageRevision = editor && await contentRevision([id, page, editor.viewRevision]);

      // Headless / unmounted fallback for setTrigger: when no editor view is mounted for this page
      // and expectedViewRevision is omitted, mutate the draft directly using expectedRevision.
      if (action === 'setTrigger' && (!view || store.activeEventId !== id) && expectedViewRevision === undefined) {
        const { trigger } = args;
        if (!page || typeof trigger !== 'number' || !Number.isInteger(trigger) || trigger < 0 || trigger > 4) {
          throw new Error('A VX Ace map event page and native trigger 0–4 are required');
        }
        if (revision !== expectedRevision) {
          throw new Error('VX Ace event revision changed; read before editing');
        }
        const native = pageGraph(document.templateData?.page);
        if (!native) throw new Error('The native page settings are not loaded');
        if (native.ivars?.['@trigger'] === trigger) {
          return { documentId: id, changed: false, revision, persistence: 'none' };
        }
        const target: EventDefinition = {
          ...document,
          templateData: {
            ...document.templateData,
            page: { ...native, ivars: { ...native.ivars, '@trigger': trigger } }
          }
        };
        const after = await contentRevision(target);
        await persistDraft(id, document, page, target, revision, after, context);
        return { documentId: id, changed: true, revision: after, persistence: 'draftApplied' };
      }

      if (typeof expectedViewRevision !== 'string') throw new Error('Invalid event editor revision');
      const basis = { expectedRevision, expectedViewRevision: editor?.viewRevision ?? '' };
      const assertCurrent = (saving?: true) => {
        current(context);
        if (!view || store.activeEventId !== id) {
          throw new Error(`No editor view is mounted for documentId='${id}'. Call locator.fromElement (kind:"page") -> locator.reveal first, then read again to obtain editor.viewRevision.`);
        }
        if (rmvaEventGraphView(project, provider, id) !== view
          || JSON.stringify(page) !== JSON.stringify(location(id))) throw new Error('The exact VX Ace page editor changed');
        if (!view.canInstall({ ...basis, saving })) throw new Error('The VX Ace page editor is busy or stale');
      };
      assertCurrent();
      const actions = view?.install.actions;
      if (revision !== expectedRevision || expectedViewRevision !== pageRevision || !actions)
        throw new Error('The VX Ace page editor is dirty, busy, or stale; read the exact editor revision first');
      if (action === 'save') return { documentId: id, ...await actions.save({ ...basis, assertCurrent, nativeAuthority: context?.nativeAuthority }) };
      let changed: boolean;
      if (action === 'setTrigger') {
        const { trigger } = args;
        if (!page || !actions.editSettings || typeof trigger !== 'number' || !Number.isInteger(trigger) || trigger < 0 || trigger > 4)
          throw new Error('An open VX Ace map event page and native trigger 0–4 are required');
        changed = actions.editSettings(settings => {
          const native = pageGraph(settings);
          if (!native) throw new Error('The native page settings are not loaded');
          return native.ivars?.['@trigger'] === trigger ? settings : { ...native, ivars: { ...native.ivars, '@trigger': trigger } };
        });
      } else changed = actions.history(action);
      return { documentId: id, changed, revision, persistence: changed ? 'draftApplied' : 'none' };
    }
  }));
  return [
    { ...metadata, name: `${namespace}.catalog`, effect: 'read', persistence: 'none', audience: 'readers',
      description: 'List supported VX Ace command nodes, native parameter fields, and default output handles. Branch topology uses setElse/setChoices/setBattleResults; opaque commands are retained and cannot be authored.',
      inputSchema: object({ offset: integer(0, 2048) }, []),
      async invoke(args, context) {
        current(context);
        const offset = offsetOf(args.offset);
        const entries = [...catalog()].map(([type, entry]) => ({ ...rmvaGraphNodeSummary(entry.node, { code: entry.code, indent: 0, parameters: entry.defaults }), type, name: entry.name, id: undefined, position: undefined }));
        return { entries: entries.slice(offset, offset + pageLimit), nextOffset: offset + pageLimit < entries.length ? offset + pageLimit : null };
      } },
    { ...metadata, name: `${namespace}.read`, effect: 'read', persistence: 'none', audience: 'readers', codeModeOnly: true,
      description: 'Read live VX Ace event draft topology and editable native fields. Use documentId from project discovery. Use expectedRevision from this read for subsequent offsets and edits.',
      inputSchema: object({ documentId: documentIdSchema, offset: integer(0,2048), expectedRevision: revisionSchema }, ['documentId']),
      async invoke(args, context) {
        const { document, id, page } = await load(args.documentId, context);
        const revision = await contentRevision(document);
        current(context);
        if (JSON.stringify(page) !== JSON.stringify(location(id))) throw new Error('VX Ace event page changed');
        const offset = offsetOf(args.offset);
        if ((offset > 0 || args.expectedRevision !== undefined) && args.expectedRevision !== revision) throw new Error('VX Ace graph revision changed; restart at offset zero');
        const projection = readRmvaGraphProjection(document.logic);
        const selected = document.logic.nodes.slice(offset, offset + pageLimit);
        const ids = new Set(selected.map(node => node.id));
        const editor = offset === 0 && store.activeEventId === id ? inspectEventGraphView(rmvaEventGraphView(project, provider, id), revision) : undefined;
        const viewRevision = editor && await contentRevision([id, page, editor.viewRevision]);
        current(context);
        if (JSON.stringify(page) !== JSON.stringify(location(id))) throw new Error('VX Ace event page changed');
        return { documentId: id, page, revision, openInEditor: store.activeEventId === id,
          editor: editor && { ...editor, viewRevision },
          ...(!editor ? { editorHint: 'Editor view is not mounted for this page. To call setTrigger/save/undo/redo, first call locator.fromElement (kind:"page") -> locator.reveal, then call read again to get editor.viewRevision.' } : {}),
          nodes: selected.map(node => rmvaGraphNodeSummary(node, projection.commands[projection.nodeCommandIndices.get(node.id) ?? -1])),
          edges: document.logic.edges.filter(edge => ids.has(edge.source)).map(({ id, source, sourceHandle, target, targetHandle }) => ({ id, source, sourceHandle, target, targetHandle })),
          nextOffset: offset + pageLimit < document.logic.nodes.length ? offset + pageLimit : null };
      } },
    { ...metadata, name: `${namespace}.apply`, effect: 'edit', persistence: 'draftApplied', audience: 'specialist', audited: true, batchPlan: 'allow', codeModeOnly: true,
      description: 'Apply 1–32 VX Ace event graph edits atomically. Every node must remain reachable; use disconnect/connect in one batch to splice a native sibling order or branch. Only one incoming `in` and one outgoing edge per output; branch markers must exist. updateParams uses native field indices (discriminators first); setChoices maps branch bodies by slot and sets cancel action (5 adds a cancel branch). A clean open editor receives the edit in its own undo history; otherwise a closed page uses map undo history. Save/export separately.',
      inputSchema: object({ documentId: documentIdSchema, expectedRevision: revisionSchema, operationId: { type: 'string' }, commands: batch }, ['documentId', 'expectedRevision', 'commands']),
      async invoke(args, context) {
        current(context);
        const { operationId, ...request } = args;
        if (!Array.isArray(args.commands) || typeof args.expectedRevision !== 'string') throw new Error('Invalid VX Ace graph batch');
        return runEditOperation(projectPath, { operationId, tool: `${namespace}.apply`, request, context, prepare: async () => {
          const { id, document, page } = await load(args.documentId, context);
          const revision = await contentRevision(document);
          if (revision !== args.expectedRevision) throw new Error('VX Ace graph revision changed; read before editing');
          writable(id, revision);
          const references = (source: string, target: number): boolean => {
            if (source === 'maps') return !!project.maps[String(target)];
            if (source === 'events') return !!page && !!project.maps[page.mapId]?.events[String(target)];
            if (source === 'switches' || source === 'variables') {
              const names = db.getRow('system', '1')?.[source];
              if (Array.isArray(names)) return target >= 1 && target <= names.length;
            }
            // These are interpreter slots, not database primary keys.
            if (source === 'troopMembers') return target >= 0 && target <= 7;
            return !!db.getRow(source, String(target));
          };
          const updated = { ...document, logic: applyRmvaGraphCommands(document.logic, args.commands as RmvaGraphCommand[], catalog(), references),
            metadata: { ...document.metadata, version: document.metadata.version + 1, updatedAt: new Date().toISOString() } };
          const afterRevision = await contentRevision(updated);
          return { objectRef: { projectId, kind: 'page', documentId: id, ...page }, before: snapshot(document, revision),
            after: snapshot(updated, afterRevision), persistence: 'memory',
            read: async () => {
              const live = await service.loadEventData(id);
              return live ? snapshot(live, await contentRevision(live)) : null;
            },
            apply: () => persistDraft(id, document, page, updated, revision, afterRevision, context, () => history.recordTransaction({
              undo: () => persistDraft(id, updated, page, document, afterRevision, revision), redo: () => persistDraft(id, document, page, updated, revision, afterRevision)
            })) };
        } });
      } }, ...viewActions
  ];
}
