import { useDatabaseStore } from '../../../store/useDatabaseStore';

/**
 * Cross-reference resolver for RMVA database widgets: turns numeric ids into the
 * human-readable names they point at (e.g. skillId 3 -> "Heal"), reading live
 * from the database store so edits are reflected immediately.
 *
 * This is the RMVA-domain lookup layer Oracle recommended keeping OUT of the
 * generic schema/widget code. Widgets import this directly (they are already
 * domain-specific); the generic `SchemaForm` contract stays clean.
 *
 * RMVA id conventions handled here:
 *  - id `0` and `-1` are "no reference" sentinels -> "None".
 *  - System name arrays (elements, skill/weapon/armor types) are 1-based: index
 *    0 is a null placeholder, so a `dataId` of 1 maps to array index 1.
 */
export interface RmvaResolver {
  /** Resolve `tableId[id].name`, with 0/-1 -> "None" and a "table #id" fallback. */
  name(tableId: string, id: number | string): string;
  /** Resolve a 1-based System name array entry (elements, skillTypes, ...). */
  systemName(arrayField: string, index: number): string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toId(id: number | string): number | undefined {
  if (typeof id === 'number') return Number.isFinite(id) ? id : undefined;
  const parsed = Number(id);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function createRmvaResolver(): RmvaResolver {
  const store = useDatabaseStore();

  const name = (tableId: string, id: number | string): string => {
    const numeric = toId(id);
    if (numeric === 0 || numeric === -1) return 'None';

    const key = String(id);
    const row = store.getRow(tableId, key);
    if (row && typeof row.name === 'string' && row.name.length > 0) {
      return row.name;
    }
    return `${tableId} #${key}`;
  };

  const systemName = (arrayField: string, index: number): string => {
    const fallback = `${arrayField} #${index}`;
    const row = store.getRow('system', '1');
    if (!isRecord(row)) return fallback;

    const arr = row[arrayField];
    if (!Array.isArray(arr)) return fallback;

    const entry = arr[index];
    if (typeof entry === 'string' && entry.length > 0) return entry;
    return fallback;
  };

  return { name, systemName };
}
