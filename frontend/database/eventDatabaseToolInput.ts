import { MAX_RMVA_GRAPH_COMMANDS, type RmvaGraphCommand } from './eventGraphCommands';
import { isCommandRecord, RmvaDatabaseCommandError, type RmvaCommandTarget } from './eventDatabaseDrafts';

export const dbCommandObject = (properties: Record<string, unknown>, required: readonly string[]) =>
  ({ type: 'object', properties, required, additionalProperties: false });
const integer = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
const id = { type: 'string', pattern: '^[a-zA-Z0-9_.:-]{1,160}$' };
const position = dbCommandObject({ x: { type: 'number' }, y: { type: 'number' } }, ['x', 'y']);
const flag = { type: 'boolean' };
const text = { type: 'string', maxLength: 4096 };
export const dbCommandFields = { type: 'array', minItems: 1, maxItems: 16, items: dbCommandObject({
  index: integer(0, 63), value: { anyOf: [text, { type: 'integer' }, flag] }
}, ['index', 'value']) };
const variant = (kind: RmvaGraphCommand['kind'], fields: Record<string, unknown>, required: readonly string[]) =>
  dbCommandObject({ kind: { const: kind }, ...fields }, ['kind', ...required]);

export const dbCommandTarget = { table: { enum: ['common_events', 'troops'] }, rowId: { type: 'string', pattern: '^[1-9][0-9]{0,15}$' }, pageKey: id };
export const dbCommandRevision = { type: 'string', pattern: '^[a-f0-9]{64}$' };
export const dbCommandOffset = integer(0, 8192);
export const dbGraphBatch = { type: 'array', minItems: 1, maxItems: MAX_RMVA_GRAPH_COMMANDS, items: { anyOf: [
  variant('createNode', { nodeId: id, nodeType: id, position }, ['nodeId', 'nodeType', 'position']),
  variant('deleteNode', { nodeId: id }, ['nodeId']),
  variant('updateParams', { nodeId: id, text, fields: dbCommandFields }, ['nodeId']),
  variant('setElse', { nodeId: id, enabled: flag }, ['nodeId', 'enabled']),
  variant('setChoices', { nodeId: id, labels: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'string', minLength: 1, maxLength: 255 } }, cancel: integer(0, 5) }, ['nodeId', 'labels', 'cancel']),
  variant('setBattleResults', { nodeId: id, win: flag, escape: flag, lose: flag }, ['nodeId', 'win', 'escape', 'lose']),
  variant('connect', { edgeId: id, source: id, sourceHandle: id, target: id }, ['edgeId', 'source', 'sourceHandle', 'target']),
  variant('disconnect', { edgeId: { type: 'string', minLength: 1, maxLength: 384 } }, ['edgeId'])
] } };

export function parseDatabaseCommandTarget(args: Record<string, unknown>): RmvaCommandTarget {
  const { table, rowId, pageKey } = args;
  if ((table !== 'common_events' && table !== 'troops') || typeof rowId !== 'string' || typeof pageKey !== 'string') {
    throw new RmvaDatabaseCommandError('Expected an exact database command target');
  }
  return { table, rowId, pageKey };
}

/** The dispatcher enforces the JSON Schema; this decoder narrows each command to the shared graph union. */
export function parseDatabaseGraphCommand(input: unknown): RmvaGraphCommand {
  if (isCommandRecord(input)) {
    const { kind, nodeId, nodeType, position: point, edgeId, source, sourceHandle, target, text: multiline, fields, enabled, labels, cancel, win, escape, lose } = input;
    switch (kind) {
      case 'createNode':
        if (typeof nodeId === 'string' && typeof nodeType === 'string' && isCommandRecord(point) && typeof point.x === 'number' && typeof point.y === 'number')
          return { kind, nodeId, nodeType, position: { x: point.x, y: point.y } };
        break;
      case 'deleteNode': if (typeof nodeId === 'string') return { kind, nodeId }; break;
      case 'updateParams': {
        if (typeof nodeId !== 'string' || (multiline !== undefined && typeof multiline !== 'string') || (fields !== undefined && !Array.isArray(fields))) break;
        const decoded = fields?.map((field: unknown) => {
          if (isCommandRecord(field) && typeof field.index === 'number' && ['string', 'number', 'boolean'].includes(typeof field.value)) {
            const { value } = field;
            if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return { index: field.index, value };
          }
          throw new RmvaDatabaseCommandError('Expected a native parameter field edit');
        });
        return { kind, nodeId, fields: decoded, text: multiline };
      }
      case 'setElse': if (typeof nodeId === 'string' && typeof enabled === 'boolean') return { kind, nodeId, enabled }; break;
      case 'setChoices':
        if (typeof nodeId === 'string' && typeof cancel === 'number' && Array.isArray(labels) && labels.every((value: unknown): value is string => typeof value === 'string'))
          return { kind, nodeId, cancel, labels };
        break;
      case 'setBattleResults':
        if (typeof nodeId === 'string' && typeof win === 'boolean' && typeof escape === 'boolean' && typeof lose === 'boolean') return { kind, nodeId, win, escape, lose };
        break;
      case 'connect':
        if (typeof edgeId === 'string' && typeof source === 'string' && typeof sourceHandle === 'string' && typeof target === 'string') return { kind, edgeId, source, sourceHandle, target };
        break;
      case 'disconnect': if (typeof edgeId === 'string') return { kind, edgeId }; break;
    }
  }
  throw new RmvaDatabaseCommandError('Invalid or unsupported database graph command');
}
