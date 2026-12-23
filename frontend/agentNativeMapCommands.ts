import { contentRevision, type OperationSnapshot } from '@core/agent/editOperations';
import { canonicalProjectIdentity } from '@core/agent/projectDiscovery';
import type { ToolInvocationContext } from '@core/agent/ToolRegistry';
import { getProjectEventService } from '@core/services/EventFileService';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore, type GameProject, type MapEvent } from '@core/store/useProjectStore';
import type { EventDefinition } from '@core/types/eventFile';
import { allocateEventId } from './eventIdentity';
import { importRmvaMapGraph } from './importer';
import { normalizeRmvaMapProperties, readRmvaMapPropertiesFromGraph, RMVA_MAP_PROPERTIES_KEY } from './mapProperties';
import { readRmvaState } from './projectWorkflow';
import { globalIdToRmvaTileId } from './rmvaAutotile';
import { pageGraph } from './database/eventPage';
import {
  applyRmvaEventCommand, clone, DOCUMENT_KEY, documentIds, integer, lookup, nameValue, nativeFile,
  nativeMapReservations, patchMap, reorderMapSiblings,
  RMVA_NATIVE_MAP_ID_MAX, RMVA_NATIVE_MAP_LIMIT, RMVA_NATIVE_MAP_OPERATION, same, validKey, validateParent,
  type AuthoringFields, type RmvaNativeMapCommand
} from './agentNativeMapDraft';
import { inBounds, nativePlayerStart, readPlayerStart, resizeNativeMap, RMVA_NATIVE_MAP_DIMENSION_MAX, RmvaMapStructureError, setNativeMapProperties, type PlayerStart } from './agentNativeMapStructure';
import { undoWithDeletedOrigins } from './agentNativeMapHistory';

export { RMVA_MAP_INFO_ORIGIN_KEY, RMVA_NATIVE_MAP_ID_MAX, RMVA_NATIVE_MAP_LIMIT, RMVA_NATIVE_MAP_OPERATION } from './agentNativeMapDraft';
export { RMVA_NATIVE_MAP_DIMENSION_MAX } from './agentNativeMapStructure';
export type { RmvaAuthoringEvent, RmvaNativeMapCommand } from './agentNativeMapDraft';

function snapshotFields(revision: string, fields: AuthoringFields): OperationSnapshot {
  return { revision, fields };
}

function extractEventPageGraphic(document: EventDefinition | null | undefined) {
  const page = pageGraph(document?.templateData?.page);
  const graphic = pageGraph(page?.ivars?.['@graphic'], page);
  if (!page || !graphic) return null;
  const ivars = graphic.ivars ?? {};
  const number = (value: unknown, fallback: number): number => typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return {
    characterName: typeof ivars['@character_name'] === 'string' ? ivars['@character_name'] : '',
    characterIndex: number(ivars['@character_index'], 0),
    direction: number(ivars['@direction'], 2),
    pattern: number(ivars['@pattern'], 1),
    tileId: number(ivars['@tile_id'], 0)
  };
}

/** Host transactions synchronously stage a validated document batch into the shared save owner. */
type DocumentChange = { documentId: string; definition: EventDefinition | null };
export interface RmvaNativeMapTransactions {
  prepareDocuments(changes: readonly DocumentChange[]): Promise<() => void>;
  canRecordHistory?(): boolean;
  recordHistory(entry: { undo: () => Promise<void>; redo: () => Promise<void> }): void;
}

const reservedNewMaps = new WeakMap<GameProject, Record<string, number>>();

export function createRmvaNativeMapOwner(projectPath: string, transactions: RmvaNativeMapTransactions) {
  const store = useProjectStore();
  const database = useDatabaseStore();
  const systemRow = () => database.getRow('system', '1');
  const liveStart = () => readPlayerStart(systemRow());
  const project = store.project;
  const current = (context?: ToolInvocationContext) => {
    context?.signal?.throwIfAborted();
    if (store.project !== project || project.projectPath !== projectPath || context?.isCurrentProject?.() === false) throw new Error('Operation project is no longer current');
  };
  const service = () => getProjectEventService(projectPath, project.templateId);

  async function capture(baselineHash: string, context?: ToolInvocationContext) {
    current(context);
    const owner = service();
    const maps = clone(project.maps);
    const mapStamp = JSON.stringify(maps);
    const playerStart = liveStart();
    // Load the deletion index before taking the draft stamp.
    await owner.listEvents();
    const pendingStamp = owner.getPendingRevision();
    const ids = new Set(Object.values(maps).flatMap(map => Object.values(map.events).flatMap(documentIds)));
    const documents = Object.fromEntries(await Promise.all([...ids].map(async id => {
      return [id, DOCUMENT_KEY.test(id) ? await owner.loadEventData(id) : null] as const;
    })));
    const revision = await contentRevision({ maps, documents, playerStart, baselineHash });
    const assertCurrent = () => {
      current(context);
      if (JSON.stringify(project.maps) !== mapStamp || owner.getPendingRevision() !== pendingStamp || !same(liveStart(), playerStart)) throw new Error('RMVA authoring revision changed');
    };
    assertCurrent();
    return { maps, documents, playerStart, revision, assertCurrent };
  }

  async function readReceipt(mapIds: readonly string[], ids: readonly string[], includeStart: boolean): Promise<OperationSnapshot> {
    current();
    if (ids.some(id => !DOCUMENT_KEY.test(id))) throw new Error('Invalid event document identity');
    const owner = service();
    const fields: AuthoringFields = {
      maps: Object.fromEntries(mapIds.map(key => [key, clone(lookup(project.maps, key) ?? null)])),
      ...(includeStart ? { playerStart: liveStart() } : {}),
      documents: Object.fromEntries(await Promise.all(ids.map(async id => [id, await owner.loadEventData(id)] as const)))
    };
    return snapshotFields(await contentRevision(fields), fields);
  }

  function publish(fields: AuthoringFields, commitDocuments: () => void): void {
    const row = fields.playerStart ? systemRow() : undefined;
    if (fields.playerStart && !row) throw new RmvaMapStructureError('Missing existing System player start');
    // Publish the touched maps in one assignment, preserving unrelated map objects.
    const maps = { ...project.maps };
    for (const [key, map] of Object.entries(fields.maps)) {
      if (map === null) delete maps[key];
      else Object.defineProperty(maps, key, { value: clone(map), writable: true, enumerable: true, configurable: true });
    }
    commitDocuments();
    if (row && fields.playerStart) database.setRow('system', '1', { ...row, ...fields.playerStart });
    if (Object.keys(fields.maps).length) project.maps = maps;
    if (!lookup(maps, store.currentMapId)) {
      store.currentMapId = Object.keys(maps)[0] ?? '';
      project.lastActiveMapId = store.currentMapId;
    }
    const active = store.activeEventId;
    if (active && fields.documents[active] === null) store.activeEventId = null;
    store.bumpResourceVersion();
  }

  const documentChanges = (fields: AuthoringFields): DocumentChange[] => Object.entries(fields.documents).map(([documentId, definition]) => ({ documentId, definition }));

  async function replay(fields: AuthoringFields, expectedStart: PlayerStart | null | undefined): Promise<void> {
    current();
    const owner = service();
    const mapStamp = JSON.stringify(project.maps);
    const pendingStamp = owner.getPendingRevision();
    const commit = await transactions.prepareDocuments(documentChanges(fields));
    current();
    if (JSON.stringify(project.maps) !== mapStamp || owner.getPendingRevision() !== pendingStamp) throw new Error('RMVA authoring revision changed during history replay');
    if (expectedStart !== undefined && !same(liveStart(), expectedStart)) throw new RmvaMapStructureError('Player start changed since the history entry');
    publish(fields, commit);
  }

  function evaluateMapPlayability(
    mapId: string,
    nativeMapId: number,
    map: GameProject['maps'][string],
    documents: Readonly<Record<string, EventDefinition | null>>,
    playerStart: PlayerStart | null
  ) {
    const z0 = map.layers[0]?.data;
    const z1 = map.layers[1]?.data;
    const z2 = map.layers[2]?.data;
    const tileAt = (layer: readonly (readonly number[])[] | undefined, x: number, y: number): number => {
      const globalId = layer?.[y]?.[x] ?? 0;
      return globalIdToRmvaTileId(globalId);
    };
    const tilesetRow = database.getRow('tilesets', String(map.tilesetId ?? 1));
    const flagsObj = tilesetRow?.flags;
    const flagsData = flagsObj && typeof flagsObj === 'object' && 'data' in flagsObj && Array.isArray((flagsObj as { data?: unknown }).data)
      ? (flagsObj as { data: unknown[] }).data : undefined;
    const isCellPassable = (x: number, y: number): boolean | null => {
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) return false;
      const topDown = [tileAt(z2, x, y), tileAt(z1, x, y), tileAt(z0, x, y)];
      if (!flagsData) {
        // Fallback when tileset flags table is unavailable: RMVA A1 ocean autotiles (2048..2143) are impassable.
        const ground = topDown[2];
        if (ground === 0) return false;
        if (ground >= 2048 && ground < 2144) return false;
        return null;
      }
      for (const rawId of topDown) {
        if (rawId <= 0) continue;
        const flag = Number(flagsData[rawId] ?? 0);
        if ((flag & 0x10) !== 0) continue; // star / above-character tile does not affect passage
        return (flag & 0x0f) !== 0x0f;
      }
      return false;
    };

    const distinctZ0 = new Set<number>();
    let nonEmptyZ1Z2 = 0;
    const sampleStepX = Math.max(1, Math.floor(map.width / 32));
    const sampleStepY = Math.max(1, Math.floor(map.height / 32));
    for (let y = 0; y < map.height; y += sampleStepY) {
      for (let x = 0; x < map.width; x += sampleStepX) {
        distinctZ0.add(tileAt(z0, x, y));
        if (tileAt(z1, x, y) > 0 || tileAt(z2, x, y) > 0) nonEmptyZ1Z2++;
      }
    }
    const onlyDefaultOcean = distinctZ0.size === 1 && nonEmptyZ1Z2 === 0 && (() => {
      const only = [...distinctZ0][0] ?? 0;
      return only >= 2048 && only < 2144;
    })();

    const warnings: string[] = [];
    if (onlyDefaultOcean) {
      warnings.push(`Map ${mapId} is still uniformly filled with default impassable ocean autotiles (tilesetId=${map.tilesetId ?? 1}); paint walkable floor/terrain before claiming a playable scene.`);
    }

    let playerStartWalkable: boolean | null = null;
    if (playerStart && playerStart.startMapId === nativeMapId) {
      playerStartWalkable = isCellPassable(playerStart.startX, playerStart.startY);
      const adjacentWalkable = [
        [playerStart.startX + 1, playerStart.startY],
        [playerStart.startX - 1, playerStart.startY],
        [playerStart.startX, playerStart.startY + 1],
        [playerStart.startX, playerStart.startY - 1]
      ].some(([nx, ny]) => isCellPassable(nx, ny) !== false);
      if (playerStartWalkable === false || !adjacentWalkable) {
        warnings.push(`Player start (${playerStart.startX}, ${playerStart.startY}) on map ${mapId} is on an impassable tile or surrounded by impassable tiles; the player cannot move.`);
      }
    }

    const eventsMissingGraphic: string[] = [];
    const eventEntries = Object.entries(map.events);
    for (const [eventId, event] of eventEntries) {
      const hasVisibleGraphic = documentIds(event).some((docId) => {
        const doc = documents[docId];
        const page = pageGraph(doc?.templateData?.page);
        const graphic = pageGraph(page?.ivars?.['@graphic'], page);
        const charName = typeof graphic?.ivars?.['@character_name'] === 'string' ? graphic.ivars['@character_name'].trim() : '';
        const tileId = Number(graphic?.ivars?.['@tile_id'] ?? 0);
        return charName.length > 0 || tileId > 0;
      });
      if (!hasVisibleGraphic) eventsMissingGraphic.push(eventId);
    }
    if (eventEntries.length > 0 && eventsMissingGraphic.length > 0) {
      warnings.push(`${eventsMissingGraphic.length}/${eventEntries.length} events on map ${mapId} have no visible sprite or tile graphic (${eventsMissingGraphic.slice(0, 8).join(', ')}).`);
    }

    return {
      onlyDefaultOcean,
      playerStartWalkable,
      eventsMissingGraphic,
      warnings
    };
  }

  return {
    async read(context?: ToolInvocationContext) {
      current(context);
      const { state, hash } = await readRmvaState(projectPath);
      const snapshot = await capture(hash, context);
      const ids = nativeMapReservations(state, snapshot.maps);
      return { revision: snapshot.revision, playerStart: snapshot.playerStart, maps: Object.entries(snapshot.maps).map(([mapId, map]) => ({
        mapId, nativeMapId: ids[mapId], name: map.name, width: map.width, height: map.height,
        parentId: map.parentId, order: map.order, expanded: map.expanded,
        properties: normalizeRmvaMapProperties(map.formatData?.[RMVA_MAP_PROPERTIES_KEY]), tilesetId: map.tilesetId,
        playability: evaluateMapPlayability(mapId, ids[mapId], map, snapshot.documents, snapshot.playerStart),
        events: Object.entries(map.events).map(([eventId, event]) => ({
          eventId, x: event.x, y: event.y, documentIds: documentIds(event),
          pages: documentIds(event).map((docId, pageIndex) => ({
            pageIndex, documentId: docId,
            graphic: extractEventPageGraphic(snapshot.documents[docId])
          }))
        }))
      })) };
    },
    readReceipt,
    async prepare(expectedRevision: string, commands: readonly RmvaNativeMapCommand[], context?: ToolInvocationContext) {
      current(context);
      if (!commands.length || commands.length > RMVA_NATIVE_MAP_LIMIT) throw new Error('Invalid native authoring batch size');
      const { state, hash } = await readRmvaState(projectPath);
      const before = await capture(hash, context);
      if (before.revision !== expectedRevision) throw new Error('RMVA authoring revision changed; read before applying');
      const maps = clone(before.maps);
      const documents = clone(before.documents);
      const baselineStart = nativePlayerStart(state.graphs['System.rvdata2']);
      let playerStart = before.playerStart;
      const allocatedMaps = { ...reservedNewMaps.get(project) };
      const ids = nativeMapReservations(state, maps);
      for (const [key, id] of Object.entries(allocatedMaps)) ids[`!${key}`] = id;
      const owner = service();
      const retiredDocumentIds = new Set(owner.getPendingChanges().deleted);
      const targetMaps = new Set<string>();
      const targetDocuments = new Set<string>();

      const references = (id: string): number => Object.values(maps).flatMap(map => Object.values(map.events)).filter(event => documentIds(event).includes(id)).length;
      const removeDocuments = (event: MapEvent) => {
        for (const id of documentIds(event)) {
          if (!DOCUMENT_KEY.test(id) || references(id) > 1) throw new Error(`Invalid or shared native event document ID: ${id}`);
          targetDocuments.add(id);
          documents[id] = null;
        }
      };

      for (const command of commands) {
        if (command.op === 'map.reorder') {
          for (const key of reorderMapSiblings(maps, command)) targetMaps.add(key);
          continue;
        }
        const key = command.mapId;
        targetMaps.add(key);
        const map = lookup(maps, key);
        if (command.op === 'map.create') {
          const collides = (table: object) => Object.keys(table).some(id => id.toLowerCase() === key.toLowerCase());
          if (!validKey(key) || collides(maps) || collides(state.mapIds) || collides(allocatedMaps)) throw new Error('Map ID is invalid or reserved');
          if (!integer(command.width, 1, RMVA_NATIVE_MAP_DIMENSION_MAX) || !integer(command.height, 1, RMVA_NATIVE_MAP_DIMENSION_MAX)) throw new Error('Invalid map dimensions');
          const id = allocateEventId(ids, key);
          if (!integer(id, 1, RMVA_NATIVE_MAP_ID_MAX)) throw new Error('Native map IDs 1–999 are exhausted or invalid');
          const template = importRmvaMapGraph(nativeFile(id), state.mapTemplate).imported;
          validateParent(maps, key, command.parentId ?? '');
          maps[key] = { width: command.width, height: command.height, tileSize: 32, tilesetId: template.tilesetId,
            name: nameValue(command.name), parentId: '', order: Math.min(RMVA_NATIVE_MAP_ID_MAX, Math.max(0, ...Object.values(maps).map(entry => entry.order ?? 0)) + 1), expanded: false,
            formatData: { rmvaMapId: id, [RMVA_MAP_PROPERTIES_KEY]: readRmvaMapPropertiesFromGraph(state.mapTemplate) },
            layers: template.layers.map(({ name }) => ({ name, data: Array.from({ length: command.height }, () => Array<number>(command.width).fill(0)) })), events: {} };
          patchMap(maps[key], command, state.mapTemplate);
          allocatedMaps[key] = id;
          continue;
        }
        if (!map) throw new Error(`Missing map ${key}`);
        switch (command.op) {
        case 'map.playerStart': {
          if (!playerStart || !baselineStart) throw new RmvaMapStructureError('Missing existing System player start');
          if (!inBounds(command, map)) throw new RmvaMapStructureError('Player start is outside the map');
          const startMapId = ids[key];
          if (!integer(startMapId, 1, RMVA_NATIVE_MAP_ID_MAX) || Object.keys(maps).some(other => other !== key && ids[other] === startMapId)) {
            throw new RmvaMapStructureError('Player start requires a unique native map ID');
          }
          if (map.formatData?.rmvaMapId !== startMapId && state.mapIds[key] !== startMapId) map.formatData = { ...map.formatData, rmvaMapId: startMapId };
          playerStart = { startMapId, startX: command.x, startY: command.y };
          break;
        }
        case 'map.resize': {
          const position = playerStart ?? baselineStart;
          resizeNativeMap(map, command, position && position.startMapId === ids[key] ? { x: position.startX, y: position.startY } : undefined);
          break;
        }
        case 'map.properties':
          setNativeMapProperties(map, command.properties, state.graphs[nativeFile(ids[key])] ?? state.mapTemplate);
          break;
        case 'map.update':
          if (command.parentId !== undefined) validateParent(maps, key, command.parentId);
          patchMap(map, command, state.graphs[nativeFile(ids[key])] ?? state.mapTemplate);
          break;
        case 'map.delete':
          if (Object.keys(maps).length <= 1) throw new Error('Cannot delete the last native map');
          if (Object.values(maps).some(other => other.parentId === key)) throw new Error('Move or remove child maps before deleting their parent');
          Object.values(map.events).forEach(removeDocuments);
          delete maps[key];
          break;
        default:
          await applyRmvaEventCommand(map, command, { state, documents, targetDocuments, retiredDocumentIds,
            references, removeDocuments, documentExists: id => owner.exists(id) });
        }
      }

      const touchedMaps = [...targetMaps].filter(key => !same(lookup(before.maps, key) ?? null, lookup(maps, key) ?? null));
      const touchedDocuments = [...targetDocuments].filter(id => !same(lookup(before.documents, id) ?? null, lookup(documents, id) ?? null));
      const touchedStart = !same(before.playerStart, playerStart);
      if (touchedStart && !Object.keys(maps).some(key => ids[key] === playerStart?.startMapId)) throw new RmvaMapStructureError('Player start map was deleted');
      if (!touchedMaps.length && !touchedDocuments.length && !touchedStart) throw new Error('No native authoring changes');
      const fields = (m: GameProject['maps'], d: typeof documents, start: PlayerStart | null): AuthoringFields => ({
        maps: Object.fromEntries(touchedMaps.map(key => [key, lookup(m, key) ?? null])),
        documents: Object.fromEntries(touchedDocuments.map(id => [id, lookup(d, id) ?? null])),
        ...(touchedStart ? { playerStart: start } : {})
      });
      const oldFields = fields(before.maps, before.documents, before.playerStart);
      const newFields = fields(maps, documents, playerStart);
      const undoFields = undoWithDeletedOrigins(state, ids, oldFields, newFields);
      const nextRevision = await contentRevision({ maps, documents: Object.fromEntries(Object.values(maps).flatMap(map =>
        Object.values(map.events).flatMap(event => documentIds(event).map(id => [id, documents[id] ?? null])))), playerStart, baselineHash: hash });
      return {
        objectRef: { projectId: canonicalProjectIdentity(projectPath), kind: RMVA_NATIVE_MAP_OPERATION, mapIds: touchedMaps, documentIds: touchedDocuments,
          ...(touchedStart ? { playerStart: 'system' } : {}) },
        before: snapshotFields(before.revision, oldFields), after: snapshotFields(nextRevision, newFields), persistence: 'memory' as const,
        async apply() {
          current(context);
          const commit = await transactions.prepareDocuments(documentChanges(newFields));
          // Both the journal write and preparation may have yielded to a UI edit or save.
          const live = await capture((await readRmvaState(projectPath)).hash, context);
          const newIds = touchedDocuments.filter(id => lookup(before.documents, id) === undefined);
          const conflicts = await Promise.all(newIds.map(id => owner.exists(id)));
          if (live.revision !== expectedRevision || conflicts.some(Boolean)) throw new Error('RMVA authoring revision changed');
          live.assertCurrent();
          if (transactions.canRecordHistory?.() === false) throw new RmvaMapStructureError('Map history is busy');
          publish(newFields, commit);
          reservedNewMaps.set(project, allocatedMaps);
          transactions.recordHistory({ undo: () => replay(undoFields, newFields.playerStart), redo: () => replay(newFields, oldFields.playerStart) });
        },
        read: () => readReceipt(touchedMaps, touchedDocuments, touchedStart)
      };
    }
  };
}
