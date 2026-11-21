import type { NativeDatabaseRowSeedProvider } from '@core/plugins/types';
import { RMVA_DATABASE_FILES } from '../importer';
import { mapRmvaTable, type RmvaTableId } from '../mapper';
import { createRmvaSeed } from '../templateBridge';
import { commonCommandDraft, databaseCommandOrigins, seedDatabaseCommandDrafts } from './eventDatabaseDrafts';
import { importEventCommands } from '../eventCommands';

type Graph = Record<string, unknown>;
const marker = 'rmva-default-v1';

function record(value: unknown): value is Graph {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function hasRmvaDatabaseRowSeed(row: Graph): boolean {
  return row.__nativeSeed === marker;
}

/** Move a native subgraph into a different Marshal root without stale link IDs. */
export function independentGraph(graph: Graph, root: Graph = graph): Graph {
  const deref = databaseCommandOrigins(root);
  const clone = (value: unknown, active: Set<Graph>): unknown => {
    if (Array.isArray(value)) return value.map(entry => clone(entry, active));
    if (!record(value)) return value;
    if (typeof value.__ref === 'number') {
      const target = deref(value);
      if (!record(target)) throw new Error(`Unresolved RMVA graph reference ${value.__ref}`);
      return clone(target, active);
    }
    if (active.has(value)) throw new Error('Cannot copy a cyclic RMVA default graph');
    const next = new Set(active).add(value);
    return Object.fromEntries(Object.entries(value).filter(([key]) => key !== '__id').map(([key, entry]) => [key, clone(entry, next)]));
  };
  return clone(graph, new Set()) as Graph;
}

export async function readRmvaDatabaseRowSeed(table: RmvaTableId): Promise<{ graph: Graph; row: Graph & { ivars: Graph } }> {
  const file = RMVA_DATABASE_FILES.find(file => file.tableId === table);
  const raw = file && (await createRmvaSeed())[file.path.slice('Data/'.length)];
  const graph = raw && independentGraph(raw);
  const row: unknown = Array.isArray(graph?.items) ? graph.items[1] : undefined;
  if (!graph || !record(row) || !record(row.ivars)) throw new Error(`Missing RMVA defaults for ${table}`);
  // VX Ace constructors use an empty name, but the editable row requires one.
  if (!row.ivars['@name']) row.ivars['@name'] = `New ${String(row.__class).split('::').pop()}`;
  return { graph, row: { ...row, ivars: row.ivars } };
}

function integer(value: unknown): number | undefined {
  const result = typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value;
  return typeof result === 'number' && Number.isSafeInteger(result) ? result : undefined;
}

const seedRefs = [['classId', '@class_id'], ['animationId', '@animation_id']] as const;
const nativeRef = (value: unknown) => value === null || value === '' ? 0 : integer(value);

/** Compare only seed fields deliberately normalized by the mapper's ID projection. */
export function rmvaSeedFieldMatches(field: string, draft: unknown, actual: unknown): boolean {
  if (seedRefs.some(([name]) => name === field)) return nativeRef(draft) !== undefined && nativeRef(draft) === integer(actual);
  if (field !== 'equips' || !Array.isArray(draft) || !Array.isArray(actual) || draft.length !== actual.length) return false;
  return draft.every((entry, index) => integer(entry) !== undefined && integer(entry) === integer(actual[index]));
}

/** These arrays and ID references have lossy mapper transforms and are omitted
 * by the retained-row patchers. Fresh rows have known constructors and shapes. */
export function patchRmvaDatabaseSeedFields(table: RmvaTableId, native: unknown, row: Graph, id: string, deref: ReturnType<typeof databaseCommandOrigins>): void {
  if (!record(native) || !record(native.ivars) || native.ivars['@id'] !== Number(id)) throw new Error(`Invalid fresh RMVA row ${table}.${id}`);
  const ivars = native.ivars;
  const invalid = (field: string) => new Error(`Invalid fresh RMVA database value ${table}.${id}.${field}`);
  for (const [field, ivar] of seedRefs) {
    if (!(ivar in ivars) || row[field] === undefined) continue;
    const value = nativeRef(row[field]);
    if (value === undefined) throw invalid(field);
    ivars[ivar] = value;
  }
  for (const [field, ivar, strings] of [['equips', '@equips', false], ['expParams', '@exp_params', false], ['tilesetNames', '@tileset_names', true]] as const) {
    if (!(ivar in ivars) || row[field] === undefined) continue;
    const graph = deref(ivars[ivar]);
    const draft = row[field];
    if (!record(graph) || !Array.isArray(graph.items) || !Array.isArray(draft) || graph.items.length !== draft.length) throw invalid(field);
    const items: unknown[] = strings ? draft : draft.map(integer);
    if (!items.every(item => strings ? typeof item === 'string' : typeof item === 'number')) throw invalid(field);
    const previous: unknown[] = graph.items;
    if (items.some((item, index) => item !== previous[index])) graph.items = items;
  }
}

export const seedRmvaDatabaseRow: NativeDatabaseRowSeedProvider = async ({ table }) => {
  const file = RMVA_DATABASE_FILES.find(file => file.tableId === table && file.tableId !== 'system');
  if (!file) return undefined;
  const { graph, row: native } = await readRmvaDatabaseRowSeed(file.tableId);
  const rows = mapRmvaTable(table, graph).rows;
  if (!rows['1']) throw new Error(`Invalid RMVA defaults for ${table}`);
  // The constructor's common event contains a single terminator. Do not take
  // decode-time Marshal link IDs from this independent seed file into live data.
  if (table === 'common_events') {
    const list = native.ivars['@list'];
    if (!record(list) || !Array.isArray(list.items) || list.items.length !== 1 || !record(list.items[0])) {
      throw new Error('Invalid RMVA common-event seed command list');
    }
    rows['1'].list = commonCommandDraft(importEventCommands([list.items[0]]).map(({ code, indent, parameters }) => ({ code, indent, parameters })));
  }
  const draft = await seedDatabaseCommandDrafts({ [table]: rows }, {
    commonEvent: () => null,
    troops: table === 'troops' ? graph : undefined
  });
  const row = draft[table]?.['1'];
  if (!record(row)) throw new Error(`Invalid RMVA draft defaults for ${table}`);
  if (table === 'troops' && Array.isArray(row.pages)) {
    for (const page of row.pages) if (record(page) && Array.isArray(page.__commands)) {
      page.__commands = page.__commands.map((command: unknown) => {
        if (!record(command)) throw new Error('Invalid RMVA troop seed command');
        return { code: command.code, indent: command.indent, parameters: command.parameters };
      });
    }
  }
  return { ...row, __nativeSeed: marker };
};
