import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import type { RmvaEventCommand } from '../eventCommands';
import { COMMON_EVENT_PAGE_KEY, commonCommandDraft, commonCommands, isCommandList, isCommandRecord, RmvaDatabaseCommandError, troopPageKey, type RmvaCommandTarget } from './eventDatabaseDrafts';

export function resolveDatabaseCommandTarget(target: RmvaCommandTarget) {
  const database = useDatabaseStore();
  const row = database.getRow(target.table, target.rowId);
  if (!row || row.__deleted === true) throw new RmvaDatabaseCommandError('The database row is missing or deleted');
  switch (target.table) {
    case 'common_events': {
      if (target.pageKey !== COMMON_EVENT_PAGE_KEY) throw new RmvaDatabaseCommandError('The common-event page key must be common');
      const commands = commonCommands(row.list);
      if (!commands) throw new RmvaDatabaseCommandError('The retained common-event draft is missing');
      return { commands, change: (next: readonly RmvaEventCommand[]) => ({ path: ['list'] as const, value: next === commands ? row.list : commonCommandDraft(next) }) };
    }
    case 'troops': {
      const pages: unknown[] = Array.isArray(row.pages) ? row.pages : [];
      const matches = pages.flatMap((page, index) => isCommandRecord(page) && troopPageKey(page, index) === target.pageKey ? [{ page, index }] : []);
      const match = matches[0];
      if (matches.length !== 1 || !match || !isCommandList(match.page.__commands)) throw new RmvaDatabaseCommandError('The exact troop page or its retained command draft is missing');
      return { commands: match.page.__commands, change: (next: readonly RmvaEventCommand[]) => ({ path: ['pages'] as const,
        value: next === match.page.__commands ? pages : pages.map((page, index) => index === match.index ? { ...match.page, __commands: next } : page) }) };
    }
  }
}

export async function prepareDatabaseCommands(target: RmvaCommandTarget, exact: { readonly commands: string; readonly revision: string }, next: readonly RmvaEventCommand[]) {
  const database = useDatabaseStore();
  const store = useProjectStore();
  const project = store.project;
  const draft = resolveDatabaseCommandTarget(target);
  if (JSON.stringify(draft.commands) !== exact.commands) throw new RmvaDatabaseCommandError('Database commands changed; reopen the page before editing');
  const changed = exact.commands !== JSON.stringify(next);
  const prepared = await database.prepareRowAction(exact.revision, { kind: 'batch', commands: [{ op: 'patch', table: target.table, id: target.rowId,
    changes: changed ? [draft.change(next)] : [draft.change(draft.commands)] }] });
  return { before: prepared.before, after: prepared.after, apply() {
    if (store.project !== project) throw new RmvaDatabaseCommandError('The database project changed');
    const result = prepared.apply();
    if (result.revision !== exact.revision) store.bumpResourceVersion();
    return result;
  } };
}

export async function commitDatabaseCommands(target: RmvaCommandTarget, commands: string, next: readonly RmvaEventCommand[]): Promise<void> {
  if (commands === JSON.stringify(next)) return;
  const store = useProjectStore();
  const project = store.project;
  const revision = await useDatabaseStore().getRowRevision();
  if (store.project !== project) throw new RmvaDatabaseCommandError('The database project changed');
  (await prepareDatabaseCommands(target, { commands, revision }, next)).apply();
}
