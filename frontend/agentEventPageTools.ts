import type { ToolDefinition, ToolInvocationContext } from '@core/agent/ToolRegistry';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { useProjectStore } from '@core/store/useProjectStore';
import { createRmvaPageViewOwner, RmvaPageViewError } from './eventPageView';

const namespace = 'rmva-support.event.pages';
const key = { type: 'string', minLength: 1, maxLength: 192 };
const documentKey = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,192}$' };
const revision = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const targetFields = { mapId: key, eventId: key };
const basisFields = { ...targetFields, documentId: documentKey, expectedRevision: revision, expectedViewRevision: revision };
const schema = (properties: Readonly<Record<string, unknown>>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

function pageTarget({ mapId, eventId }: Record<string, unknown>) {
  if (typeof mapId !== 'string' || typeof eventId !== 'string') throw new RmvaPageViewError('A VX Ace map and event identity are required');
  return { mapId, eventId };
}

function editorBasis({ documentId, expectedRevision, expectedViewRevision }: Record<string, unknown>) {
  if (typeof documentId !== 'string' || typeof expectedRevision !== 'string' || typeof expectedViewRevision !== 'string')
    throw new RmvaPageViewError('The exact open document and both revisions are required');
  return { documentId, expectedRevision, expectedViewRevision };
}

export function createRmvaEventPageTools(projectPath: string): ToolDefinition[] {
  const store = useProjectStore();
  const project = store.project;
  const provider = pluginRegistry.getPlugin('rmva-support');
  if (project.templateId !== 'rmva' || !provider) return [];
  const owner = (context?: ToolInvocationContext) => {
    if (store.project !== project || provider !== pluginRegistry.getPlugin('rmva-support')) throw new RmvaPageViewError('The VX Ace project or provider changed');
    return createRmvaPageViewOwner(projectPath, context);
  };
  const metadata = { owner: 'rmva-support', majorVersion: 1, scope: 'project' } as const;
  return [
    { ...metadata, name: `${namespace}.read`, effect: 'read', audience: 'readers', persistence: 'none', codeModeOnly: true,
      description: 'List VX Ace event pages in display order by stable document ID. If this event is open, also read the exact mounted editor revision and graph or legacy mode. For create, duplicate, reorder and delete use map.authoring.apply with page commands.',
      inputSchema: schema(targetFields), async invoke(args, context) { return owner(context).read(pageTarget(args)); } },
    { ...metadata, name: `${namespace}.select`, effect: 'edit', audience: 'navigation', persistence: 'draftApplied',
      description: 'Select a sibling by exact targetDocumentId in the open VX Ace event editor. Pass documentId and both revisions from pages.read for the currently open page. A dirty prior page is saved through the editor before leaving; project save is separate.',
      inputSchema: schema({ ...basisFields, targetDocumentId: documentKey }),
      async invoke(args, context) {
        if (typeof args.targetDocumentId !== 'string') throw new RmvaPageViewError('The destination page document is required');
        return owner(context).select(pageTarget(args), args.targetDocumentId, editorBasis(args));
      } },
    { ...metadata, name: `${namespace}.switchView`, effect: 'read', audience: 'navigation', persistence: 'none',
      description: 'Switch the open VX Ace page to graph or legacy display, without saving or altering the command list. Pass the exact mounted page basis from pages.read.',
      inputSchema: schema({ ...basisFields, mode: { enum: ['graph', 'legacy'] } }),
      async invoke(args, context) {
        if (args.mode !== 'graph' && args.mode !== 'legacy') throw new RmvaPageViewError('Expected graph or legacy view');
        return owner(context).switchView(pageTarget(args), args.mode, editorBasis(args));
      } }
  ];
}
