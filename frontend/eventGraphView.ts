import type { EventLogicDraftView } from '@core/components/EventLogicEditor.vue';

type Binding = { readonly provider: object; readonly view: EventLogicDraftView };
const projects = new WeakMap<object, Map<string, Binding>>();

/** Keep callbacks scoped to the project instance, active provider, and document. */
export function registerRmvaEventGraphView(project: object, provider: object, documentId: string, view: EventLogicDraftView): () => void {
  const views = projects.get(project) ?? new Map<string, Binding>();
  projects.set(project, views);
  const binding = { provider, view };
  views.set(documentId, binding);
  return () => { if (views.get(documentId) === binding) views.delete(documentId); };
}

export function rmvaEventGraphView(project: object, provider: object, documentId: string): EventLogicDraftView | undefined {
  const binding = projects.get(project)?.get(documentId);
  return binding?.provider === provider ? binding.view : undefined;
}
