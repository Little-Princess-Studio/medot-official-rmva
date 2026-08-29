/**
 * Wave-5 generic database-table EXPORT boundary (byte-identity preserving).
 *
 * The RMVA importer's mapper flattens each `Data/*.rvdata2` table into plain rows,
 * DESTROYING the Ruby object graph (nested objects become plain records, symbols
 * become strings, `__class`/`__id` dropped, complex fields like features/damage
 * lose their structure). So — exactly like maps and common events — reverse export
 * works on the RETAINED raw table graph, never the flattened rows.
 *
 * Scope: this patches back ONLY the lossless SCALAR fields (string / number /
 * boolean; see {@link SCALAR_FIELD_DESCRIPTORS}) whose forward transform is
 * invertible, and ONLY for ivars that already exist on the graph. Complex fields
 * (arrays, features, damage, ref-arrays, `@params`) are LEFT VERBATIM — patching
 * them from the flattened row would corrupt the Marshal graph. Rows the grid never
 * touched, and every complex field, stay byte-identical.
 *
 * Pure and fixture-testable: no fs, no Tauri. The caller supplies the parsed raw
 * table graph and the fs glue around `dump_rvdata2`.
 */

import {
  SCALAR_FIELD_DESCRIPTORS,
  type RmvaTableId,
  type ScalarFieldDescriptor
} from '../mapper';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Ruby `{ __class:'Array', items }` or a bare array → its items. */
function rawArrayItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && value.__class === 'Array' && Array.isArray(value.items)) return value.items;
  return [];
}

/** Build id → node map so `__ref` links in the parsed graph can be resolved. */
function buildIdMap(root: unknown): Map<number, Record<string, unknown>> {
  const idMap = new Map<number, Record<string, unknown>>();
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!isRecord(node)) continue;
    const id = node.__id;
    if (typeof id === 'number') {
      if (idMap.has(id)) continue;
      idMap.set(id, node);
    }
    if (Array.isArray(node.items)) {
      stack.push(...node.items);
    } else if (Array.isArray(node.entries)) {
      for (const entry of node.entries) {
        if (Array.isArray(entry)) stack.push(entry[0], entry[1]);
      }
    } else if (isRecord(node.ivars)) {
      stack.push(...Object.values(node.ivars));
    }
  }
  return idMap;
}

/** Resolve a `{ __ref }` link to its target node (cycle-safe). */
function deref(value: unknown, idMap: Map<number, Record<string, unknown>>): unknown {
  let current = value;
  const seen = new Set<number>();
  while (isRecord(current) && typeof current.__ref === 'number') {
    const targetId = current.__ref;
    if (seen.has(targetId)) return current;
    seen.add(targetId);
    const target = idMap.get(targetId);
    if (target === undefined) return current;
    current = target;
  }
  return current;
}

function rowId(ivars: Record<string, unknown>): string | null {
  const id = ivars['@id'];
  if (typeof id === 'string' && id.length > 0) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
}

/** Coerce a flattened field value to the scalar kind, or null if not applicable. */
function scalarValue(kind: ScalarFieldDescriptor['kind'], value: unknown): string | number | boolean | null {
  if (kind === 'string') return typeof value === 'string' ? value : null;
  if (kind === 'number') return typeof value === 'number' && Number.isFinite(value) ? value : null;
  return typeof value === 'boolean' ? value : null;
}

/** Result of patching one table's raw graph. */
export interface TablePatchResult {
  /** Rows whose scalar ivars were patched. */
  patchedRows: number;
  /** Individual scalar ivars written. */
  patchedFields: number;
}

/**
 * Patch a parsed raw table graph in place from the flattened rows the DB grid
 * edits. For each `RPG::*` object in the table array, patch its scalar ivars from
 * the matching row — but ONLY ivars that already exist on the graph and whose
 * flattened value is a matching scalar. Complex fields and untouched rows stay
 * byte-identical. Returns how much was patched.
 */
export function patchTableGraph(
  tableId: RmvaTableId,
  tableGraph: unknown,
  rows: Readonly<Record<string, Record<string, unknown>>> | undefined
): TablePatchResult {
  const result: TablePatchResult = { patchedRows: 0, patchedFields: 0 };
  if (rows === undefined) return result;

  const descriptors = SCALAR_FIELD_DESCRIPTORS[tableId];
  if (descriptors.length === 0) return result;

  const idMap = buildIdMap(tableGraph);
  const items = rawArrayItems(deref(tableGraph, idMap));

  for (const rawRow of items) {
    const rowGraph = deref(rawRow, idMap);
    if (!isRecord(rowGraph) || !isRecord(rowGraph.ivars)) continue;
    const ivars = rowGraph.ivars;

    const id = rowId(ivars);
    if (id === null) continue;
    const row = rows[id];
    if (!isRecord(row)) continue;

    let rowPatched = false;
    for (const descriptor of descriptors) {
      // Only patch an ivar that already exists (never add one — would break bytes).
      if (!Object.prototype.hasOwnProperty.call(ivars, descriptor.ivar)) continue;
      if (!Object.prototype.hasOwnProperty.call(row, descriptor.field)) continue;

      const value = scalarValue(descriptor.kind, row[descriptor.field]);
      if (value === null) continue;
      if (ivars[descriptor.ivar] === value) continue; // no change → keep bytes

      ivars[descriptor.ivar] = value;
      result.patchedFields += 1;
      rowPatched = true;
    }
    if (rowPatched) result.patchedRows += 1;
  }

  return result;
}
