import type { DatabaseDocument } from '@core/database/models';
import type { EventDefinition } from '@core/types/eventFile';
import { exportEventCommands, importEventCommands, type JsonGraph, type RmvaEventCommand } from '../eventCommands';
import { patchComplexFields } from './dbComplexExport';
import { commonEventId, eventDefinitionToCommandList } from './eventConvert';

export type RmvaCommandTable = 'common_events' | 'troops';
export type RmvaCommandTarget = { readonly table: RmvaCommandTable; readonly rowId: string; readonly pageKey: string };
export const COMMON_EVENT_PAGE_KEY = 'common';

export class RmvaDatabaseCommandError extends Error {
  readonly name = 'RmvaDatabaseCommandError';
  constructor(message: string) { super(message); }
}

export function isCommandRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isCommandList(value: unknown): value is RmvaEventCommand[] {
  return Array.isArray(value) && value.every((entry: unknown) => isCommandRecord(entry)
    && Number.isSafeInteger(entry.code) && Number.isSafeInteger(entry.indent) && Array.isArray(entry.parameters));
}

export function commonCommandDraft(commands: readonly RmvaEventCommand[]) {
  return { kind: 'rmva-command-list', commands } as const;
}

export function commonCommands(value: unknown): RmvaEventCommand[] | undefined {
  if (!isCommandRecord(value) || value.kind !== 'rmva-command-list') return undefined;
  if (!isCommandList(value.commands)) throw new RmvaDatabaseCommandError('Malformed retained common-event commands');
  return value.commands;
}

export function troopPageKey(page: Record<string, unknown>, index: number): string {
  if (typeof page.__pageKey === 'string' && page.__pageKey.length) return page.__pageKey;
  const source = page.__sourcePageIndex;
  return typeof source !== 'number' || source >= 0 ? `native-${source ?? index}` : `legacy-${index}`;
}

export function databaseCommandOrigins(root: unknown) {
  const nodes = new Map<number, Record<string, unknown>>();
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (isCommandRecord(value)) {
      if (typeof value.__id === 'number') nodes.set(value.__id, value);
      Object.values(value).forEach(collect);
    }
  };
  collect(root);
  const deref = (value: unknown) => isCommandRecord(value) && typeof value.__ref === 'number' ? nodes.get(value.__ref) : value;
  return deref;
}

export function applyCommonCommandDraft(row: JsonGraph, commands: RmvaEventCommand[], deref: ReturnType<typeof databaseCommandOrigins>): void {
  const list = deref(row.ivars?.['@list']);
  if (!isCommandRecord(list) || list.__class !== 'Array' || !Array.isArray(list.items)) {
    throw new RmvaDatabaseCommandError('The retained common-event command array is missing');
  }
  list.items = exportEventCommands(commands);
}

export function databaseDraftValuesEqual(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left)) return Array.isArray(right) && left.length === right.length
    && left.every((item, index) => databaseDraftValuesEqual(item, right[index]));
  return isCommandRecord(left) && isCommandRecord(right) && Object.keys(left).length === Object.keys(right).length
    && Object.entries(left).every(([key, value]) => Object.prototype.hasOwnProperty.call(right, key)
      && databaseDraftValuesEqual(value, right[key]));
}

function commandRow(root: unknown, id: string, deref: ReturnType<typeof databaseCommandOrigins>): JsonGraph | undefined {
  const graph = deref(root);
  if (!isCommandRecord(graph) || !Array.isArray(graph.items)) return undefined;
  for (const entry of graph.items) {
    const row = deref(entry);
    if (isCommandRecord(row) && isCommandRecord(row.ivars) && String(row.ivars['@id']) === id) return row as JsonGraph;
  }
  return undefined;
}

/** Compare complete native values and the nodes reached by their Marshal links. */
function nativeFieldEqual(left: unknown, right: unknown, leftRoot: unknown, rightRoot: unknown): boolean {
  const derefLeft = databaseCommandOrigins(leftRoot);
  const derefRight = databaseCommandOrigins(rightRoot);
  const visited = new Set<number>();
  const compare = (a: unknown, b: unknown): boolean => {
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((item, i) => compare(item, b[i]));
    if (!isCommandRecord(a) || !isCommandRecord(b)) return a === b;
    if (Object.keys(a).length !== Object.keys(b).length || !Object.entries(a).every(([key, value]) =>
      Object.prototype.hasOwnProperty.call(b, key) && compare(value, b[key]))) return false;
    if (typeof a.__ref !== 'number' || visited.has(a.__ref)) return true;
    visited.add(a.__ref);
    const target = derefLeft(a);
    return target !== undefined && compare(target, derefRight(b));
  };
  return compare(left, right);
}

/** Compare editor-owned command fields in their native representation. Legacy
 * fields return undefined so their caller can retain the mapper-based check. */
export function databaseCommandFieldMatches(table: string, id: string, field: string, row: Record<string, unknown>,
  original: unknown, translated: unknown, previous: unknown, actual: unknown): boolean | undefined {
  const commands = table === 'common_events' && field === 'list' ? commonCommands(row.list) : undefined;
  const pages = table === 'troops' && field === 'pages' && Array.isArray(row.pages) && row.pages.some((page: unknown) =>
    isCommandRecord(page) && ('__commands' in page || '__sourcePageIndex' in page)) ? row.pages : undefined;
  if (!commands && !pages) return undefined;

  // Replay just the owned field on its retained native origin. Never use the
  // prepared result as the origin: that would bless lost opaque data.
  const expected = structuredClone(original);
  const deref = databaseCommandOrigins(expected);
  const sourceId = commandRow(expected, id, deref) ? id : String(row.__copySourceId ?? id);
  const source = commandRow(expected, sourceId, deref);
  const output = commandRow(translated, id, databaseCommandOrigins(translated));
  if (!source?.ivars || !output?.ivars) return false;
  if (commands) {
    applyCommonCommandDraft(source, commands, deref);
    return nativeFieldEqual(source.ivars['@list'], output.ivars['@list'], expected, translated);
  }
  if (!pages || !Array.isArray(actual)) return false;
  // The retained Ruby pages preserve opaque data. Check plain page fields too,
  // so an unsupported draft edit that the patcher ignores is still reported.
  if (!pages.every((page: unknown, index: number) => {
    const current: unknown = actual[index];
    if (!isCommandRecord(page) || !isCommandRecord(current)) return false;
    const prior: unknown = Array.isArray(previous) ? previous[typeof page.__sourcePageIndex === 'number' ? page.__sourcePageIndex : index] : undefined;
    return Object.entries(page).every(([key, value]) => {
      if (key === '__commands' || key === '__pageKey' || key === '__sourcePageIndex' || key === '__pageOrigin'
        || (key === 'list' && isCommandList(page.__commands))) return true;
      return databaseDraftValuesEqual(value, current[key]) || (isCommandRecord(prior) && databaseDraftValuesEqual(value, prior[key]));
    });
  })) return false;
  const patch = patchComplexFields('troops', expected, { [sourceId]: { pages } });
  return patch.blockers.length === 0 && nativeFieldEqual(source.ivars['@pages'], output.ivars['@pages'], expected, translated);
}

/** Seed imported/legacy rows before any user history exists. Never reseed an edited draft. */
export async function seedDatabaseCommandDrafts(database: DatabaseDocument, sources: {
  readonly commonEvent: (eventId: string) => EventDefinition | null | Promise<EventDefinition | null>;
  readonly troops: unknown;
}): Promise<DatabaseDocument> {
  const common = await Promise.all(Object.entries(database.common_events ?? {}).map(async ([id, row]) => {
    if (!isCommandRecord(row) || row.__deleted === true || commonCommands(row.list)) return [id, row] as const;
    const document = await sources.commonEvent(commonEventId(id));
    return [id, document ? { ...row, list: commonCommandDraft(eventDefinitionToCommandList(document)) } : row] as const;
  }));
  const deref = databaseCommandOrigins(sources.troops);
  const items = (value: unknown): readonly unknown[] | undefined => {
    const graph = deref(value);
    return isCommandRecord(graph) && Array.isArray(graph.items) ? graph.items : undefined;
  };
  const ivars = (value: unknown) => {
    const graph = deref(value);
    return isCommandRecord(graph) && isCommandRecord(graph.ivars) ? graph.ivars : undefined;
  };
  const nativeRows = new Map(items(sources.troops)?.map(row => {
    const values = ivars(row);
    return [String(values?.['@id']), items(values?.['@pages'])] as const;
  }));
  const troops = Object.entries(database.troops ?? {}).map(([id, row]) => {
    if (!isCommandRecord(row) || !Array.isArray(row.pages) || row.__deleted === true) return [id, row] as const;
    const nativePages = nativeRows.get(id) ?? nativeRows.get(String(row.__copySourceId));
    const pages = row.pages.map((page: unknown, index) => {
      if (!isCommandRecord(page)) return page;
      const __pageKey = troopPageKey(page, index);
      if (isCommandList(page.__commands)) return { ...page, __pageKey };
      const source = typeof page.__sourcePageIndex === 'number' ? page.__sourcePageIndex : index;
      const native = page.__pageOrigin ?? nativePages?.[source];
      const list = items(ivars(native)?.['@list']);
      if (!list) return { ...page, __pageKey };
      const graphs = list.map(deref);
      if (!graphs.every(isCommandRecord)) throw new RmvaDatabaseCommandError(`Invalid native command list on troop ${id}, page ${__pageKey}`);
      return { ...page, __pageKey, __commands: importEventCommands(graphs) };
    });
    return [id, { ...row, pages }] as const;
  });
  return { ...database, ...(database.common_events && { common_events: Object.fromEntries(common) }),
    ...(database.troops && { troops: Object.fromEntries(troops) }) };
}
