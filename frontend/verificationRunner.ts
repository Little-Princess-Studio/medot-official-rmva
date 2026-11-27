import type { VerificationAssertion } from '@core/agent/orchestration/verificationEvidence';
import { registerVerificationRunner } from '@core/plugins/core/verificationRunners';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { rmvaSchemas } from './schemas/schemas';

const layerNames = ['z0', 'z1', 'z2', 'shadow'];
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isInteger = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value);
const isId = (value: unknown): value is string | number =>
  (isInteger(value) && value > 0) || (typeof value === 'string' && /^[1-9]\d*$/.test(value) && isInteger(Number(value)));

function assertGroup(id: string, label: string, errors: string[]): VerificationAssertion {
  return { id, label, passed: errors.length === 0, ...(errors.length ? { detail: errors.join('; ').slice(0, 2048) } : {}) };
}

export function registerRmvaVerificationRunners(): void {
  registerVerificationRunner({
    id: 'rmva-support.unit.integrity',
    kind: 'unit',
    pluginId: 'rmva-support',
    templateId: 'rmva',
    label: 'RMVA project integrity',
    description: 'Check the RMVA editor database, maps, layers, and event placements without a native playtest.',
    async run({ project, target, signal }) {
      // Synchronous checks acquire no resources that require onCleanup.
      signal?.throwIfAborted();
      const database = useDatabaseStore().database;
      const rowErrors: string[] = [];
      const referenceErrors: string[] = [];
      const hasRow = (table: string, id: unknown): boolean => {
        const rows = database[table];
        return isId(id) && isRecord(rows) && Object.prototype.hasOwnProperty.call(rows, String(id)) && isRecord(rows[String(id)]);
      };
      for (const [table, rows] of Object.entries(database)) {
        if (!isRecord(rows)) rowErrors.push(`${table}: expected a table of rows`);
        else for (const [id, row] of Object.entries(rows)) {
          if (!id.trim() || !isRecord(row)) rowErrors.push(`${table}.${id}: malformed row`);
        }
      }
      for (const schema of rmvaSchemas) {
        const rows = database[schema.id];
        if (rows === undefined) rowErrors.push(`Missing ${schema.id} table`);
        if (!isRecord(rows)) continue;
        if (schema.id === 'system' && !hasRow('system', 1)) rowErrors.push('Missing system.1 settings row');
        for (const [id, row] of Object.entries(rows)) {
          if (!isRecord(row)) continue;
          const path = `${schema.id}.${id}`;
          if (!isId(row.id) || String(row.id) !== id) rowErrors.push(`${path}: invalid native row id`);
          for (const field of schema.fields) {
            if (field.name === schema.idField) continue;
            const value = row[field.name];
            const name = `${path}.${field.name}`;
            if (value === undefined || value === null) {
              if (field.required) rowErrors.push(`${name}: missing required field`);
              continue;
            }
            if (field.ref) {
              // VX Ace uses 0 for an unset reference and -1 for a normal-attack animation.
              if (value === 0 || value === '0' || value === ''
                || (field.name === 'animationId' && (value === -1 || value === '-1'))) continue;
              if (!hasRow(field.ref.table, value)) referenceErrors.push(`${name}: missing ${field.ref.table} row ${String(value)}`);
            } else if ((field.type === 'number' && (typeof value !== 'number' || !Number.isFinite(value)))
              || (field.type === 'string' && typeof value !== 'string')
              || (field.type === 'boolean' && typeof value !== 'boolean')
              || (field.type === 'array' && !Array.isArray(value))) {
              rowErrors.push(`${name}: expected ${field.type}`);
            }
          }
          const checkList = (field: string, table: string, idField?: string): void => {
            const entries = row[field];
            if (entries === undefined) return;
            if (!Array.isArray(entries)) {
              rowErrors.push(`${path}.${field}: expected an array`);
              return;
            }
            for (const [index, entry] of (entries as unknown[]).entries()) {
              const reference = idField && isRecord(entry) ? entry[idField] : entry;
              if (!hasRow(table, reference)) referenceErrors.push(`${path}.${field}[${index}]: missing ${table} row ${String(reference)}`);
            }
          };
          if (schema.id === 'system') checkList('partyMembers', 'actors');
          if (schema.id === 'classes') checkList('learnings', 'skills', 'skillId');
          if (schema.id === 'enemies') checkList('actions', 'skills', 'skillId');
          if (schema.id === 'troops') checkList('members', 'enemies', 'enemyId');
        }
      }
      const mapErrors: string[] = [];
      const placementErrors: string[] = [];
      const nativeMapIds = new Set<number>();
      for (const [id, map] of Object.entries(project.maps)) {
        const nativeId = map.formatData?.rmvaMapId ?? id;
        if (isId(nativeId)) nativeMapIds.add(Number(nativeId));
        const { width, height, layers } = map;
        if (!isInteger(width) || width <= 0 || !isInteger(height) || height <= 0) mapErrors.push(`${id}: invalid map dimensions`);
        if (!Array.isArray(layers) || layers.length !== layerNames.length) {
          mapErrors.push(`${id}: expected z0, z1, z2, and shadow layers`);
        } else {
          for (const [index, name] of layerNames.entries()) {
            const layer = layers[index];
            if (layer?.name !== name || !Array.isArray(layer.data) || layer.data.length !== height
              || [...layer.data].some((row) => !Array.isArray(row) || row.length !== width
                || [...row].some((cell) => !isInteger(cell) || cell < 0))) {
              mapErrors.push(`${id}/${name}: invalid layer name, dimensions, or tile data`);
            }
          }
        }
        if (map.tilesetId !== undefined && !hasRow('tilesets', map.tilesetId)) referenceErrors.push(`${id}: missing tileset ${map.tilesetId}`);
        for (const [key, event] of Object.entries(map.events)) {
          if (!event || !isInteger(event.x) || !isInteger(event.y)
            || event.x < 0 || event.y < 0 || event.x >= width || event.y >= height) {
            placementErrors.push(`${id}/${key}: event placement out of map bounds`);
          }
        }
      }
      const start = database.system?.['1'];
      if (isRecord(start) && isId(start.startMapId) && !nativeMapIds.has(Number(start.startMapId))) {
        referenceErrors.push(`system.1.startMapId: missing map ${String(start.startMapId)}`);
      }
      signal?.throwIfAborted();
      const assertions = [
        assertGroup('database', 'RMVA database tables and rows', rowErrors),
        assertGroup('references', 'RMVA database and map references', referenceErrors),
        assertGroup('maps', 'RMVA map dimensions and layers', mapErrors),
        assertGroup('placements', 'Event placements are within map bounds', placementErrors)
      ];
      const passed = assertions.every((assertion) => assertion.passed);
      return {
        status: passed ? 'passed' : 'failed',
        summary: passed ? 'RMVA project integrity checks passed.' : 'RMVA project integrity checks failed.',
        evidence: { channel: 'unit', targetRef: target ?? 'rmva:project', passed, assertions,
          limitations: ['Native runtime playtest is not executed by the unit runner.',
            'Checks editor data and known references; opaque RGSS script and command data are not interpreted.'] }
      };
    }
  });
}
