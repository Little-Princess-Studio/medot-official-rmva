import { markRaw } from 'vue';
import type { MapEvent, MapEventPageSummary, RenderLayer } from '@core/store/useProjectStore';
import { assertNoUnlistedDrop, FIDELITY_MANIFEST as RMVA_FIDELITY_MANIFEST } from './fidelityManifest';
import { mapEventPageId } from './database/eventConvert';

export type JsonGraph = Record<string, unknown>;

export interface RmvaTilesetMeta {
  tileStride?: number;
}

export interface ImportedMapEvent extends MapEvent {
  _rmvaEvent: JsonGraph;
}

export interface ImportedMap {
  width: number;
  height: number;
  tilesetId: number;
  layers: RenderLayer[];
  events: ImportedMapEvent[];
  _rmvaOpaque: Record<string, unknown>;
}

interface RubyObjectNode extends JsonGraph {
  __class: string;
  ivars: Record<string, unknown>;
}

interface RubyArrayNode extends JsonGraph {
  __class: 'Array';
  items: unknown[];
}

interface RubyHashNode extends JsonGraph {
  __class: 'Hash';
  entries: [unknown, unknown][];
}

interface RefNode extends JsonGraph {
  __ref: number;
}

const MAPPED_MAP_IVARS = new Set(['@width', '@height', '@data', '@events', '@tileset_id']);
const TILE_LAYER_NAMES = ['z0', 'z1', 'z2', 'shadow'] as const;
const DEFAULT_TILE_STRIDE = 48;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRubyObject(value: unknown): value is RubyObjectNode {
  if (!isRecord(value)) return false;
  return typeof value.__class === 'string' && isRecord(value.ivars);
}

function isRubyArray(value: unknown): value is RubyArrayNode {
  return isRecord(value) && value.__class === 'Array' && Array.isArray(value.items);
}

function isRubyHash(value: unknown): value is RubyHashNode {
  if (!isRecord(value) || value.__class !== 'Hash' || !Array.isArray(value.entries)) return false;
  return value.entries.every((entry): entry is [unknown, unknown] => Array.isArray(entry) && entry.length === 2);
}

function isRef(value: unknown): value is RefNode {
  return isRecord(value) && typeof value.__ref === 'number';
}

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

    if (isRubyArray(node)) {
      stack.push(...node.items);
    } else if (isRubyHash(node)) {
      for (const [key, value] of node.entries) {
        stack.push(key, value);
      }
    } else if (isRubyObject(node)) {
      stack.push(...Object.values(node.ivars));
    }
  }

  return idMap;
}

function deref(value: unknown, idMap: Map<number, Record<string, unknown>>): unknown {
  let current = value;
  const seen = new Set<number>();

  while (isRef(current)) {
    const targetId = current.__ref;
    if (seen.has(targetId)) return current;
    seen.add(targetId);
    const target = idMap.get(targetId);
    if (target === undefined) return current;
    current = target;
  }

  return current;
}

function numberValue(value: unknown, label: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  throw new Error(`Invalid RPG::Map graph: ${label} must be a finite number`);
}

function optionalNumberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function requireRubyObject(value: unknown, className: string, label: string): RubyObjectNode {
  if (!isRubyObject(value) || value.__class !== className) {
    throw new Error(`Invalid RPG::Map graph: ${label} must be ${className}`);
  }

  return value;
}

function requireDataItems(value: unknown): unknown[] {
  if (isRubyArray(value)) return value.items;
  if (Array.isArray(value)) return value;
  throw new Error('Invalid RPG::Map graph: Table @data must be an Array node');
}

function translateTileId(tileId: number, tileStride: number): number {
  if (tileId === 0) return 0;
  const tsIndex = Math.floor(tileId / tileStride);
  const localId = tileId % tileStride;
  return tsIndex * 100000 + localId;
}

function tableCell(items: unknown[], width: number, height: number, x: number, y: number, z: number): number {
  const index = x + y * width + z * width * height;
  return optionalNumberValue(items[index]);
}

function buildLayer(
  name: (typeof TILE_LAYER_NAMES)[number],
  items: unknown[],
  width: number,
  height: number,
  z: number,
  tileStride: number
): RenderLayer {
  const data = Array.from({ length: height }, (_row, y) =>
    Array.from({ length: width }, (_column, x) => {
      const rawValue = tableCell(items, width, height, x, y, z);
      return name === 'shadow' ? rawValue : translateTileId(rawValue, tileStride);
    })
  );

  return {
    name,
    data: markRaw(data)
  };
}

function eventIdFromKey(key: unknown, eventNode: RubyObjectNode): string {
  if (typeof key === 'number' || typeof key === 'string') return String(key);
  const eventId = eventNode.ivars['@id'];
  return String(eventId ?? '');
}

function firstEventPage(eventNode: RubyObjectNode, idMap: Map<number, Record<string, unknown>>): RubyObjectNode | undefined {
  const pages = deref(eventNode.ivars['@pages'], idMap);
  if (!isRubyArray(pages)) return undefined;

  const firstPage = deref(pages.items[0], idMap);
  return isRubyObject(firstPage) ? firstPage : undefined;
}

function triggerTypeFromPage(page: RubyObjectNode | undefined): MapEvent['triggerType'] {
  const trigger = page === undefined ? 0 : optionalNumberValue(page.ivars['@trigger']);
  if (trigger === 1 || trigger === 2) return 'Touch';
  if (trigger === 3 || trigger === 4) return 'Auto';
  return 'Action';
}

/** The `*_valid` flags whose truthiness means a page carries an appearance condition. */
const PAGE_CONDITION_VALID_IVARS = [
  '@switch1_valid',
  '@switch2_valid',
  '@variable_valid',
  '@self_switch_valid',
  '@item_valid',
  '@actor_valid'
] as const;

/** True when the page's `@condition` object enables any appearance condition. */
function pageHasCondition(page: RubyObjectNode, idMap: Map<number, Record<string, unknown>>): boolean {
  const condition = deref(page.ivars['@condition'], idMap);
  if (!isRubyObject(condition)) return false;
  return PAGE_CONDITION_VALID_IVARS.some((ivar) => condition.ivars[ivar] === true);
}

/**
 * Build the read-only page-navigation summaries for one RMVA event. The
 * `documentId` matches the per-page `.event.json` id written by
 * `buildMapEventDocuments` (`map{mapId}-ev{eventId}-p{pageIndex}`), so the editor
 * routes to the exact document on disk. Metadata only — never an export source.
 */
function buildPageSummaries(
  mapId: string,
  eventId: string,
  eventNode: RubyObjectNode,
  idMap: Map<number, Record<string, unknown>>
): MapEventPageSummary[] {
  const pages = deref(eventNode.ivars['@pages'], idMap);
  if (!isRubyArray(pages)) return [];

  const summaries: MapEventPageSummary[] = [];
  pages.items.forEach((rawPage, pageIndex) => {
    const page = deref(rawPage, idMap);
    if (!isRubyObject(page)) return;
    summaries.push({
      pageIndex,
      documentId: mapEventPageId(mapId, eventId, pageIndex),
      triggerType: triggerTypeFromPage(page),
      hasCondition: pageHasCondition(page, idMap)
    });
  });

  return summaries;
}

function buildEvents(
  eventsValue: unknown,
  idMap: Map<number, Record<string, unknown>>,
  mapId: string
): ImportedMapEvent[] {
  const eventsHash = deref(eventsValue, idMap);
  if (!isRubyHash(eventsHash)) return [];

  const events: ImportedMapEvent[] = [];
  for (const [key, rawEvent] of eventsHash.entries) {
    const eventNode = deref(rawEvent, idMap);
    if (!isRubyObject(eventNode) || eventNode.__class !== 'RPG::Event') continue;

    const eventId = eventIdFromKey(key, eventNode);
    const pages = buildPageSummaries(mapId, eventId, eventNode, idMap);
    events.push({
      eventId,
      x: optionalNumberValue(eventNode.ivars['@x']),
      y: optionalNumberValue(eventNode.ivars['@y']),
      triggerType: triggerTypeFromPage(firstEventPage(eventNode, idMap)),
      pageCount: pages.length,
      pages,
      _rmvaEvent: eventNode
    });
  }

  return events;
}

function opaqueIvars(ivars: Record<string, unknown>): Record<string, unknown> {
  const opaque: Record<string, unknown> = {};
  for (const [ivar, value] of Object.entries(ivars)) {
    if (!MAPPED_MAP_IVARS.has(ivar)) opaque[ivar] = value;
  }

  return opaque;
}

function fidelityExportView(mapNode: RubyObjectNode, opaque: Record<string, unknown>): RubyObjectNode {
  return {
    __class: mapNode.__class,
    ivars: {
      '@width': mapNode.ivars['@width'],
      '@height': mapNode.ivars['@height'],
      '@data': mapNode.ivars['@data'],
      '@events': mapNode.ivars['@events'],
      '@tileset_id': mapNode.ivars['@tileset_id'],
      ...opaque
    }
  };
}

export function importRmvaMap(graph: JsonGraph, tilesetMeta?: RmvaTilesetMeta, mapId = ''): ImportedMap {
  const idMap = buildIdMap(graph);
  const mapNode = requireRubyObject(deref(graph, idMap), 'RPG::Map', 'root');
  const width = numberValue(mapNode.ivars['@width'], '@width');
  const height = numberValue(mapNode.ivars['@height'], '@height');
  const tilesetId = optionalNumberValue(mapNode.ivars['@tileset_id']);
  const tileStride = tilesetMeta?.tileStride ?? DEFAULT_TILE_STRIDE;

  const tableNode = requireRubyObject(deref(mapNode.ivars['@data'], idMap), 'Table', '@data');
  const tableWidth = numberValue(tableNode.ivars['@xsize'], 'Table @xsize');
  const tableHeight = numberValue(tableNode.ivars['@ysize'], 'Table @ysize');
  const tableDepth = numberValue(tableNode.ivars['@zsize'], 'Table @zsize');
  if (tableWidth !== width || tableHeight !== height || tableDepth < TILE_LAYER_NAMES.length) {
    throw new Error('Invalid RPG::Map graph: Table dimensions must match map width, height, and 4 layers');
  }

  const dataItems = requireDataItems(deref(tableNode.ivars['@data'], idMap));
  const layers = TILE_LAYER_NAMES.map((name, z) => buildLayer(name, dataItems, width, height, z, tileStride));
  const events = buildEvents(mapNode.ivars['@events'], idMap, mapId);
  const _rmvaOpaque = opaqueIvars(mapNode.ivars);

  assertNoUnlistedDrop(mapNode, fidelityExportView(mapNode, _rmvaOpaque), RMVA_FIDELITY_MANIFEST);

  return {
    width,
    height,
    tilesetId,
    layers,
    events,
    _rmvaOpaque
  };
}
