import type { GameProject, MapEvent, MapEventPageSummary } from '@core/store/useProjectStore';
import type { EventDefinition } from '@core/types/eventFile';
import { commandListToEventDefinition, mapEventPageId, parseMapEventPageId } from './database/eventConvert';
import { newEventPage, pageGraph, pageHasConditions } from './database/eventPage';
import { buildMapEventDocuments } from './database/eventPersistence';
import { allocateEventId, eventIdMappingForMap } from './eventIdentity';
import { normalizeRmvaMapProperties, readRmvaMapPropertiesFromGraph, RMVA_MAP_PROPERTIES_KEY, type RmvaMapProperties } from './mapProperties';
import { independentGraph, type RmvaProjectState } from './projectWorkflow';
import { RmvaMapStructureError, type MapDimensions, type MapPropertiesPatch as UiMapPropertiesPatch, type PlayerStart, type StartCoordinates } from './agentNativeMapStructure';

export type EditorMap = GameProject['maps'][string];
export type RmvaAuthoringEvent = MapEvent & {
  nativeEventId?: number;
  nativeEventName?: string;
  rmvaEventOrigin?: { graph: Record<string, unknown>; triggerType: MapEvent['triggerType'] };
};
type NativeEvent = RmvaAuthoringEvent;
export const RMVA_MAP_INFO_ORIGIN_KEY = 'rmvaMapInfoOrigin';
type MapPropertiesPatch = Partial<Pick<RmvaMapProperties, 'displayName' | 'scrollType' | 'disableDashing' | 'encounterStep'>>;
export type MapInfoPatch = { name?: string; parentId?: string; order?: number; expanded?: boolean; properties?: MapPropertiesPatch };
export type RmvaNativeMapCommand =
  | ({ op: 'map.create'; mapId: string; width: number; height: number; name: string } & MapInfoPatch)
  | ({ op: 'map.update'; mapId: string } & MapInfoPatch)
  | Readonly<{ op: 'map.reorder'; parentId: string; orderedMapIds: readonly string[] }>
  | (Readonly<{ op: 'map.resize'; mapId: string }> & MapDimensions)
  | (Readonly<{ op: 'map.playerStart'; mapId: string }> & StartCoordinates)
  | Readonly<{ op: 'map.properties'; mapId: string; properties: UiMapPropertiesPatch }>
  | { op: 'map.delete'; mapId: string }
  | { op: 'event.create'; mapId: string; eventId: string; name: string; x: number; y: number }
  | { op: 'event.move'; mapId: string; eventId: string; x: number; y: number }
  | { op: 'event.delete'; mapId: string; eventId: string }
  | { op: 'page.add'; mapId: string; eventId: string }
  | Readonly<{ op: 'page.duplicate'; mapId: string; eventId: string; documentId: string }>
  | { op: 'page.remove'; mapId: string; eventId: string; documentId: string }
  | { op: 'page.move'; mapId: string; eventId: string; documentId: string; to: number };

export type AuthoringFields = {
  readonly maps: Readonly<Record<string, EditorMap | null>>;
  readonly documents: Readonly<Record<string, EventDefinition | null>>;
  readonly playerStart?: PlayerStart | null;
};
export const RMVA_NATIVE_MAP_OPERATION = 'rmvaNativeMap';
export const RMVA_NATIVE_MAP_LIMIT = 32;
export const RMVA_NATIVE_MAP_ID_MAX = 999;
const KEY = /^[A-Za-z0-9_-]{1,64}$/;
export const DOCUMENT_KEY = /^[A-Za-z0-9_-]{1,192}$/;
export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export const same = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);
export const nativeFile = (id: number): string => `Map${String(id).padStart(3, '0')}.rvdata2`;
export const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
export const owns = (object: object, key: string): boolean => Object.prototype.hasOwnProperty.call(object, key);
export const lookup = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined => owns(table, key) ? table[key] : undefined;
export const integer = (value: number, min: number, max: number): boolean => Number.isSafeInteger(value) && value >= min && value <= max;
export const validKey = (value: string): boolean => KEY.test(value) && !value.includes('-ev') && !owns(Object.prototype, value)
  && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(value);
export const nameValue = (value: string): string => {
  if (!value.trim() || value.length > 128) throw new Error('Name must contain 1 to 128 characters');
  return value.trim();
};

export function nativeMapReservations(state: RmvaProjectState, maps: GameProject['maps']): Record<string, number> {
  const ids = { ...state.mapIds };
  // Unregistered native files are also reserved; they were not necessarily in MapInfos.
  for (const file of Object.keys(state.graphs)) {
    const id = Number(/^Map(\d+)\.rvdata2$/.exec(file)?.[1]);
    if (id > 0) ids[`!${file}`] = id;
  }
  for (const [key, map] of Object.entries(maps)) {
    const id = map.formatData?.rmvaMapId;
    if (typeof id === 'number' && id > 0) ids[key] = id;
  }
  for (const key of Object.keys(maps)) allocateEventId(ids, key);
  return ids;
}

export function patchMap(map: EditorMap, command: MapInfoPatch, template: Record<string, unknown>): void {
  if (command.name !== undefined) map.name = nameValue(command.name);
  if (command.parentId !== undefined) map.parentId = command.parentId;
  if (command.order !== undefined) {
    if (!integer(command.order, 1, RMVA_NATIVE_MAP_ID_MAX)) throw new Error('Invalid map order');
    map.order = command.order;
  }
  if (command.expanded !== undefined) map.expanded = command.expanded;
  const properties = command.properties;
  if (!properties) return;
  if (properties.displayName !== undefined && properties.displayName.length > 128) throw new Error('Invalid map display name');
  if (properties.scrollType !== undefined && !integer(properties.scrollType, 0, 3)) throw new Error('Invalid map scroll type');
  if (properties.encounterStep !== undefined && !integer(properties.encounterStep, 1, 999)) throw new Error('Invalid map encounter step');
  const retained = map.formatData?.[RMVA_MAP_PROPERTIES_KEY];
  const baseline = isRecord(retained) && normalizeRmvaMapProperties(retained) ? retained : readRmvaMapPropertiesFromGraph(template);
  map.formatData = { ...map.formatData, [RMVA_MAP_PROPERTIES_KEY]: { ...baseline, ...properties } };
}

export function validateParent(maps: GameProject['maps'], key: string, parentId: string): void {
  const parents = new Set([key]);
  while (parentId) {
    const parent = lookup(maps, parentId);
    if (!parent || parents.has(parentId)) throw new Error('Map parent is missing or would create a cycle');
    parents.add(parentId);
    parentId = parent.parentId ?? '';
  }
}

export function reorderMapSiblings(maps: GameProject['maps'], command: Extract<RmvaNativeMapCommand, { op: 'map.reorder' }>): readonly string[] {
  const { parentId, orderedMapIds } = command;
  if (typeof parentId !== 'string') throw new RmvaMapStructureError('Invalid map reorder parent');
  validateParent(maps, '', parentId);
  const siblings = new Map(Object.entries(maps).filter(([, map]) => (map.parentId ?? '') === parentId));
  if (!Array.isArray(orderedMapIds) || orderedMapIds.length === 0 || orderedMapIds.length > RMVA_NATIVE_MAP_ID_MAX
    || orderedMapIds.length !== siblings.size || new Set(orderedMapIds).size !== siblings.size) {
    throw new RmvaMapStructureError('Map reorder requires every direct child exactly once');
  }
  const ordered = Array.from(orderedMapIds, id => {
    const sibling = siblings.get(id);
    if (!sibling) throw new RmvaMapStructureError('Map reorder requires every direct child exactly once');
    return sibling;
  });
  // Keep existing native order slots when they already define a strict sequence.
  const slots = ordered.flatMap(map => map.order !== undefined && integer(map.order, 1, Number.MAX_SAFE_INTEGER) ? [map.order] : [])
    .sort((a, b) => a - b);
  const keepSlots = slots.length === ordered.length && new Set(slots).size === ordered.length;
  ordered.forEach((sibling, index) => { sibling.order = keepSlots ? slots[index] : index + 1; });
  return orderedMapIds;
}

export function documentIds(event: MapEvent): string[] {
  return event.pages?.length ? event.pages.map(page => page.documentId) : [event.eventId];
}

function pageSummary(document: EventDefinition, index: number): MapEventPageSummary {
  const page = pageGraph(document.templateData?.page);
  if (!page || page.__class !== 'RPG::Event::Page') throw new Error(`Missing retained native page settings for ${document.metadata.id}; open and save it first`);
  const trigger = Number(page.ivars?.['@trigger']);
  return { pageIndex: index, documentId: document.metadata.id,
    triggerType: trigger === 1 || trigger === 2 ? 'Touch' : trigger === 3 || trigger === 4 ? 'Auto' : 'Action',
    hasCondition: pageHasConditions(page) };
}

function setPages(event: MapEvent, pages: MapEventPageSummary[]): void {
  event.pages = pages.map((page, pageIndex) => ({ ...page, pageIndex }));
  event.pageCount = pages.length;
  event.triggerType = pages[0].triggerType;
}

function validatePlacement(map: EditorMap, eventId: string, x: number, y: number): void {
  if (!integer(x, 0, map.width - 1) || !integer(y, 0, map.height - 1)
    || Object.entries(map.events).some(([key, event]) => key !== eventId && event.x === x && event.y === y)) throw new Error('Invalid or occupied event coordinate');
}

function eventReservations(state: RmvaProjectState, mapId: string, map: EditorMap): Record<string, number> {
  const ids = { ...eventIdMappingForMap(state, mapId, map.formatData?.rmvaMapId) };
  const reserved = map.formatData?.rmvaEventIds;
  function reserve(key: string, id: unknown): void {
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) throw new Error(`Invalid native event ID for ${key}`);
    if ((lookup(ids, key) !== undefined && ids[key] !== id) || Object.entries(ids).some(([other, existing]) => other !== key && existing === id)) {
      throw new Error(`Conflicting native event ID for ${key}`);
    }
    Object.defineProperty(ids, key, { value: id, writable: true, enumerable: true, configurable: true });
  }
  if (isRecord(reserved)) for (const [key, id] of Object.entries(reserved)) reserve(key, id);
  for (const [key, event] of Object.entries(map.events as Record<string, NativeEvent>)) {
    if (event.nativeEventId !== undefined) reserve(key, event.nativeEventId);
  }
  for (const key of Object.keys(map.events)) allocateEventId(ids, key);
  return ids;
}

export interface RmvaEventDraft {
  readonly state: RmvaProjectState;
  readonly documents: Record<string, EventDefinition | null>;
  readonly targetDocuments: Set<string>;
  readonly retiredDocumentIds: ReadonlySet<string>;
  readonly references: (id: string) => number;
  readonly removeDocuments: (event: MapEvent) => void;
  readonly documentExists: (id: string) => Promise<boolean>;
}

export async function applyRmvaEventCommand(map: EditorMap, command: Exclude<RmvaNativeMapCommand, { op: `map.${string}` }>, draft: RmvaEventDraft): Promise<void> {
  const key = command.mapId;
  const { documents, targetDocuments, retiredDocumentIds, references, removeDocuments } = draft;
      const event = lookup(map.events, command.eventId);
      if (command.op === 'event.create') {
        if (event || !validKey(command.eventId)) throw new Error('Event ID is invalid or in use');
        validatePlacement(map, command.eventId, command.x, command.y);
        const reserved = eventReservations(draft.state, key, map);
        if (lookup(reserved, command.eventId) !== undefined) throw new Error('Event ID is reserved');
        const nativeEventId = allocateEventId(reserved, command.eventId);
        const nativeEventName = nameValue(command.name);
        const graph = independentGraph(draft.state.eventTemplate);
        if (!isRecord(graph.ivars)) throw new Error('Invalid native event template');
        graph.ivars['@name'] = nativeEventName;
        const initial = buildMapEventDocuments({ mapId: key, imported: { events: [{ eventId: command.eventId, _rmvaEvent: graph }] } });
        if (!initial.length) throw new Error('Native event template has no pages');
        const pages = [];
        for (const { eventId: id, definition } of initial) {
          if (!DOCUMENT_KEY.test(id) || retiredDocumentIds.has(id) || lookup(documents, id) !== undefined || await draft.documentExists(id)) throw new Error(`Invalid or reserved event document ID: ${id}`);
          documents[id] = definition;
          targetDocuments.add(id);
          pages.push(pageSummary(definition, pages.length));
        }
        const placement: NativeEvent = { eventId: command.eventId, x: command.x, y: command.y, nativeEventId, nativeEventName, triggerType: 'Action' };
        setPages(placement, pages);
        map.events[command.eventId] = placement;
        map.formatData = { ...map.formatData, rmvaEventIds: reserved };
      } else {
        if (!event) throw new Error(`Missing event ${key}/${command.eventId}`);
        if (command.op === 'event.move') {
          validatePlacement(map, command.eventId, command.x, command.y);
          Object.assign(event, { x: command.x, y: command.y });
        } else if (command.op === 'event.delete') {
          map.formatData = { ...map.formatData, rmvaEventIds: eventReservations(draft.state, key, map) };
          removeDocuments(event);
          delete map.events[command.eventId];
        } else {
          const pages = documentIds(event).map((id, index) => {
            const definition = lookup(documents, id);
            if (references(id) !== 1) throw new Error(`Shared native event document ID: ${id}`);
            if (!definition || definition.metadata.id !== id) throw new Error(`Missing native event document ${id}; open and save it first`);
            return pageSummary(definition, index);
          });
          if (command.op === 'page.add' || command.op === 'page.duplicate') {
            const source = command.op === 'page.duplicate' ? pages.find(page => page.documentId === command.documentId) : undefined;
            if (command.op === 'page.duplicate' && !source) throw new Error('The native page document is not on this event');
            const original = source && documents[source.documentId];
            let suffix = Math.max(0, ...pages.map(({ documentId }) => parseMapEventPageId(documentId)?.pageIndex ?? 0)) + 1;
            let id = mapEventPageId(key, command.eventId, suffix);
            if (!DOCUMENT_KEY.test(id) || parseMapEventPageId(id)?.mapId !== key || parseMapEventPageId(id)?.eventId !== command.eventId) throw new Error('Unsupported map or event key for page creation');
            while (retiredDocumentIds.has(id) || lookup(documents, id) !== undefined || await draft.documentExists(id)) id = mapEventPageId(key, command.eventId, ++suffix);
            let definition: EventDefinition;
            if (original) {
              // Retain the document graph, layout and opaque native metadata as-is.
              // Only the document identity and its version history start over.
              const copy = clone(original);
              const now = new Date().toISOString();
              definition = { ...copy, metadata: { ...copy.metadata, id, createdAt: now, updatedAt: now, version: 1 } };
            } else {
              definition = commandListToEventDefinition(id, documents[pages[0].documentId]?.metadata.name ?? command.eventId, [{ code: 0, indent: 0, parameters: [] }]);
              definition.templateData = { page: newEventPage() };
            }
            documents[id] = definition;
            targetDocuments.add(id);
            pages.push(pageSummary(definition, pages.length));
          } else {
            const from = pages.findIndex(page => page.documentId === command.documentId);
            if (from < 0) throw new Error('The native page document is not on this event');
            if (command.op === 'page.remove') {
              if (pages.length <= 1) throw new Error('Cannot remove the last native event page');
              pages.splice(from, 1);
              targetDocuments.add(command.documentId);
              documents[command.documentId] = null;
            } else {
              if (!integer(command.to, 0, pages.length - 1)) throw new Error('Invalid page destination index');
              pages.splice(command.to, 0, ...pages.splice(from, 1));
            }
          }
          setPages(event, pages);
        }
      }
}
