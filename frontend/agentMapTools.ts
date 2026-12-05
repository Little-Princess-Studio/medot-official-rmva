import { registerOperationReader, runEditOperation } from '@core/agent/editOperations';
import { useProjectStore } from '@core/store/useProjectStore';
import { getProjectEventService } from '@core/services/EventFileService';
import { projectMapHistory } from '@core/services/mapHistoryOwner';
import type { ToolDefinition } from '@core/agent/ToolRegistry';
import { createRmvaRegionTools } from './agentMapRegionTools';
import {
  createRmvaNativeMapOwner, RMVA_NATIVE_MAP_OPERATION, RMVA_NATIVE_MAP_LIMIT, RMVA_NATIVE_MAP_DIMENSION_MAX, RMVA_NATIVE_MAP_ID_MAX,
  type RmvaNativeMapCommand, type RmvaNativeMapTransactions
} from './agentNativeMapCommands';

const namespace = 'rmva-support.map.authoring';
const text = { type: 'string', minLength: 1, maxLength: 192 };
const newKey = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' };
const name = { type: 'string', minLength: 1, maxLength: 128 };
const integer = (minimum: number, maximum?: number) => ({ type: 'integer', minimum, ...(maximum === undefined ? {} : { maximum }) });
const object = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object', properties, required, additionalProperties: false });
const parentId = { type: 'string', maxLength: 192 };
const info = {
  name, parentId, order: integer(1, RMVA_NATIVE_MAP_ID_MAX), expanded: { type: 'boolean' },
  properties: object({ displayName: { type: 'string', maxLength: 128 }, scrollType: integer(0, 3), disableDashing: { type: 'boolean' }, encounterStep: integer(1, 999) }, [])
};
const command = (op: Exclude<RmvaNativeMapCommand['op'], 'map.reorder'>, properties: Record<string, unknown> = {}, required: string[] = []) =>
  object({ op: { const: op }, mapId: text, ...properties }, ['op', 'mapId', ...required]);
const position = { x: integer(0), y: integer(0) };
const dimensions = { width: integer(1, RMVA_NATIVE_MAP_DIMENSION_MAX), height: integer(1, RMVA_NATIVE_MAP_DIMENSION_MAX) };
const label = { type: 'string', maxLength: 192 };
const toggle = { type: 'boolean' };
const audio = object({ name: label, volume: integer(0, 100), pitch: integer(50, 150) }, ['name', 'volume', 'pitch']);
const properties = object({
  tilesetId: integer(1, Number.MAX_SAFE_INTEGER), displayName: label, scrollType: integer(0, 3), disableDashing: toggle,
  encounterStep: integer(1, Number.MAX_SAFE_INTEGER), encounters: { type: 'array', maxItems: 999,
    items: object({ troopId: integer(1, Number.MAX_SAFE_INTEGER), weight: integer(1, Number.MAX_SAFE_INTEGER),
      regionSet: { type: 'array', maxItems: 64, uniqueItems: true, items: integer(0, 63) } }, ['troopId', 'weight', 'regionSet']) },
  parallaxName: label, parallaxLoopX: toggle, parallaxLoopY: toggle, parallaxSx: integer(-32, 32), parallaxSy: integer(-32, 32), parallaxShow: toggle,
  specifyBattleback: toggle, battleback1Name: label, battleback2Name: label, autoplayBgm: toggle, bgm: audio, autoplayBgs: toggle, bgs: audio
}, []);

/** Host features are optional for older SDK 1 builds. Do not advertise absent capabilities. */
export function nativeTransactions(projectPath: string): RmvaNativeMapTransactions | null {
  const project = useProjectStore().project;
  const service = getProjectEventService(projectPath, project.templateId);
  const history = projectMapHistory();
  if (!('prepareDraftMutation' in service) || typeof service.prepareDraftMutation !== 'function'
    || !('recordTransaction' in history) || typeof history.recordTransaction !== 'function') return null;
  return { prepareDocuments: service.prepareDraftMutation.bind(service), recordHistory: history.recordTransaction.bind(history),
    canRecordHistory: () => typeof history.readHeads === 'function' ? !history.readHeads().busy : !history.isRecording.value };
}

function createNativeAuthoringTools(projectPath: string): ToolDefinition[] {
  const transactions = nativeTransactions(projectPath);
  if (!transactions) return [];
  const owner = createRmvaNativeMapOwner(projectPath, transactions);
  const metadata = { owner: 'rmva-support', scope: 'project', majorVersion: 1 } as const;
  registerOperationReader(projectPath, RMVA_NATIVE_MAP_OPERATION, ref => {
    if (!Array.isArray(ref.mapIds) || !Array.isArray(ref.documentIds)) return Promise.resolve(null);
    return owner.readReceipt(ref.mapIds, ref.documentIds, ref.playerStart === 'system');
  });
  return [
    { ...metadata, name: `${namespace}.read`, effect: 'read', audience: 'readers', persistence: 'none', codeModeOnly: true,
      description: 'Read the current VX Ace authoring revision, map identities, properties, player start, event locations, and stable event page document IDs.',
      inputSchema: object({}, []), async invoke(_args, context) { return owner.read(context); } },
    { ...metadata, name: `${namespace}.apply`, effect: 'edit', audited: true, audience: 'specialist', persistence: 'draftApplied', batchPlan: 'allow', codeModeOnly: true,
      description: 'Apply 1–32 ordered VX Ace map, event placement, or page commands at the revision from authoring.read. Reorder with map.reorder: supply parentId (empty for roots) and every direct child editor ID exactly once in orderedMapIds. Resize from the top-left across all four native planes; a crop cannot hide an event or the player start. Set the player start using an editor map ID and tile coordinates. Patch Map Properties fields; if supplied, encounters replace the ordered list. Deleting a leaf map removes its MapInfos entry without erasing its native file. Page commands use stable document IDs and leave at least one page. Uses one shared undo; save or export separately.',
      inputSchema: object({
        expectedRevision: { type: 'string', pattern: '^[a-f0-9]{64}$' }, operationId: { type: 'string' },
        commands: { type: 'array', minItems: 1, maxItems: RMVA_NATIVE_MAP_LIMIT, items: { anyOf: [
          command('map.create', { ...info, mapId: newKey, ...dimensions }, ['name', 'width', 'height']),
          command('map.update', info), command('map.delete'),
          object({ op: { const: 'map.reorder' }, parentId,
            orderedMapIds: { type: 'array', items: text, minItems: 1, maxItems: RMVA_NATIVE_MAP_ID_MAX, uniqueItems: true }
          }, ['op', 'parentId', 'orderedMapIds']),
          command('map.resize', dimensions, ['width', 'height']),
          command('map.playerStart', position, ['x', 'y']),
          command('map.properties', { properties }, ['properties']),
          command('event.create', { eventId: newKey, name, ...position }, ['eventId', 'name', 'x', 'y']),
          command('event.move', { eventId: text, ...position }, ['eventId', 'x', 'y']),
          command('event.delete', { eventId: text }, ['eventId']), command('page.add', { eventId: text }, ['eventId']),
          command('page.duplicate', { eventId: text, documentId: text }, ['eventId', 'documentId']),
          command('page.remove', { eventId: text, documentId: text }, ['eventId', 'documentId']),
          command('page.move', { eventId: text, documentId: text, to: integer(0) }, ['eventId', 'documentId', 'to'])
        ] } } }, ['expectedRevision', 'commands']),
      async invoke(args, context) {
        const { expectedRevision, commands, operationId, ...rest } = args;
        if (typeof expectedRevision !== 'string' || !Array.isArray(commands)) throw new Error('Invalid VX Ace authoring batch');
        return runEditOperation(projectPath, { operationId, context, tool: `${namespace}.apply`, request: { expectedRevision, commands, ...rest },
          prepare: () => owner.prepare(expectedRevision, commands as RmvaNativeMapCommand[], context) });
      } }
  ];
}

export function createRmvaMapTools(projectPath: string): ToolDefinition[] {
  return [...createRmvaRegionTools(projectPath), ...createNativeAuthoringTools(projectPath)];
}
