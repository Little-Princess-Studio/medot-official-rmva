import { contentRevision } from '@core/agent/editOperations';
import type { ToolInvocationContext } from '@core/agent/ToolRegistry';
import type { EventLogicDraftView } from '@core/components/EventLogicEditor.vue';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { getProjectEventService } from '@core/services/EventFileService';
import { useProjectStore, type GameProject } from '@core/store/useProjectStore';
import { assertProjectWritable } from '@core/workspace/projectExecution';
import { DOCUMENT_KEY, documentIds, lookup } from './agentNativeMapDraft';

export type RmvaPageTarget = { readonly mapId: string; readonly eventId: string };
export type RmvaPageViewMode = 'graph' | 'legacy';
export type RmvaPageEditorBasis = { readonly documentId: string; readonly expectedRevision: string; readonly expectedViewRevision: string };
type PageBinding = {
  readonly documentId: string;
  readonly provider: object | undefined;
  readonly view: EventLogicDraftView;
  readonly ready: () => boolean;
  readonly presentation: { readonly read: () => RmvaPageViewMode; readonly set: (mode: RmvaPageViewMode) => void };
  readonly setBusy: (busy: boolean) => void;
};
const mounted = new WeakMap<GameProject, PageBinding>();
const working = new WeakSet<PageBinding>();

export class RmvaPageViewError extends Error {
  readonly name = 'RmvaPageViewError';
}

export function registerRmvaPageView(project: GameProject, binding: PageBinding): () => void {
  mounted.set(project, binding);
  return () => { if (mounted.get(project) === binding) mounted.delete(project); };
}

export function createRmvaPageViewOwner(projectPath: string, context?: ToolInvocationContext) {
  const store = useProjectStore();
  const project = store.project;
  const provider = pluginRegistry.getPlugin('rmva-support');
  const service = getProjectEventService(projectPath, project.templateId);

  function current(): void {
    context?.signal?.throwIfAborted();
    if (store.project !== project || project.projectPath !== projectPath || provider !== pluginRegistry.getPlugin('rmva-support')
      || context?.isCurrentProject?.() === false) throw new RmvaPageViewError('The VX Ace project or provider changed');
  }

  function placement(target: RmvaPageTarget) {
    current();
    const map = lookup(project.maps, target.mapId);
    const event = map && lookup(map.events, target.eventId);
    if (!event) throw new RmvaPageViewError('The VX Ace event is missing');
    return event;
  }

  function capture(target: RmvaPageTarget, id: string | null) {
    const event = placement(target);
    const ids = documentIds(event);
    const binding = mounted.get(project);
    const mapId = store.currentMapId;
    if (!id || !DOCUMENT_KEY.test(id) || !ids.includes(id) || store.activeEventId !== id
      || binding?.documentId !== id || binding.provider !== provider || !binding.ready()) return undefined;
    const actions = binding.view.install.actions;
    if (!actions) return undefined;
    const inspection = actions.inspect();
    const mode = binding.presentation.read();
    const anchor = () => {
      if (mounted.get(project) !== binding || store.activeEventId !== id || store.currentMapId !== mapId || !binding.ready()
        || JSON.stringify(documentIds(placement(target))) !== JSON.stringify(ids) || binding.presentation.read() !== mode)
        throw new RmvaPageViewError('The exact VX Ace page selection changed');
    };
    return { id, ids, binding, actions, inspection, mode, anchor };
  }

  async function exact(target: RmvaPageTarget, id: string | null) {
    const page = capture(target, id);
    if (!page || working.has(page.binding)) return undefined;
    const document = await service.loadEventData(page.id);
    if (!document || document.metadata.id !== page.id) return undefined;
    const [revision, viewRevision] = await Promise.all([
      contentRevision(document), contentRevision([target.mapId, target.eventId, page.ids, page.id, page.mode, page.inspection.viewRevision])
    ]);
    page.anchor();
    if (working.has(page.binding) || !page.binding.view.canInstall({ expectedRevision: revision, expectedViewRevision: page.inspection.viewRevision })) return undefined;
    return { ...page, revision, viewRevision };
  }

  async function usePage(target: RmvaPageTarget, basis?: RmvaPageEditorBasis) {
    const page = await exact(target, basis?.documentId ?? store.activeEventId);
    if (!page || working.has(page.binding) || (basis && (basis.expectedRevision !== page.revision || basis.expectedViewRevision !== page.viewRevision)))
      throw new RmvaPageViewError('The VX Ace page editor is busy or stale; read the exact open page again');
    page.anchor();
    const opened = { expectedRevision: page.revision, expectedViewRevision: page.inspection.viewRevision };
    const assertDraft = (expected: typeof opened, saving?: true) => {
      page.anchor();
      if (!page.binding.view.canInstall({ ...expected, saving })) throw new RmvaPageViewError('The VX Ace page editor changed');
    };
    assertDraft(opened);
    return { ...page, opened, assertDraft };
  }

  async function withSavedPage<T>(target: RmvaPageTarget, request: {
    readonly basis?: RmvaPageEditorBasis;
    readonly destination?: string;
    readonly validate?: (page: { readonly ids: readonly string[]; readonly documentId: string }) => void;
    readonly apply: (page: { readonly ids: readonly string[]; readonly documentId: string; readonly assertCurrent: () => void }) => Promise<T>;
  }) {
    const page = await usePage(target, request.basis);
    if (working.has(page.binding)) throw new RmvaPageViewError('The VX Ace page editor is busy');
    working.add(page.binding);
    page.binding.setBusy(true);
    try {
      request.validate?.({ ids: page.ids, documentId: page.id });
      if (request.destination !== undefined) {
        if (!DOCUMENT_KEY.test(request.destination) || !page.ids.includes(request.destination)
          || (await service.loadEventData(request.destination))?.metadata.id !== request.destination)
          throw new RmvaPageViewError('The destination document is not a live page of this event');
      }
      const assertCurrent = (saving?: true) => { assertProjectWritable(); page.assertDraft(page.opened, saving); };
      assertCurrent();
      const saved = await page.actions.save({ ...page.opened, assertCurrent, nativeAuthority: context?.nativeAuthority });
      // The core save supplies the true new document revision; take the live
      // editor inspection only after it confirms that draft is now clean.
      const after = page.actions.inspect();
      const expected = { expectedRevision: saved.revision, expectedViewRevision: saved.changed ? after.viewRevision : page.opened.expectedViewRevision };
      page.assertDraft(expected);
      if (after.dirty) throw new RmvaPageViewError('The VX Ace page was edited during navigation');
      const release = page.actions.reserveInstall();
      try {
        const result = await request.apply({ ids: page.ids, documentId: page.id, assertCurrent: () => {
          assertProjectWritable(); page.assertDraft(expected, true);
        } });
        return { result, saved };
      } finally { release(); }
    } finally {
      working.delete(page.binding);
      page.binding.setBusy(false);
    }
  }

  return {
    withSavedPage,
    present(target: RmvaPageTarget, mode: RmvaPageViewMode) {
      // A local click needs no asynchronous document read: it only changes the
      // presentation of this still-mounted selection. Agent calls require a basis.
      const page = capture(target, store.activeEventId);
      if (!page || working.has(page.binding)) throw new RmvaPageViewError('The VX Ace page editor is busy or stale');
      page.anchor();
      page.binding.presentation.set(mode);
    },
    async read(target: RmvaPageTarget) {
      const event = placement(target);
      const pages = event.pages?.length ? event.pages.map(page => ({ ...page }))
        : [{ documentId: event.eventId, pageIndex: 0, triggerType: event.triggerType, hasCondition: false }];
      const page = await exact(target, store.activeEventId);
      if (placement(target) !== event || JSON.stringify(documentIds(event)) !== JSON.stringify(pages.map(entry => entry.documentId)))
        throw new RmvaPageViewError('The VX Ace event pages changed');
      return { ...target, pages, editor: page ? { documentId: page.id, mode: page.mode, dirty: page.inspection.dirty,
        revision: page.revision, viewRevision: page.viewRevision } : null };
    },
    async switchView(target: RmvaPageTarget, mode: RmvaPageViewMode, basis?: RmvaPageEditorBasis) {
      const page = await usePage(target, basis);
      page.assertDraft(page.opened);
      if (working.has(page.binding)) throw new RmvaPageViewError('The VX Ace page editor is busy');
      page.binding.presentation.set(mode);
      return { ...target, documentId: page.id, mode, changed: page.mode !== mode, persistence: 'none' as const };
    },
    async select(target: RmvaPageTarget, documentId: string, basis?: RmvaPageEditorBasis) {
      const page = await usePage(target, basis);
      if (documentId === page.id) return { ...target, documentId, changed: false, persistence: 'none' as const };
      const { saved } = await withSavedPage(target, { basis: basis ?? {
        documentId: page.id, expectedRevision: page.revision, expectedViewRevision: page.viewRevision
      }, destination: documentId, async apply(prior) { prior.assertCurrent(); store.activeEventId = documentId; } });
      return { ...target, documentId, changed: true, savedDocumentId: saved.changed ? page.id : null, persistence: saved.persistence };
    }
  };
}
