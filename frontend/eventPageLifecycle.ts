import { useProjectStore } from '@core/store/useProjectStore';
import { assertProjectWritable } from '@core/workspace/projectExecution';
import { createRmvaNativeMapOwner, type RmvaNativeMapCommand } from './agentNativeMapCommands';
import { nativeTransactions } from './agentMapTools';
import { createRmvaPageViewOwner, RmvaPageViewError, type RmvaPageTarget } from './eventPageView';

export async function applyRmvaPageLifecycle(target: RmvaPageTarget, action: 'create' | 'duplicate' | 'delete') {
  assertProjectWritable();
  const store = useProjectStore();
  const projectPath = store.project.projectPath;
  const transactions = nativeTransactions(projectPath);
  if (!transactions) throw new RmvaPageViewError('Native page transactions are unavailable');
  const editor = createRmvaPageViewOwner(projectPath);
  const { result, saved } = await editor.withSavedPage(target, {
    validate(page) {
      if (action === 'delete' && page.ids.length <= 1) throw new RmvaPageViewError('Cannot remove the last native event page');
      if (transactions.canRecordHistory?.() === false) throw new RmvaPageViewError('Map history is busy');
    },
    async apply(page) {
      let selectedDocumentId: string | undefined;
      const owner = createRmvaNativeMapOwner(projectPath, {
        ...transactions,
        recordHistory(entry) {
          transactions.recordHistory(entry);
          if (selectedDocumentId) store.activeEventId = selectedDocumentId;
        }
      });
      const guardedContext = { isCurrentProject() {
        assertProjectWritable();
        page.assertCurrent();
        return true;
      } };

      const command: RmvaNativeMapCommand = action === 'create' ? { ...target, op: 'page.add' }
        : { ...target, op: action === 'duplicate' ? 'page.duplicate' : 'page.remove', documentId: page.documentId };
      const prepared = await owner.prepare((await owner.read(guardedContext)).revision, [command], guardedContext);
      if (action === 'delete') {
        const index = page.ids.indexOf(page.documentId);
        selectedDocumentId = page.ids[index + 1] ?? page.ids[index - 1];
      } else selectedDocumentId = prepared.objectRef.documentIds.find(id => !page.ids.includes(id));
      if (!selectedDocumentId) throw new RmvaPageViewError('The native transaction has no destination page');
      await prepared.apply();
      return selectedDocumentId;
    }
  });
  return { ...target, documentId: result, savedPriorDraft: saved.changed, changed: true, persistence: 'draftApplied' as const };
}
