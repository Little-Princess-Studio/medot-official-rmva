/**
 * Wave-0 event persistence boundary.
 *
 * Bridges imported RMVA maps and Medot's native event documents:
 *   - IMPORT: for every page of every map event, produce an `EventDefinition`
 *     (a flowchart of `rmva.command` nodes) keyed by a stable id, ready to write
 *     as `<id>.event.json` via `EventFileService`.
 *   - EXPORT: given the (possibly edited) flowchart for each page, recompile to a
 *     flat command list and write it back into the retained `RPG::Event` page
 *     graph's `@list`, so `buildMapGraph`/`dump_rvdata2` emit it.
 *
 * Pure and fixture-testable: no fs, no Tauri. `App.vue` supplies the thin fs glue
 * (read/write the `.event.json` files) around these functions.
 */

import type { EventDefinition } from '@core/types/eventFile';
import { pageGraph } from './eventPage';
import {
  importEventCommands,
  exportEventCommands,
  type RmvaEventCommand,
  type JsonGraph,
  type JsonGraph as EventJsonGraph
} from '../eventCommands';
import {
  commandListToEventDefinition,
  eventDefinitionToCommandList,
  mapEventPageId
} from './eventConvert';

/** One persisted event document plus the routing key for export write-back. */
export interface RmvaEventDocument {
  /** Stable id used as the `.event.json` filename and editor `eventId`. */
  eventId: string;
  /** Display name (event name + page suffix when multi-page). */
  name: string;
  /** Source map id (for export routing). */
  mapId: string;
  /** Source RPG::Event `@id`. */
  rmvaEventId: string;
  /** Page index within the event. */
  pageIndex: number;
  /** The native event document to persist. */
  definition: EventDefinition;
}

interface ImportedEventLike {
  eventId: string;
  _rmvaEvent: JsonGraph;
}

interface ImportedMapLike {
  events: ImportedEventLike[];
}

interface ImportedRmvaMapLike {
  mapId: string;
  imported: ImportedMapLike;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function arrayItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && value.__class === 'Array' && Array.isArray(value.items)) return value.items;
  return [];
}

function eventName(eventNode: JsonGraph): string {
  if (isRecord(eventNode) && isRecord(eventNode.ivars)) {
    const name = eventNode.ivars['@name'];
    if (typeof name === 'string' && name.length > 0) return name;
  }
  return '';
}

function pageList(pageNode: unknown): EventJsonGraph[] {
  if (!isRecord(pageNode) || !isRecord(pageNode.ivars)) return [];
  return arrayItems(pageNode.ivars['@list']) as EventJsonGraph[];
}

/** Page nodes of an `RPG::Event` graph, in order. */
function eventPages(eventNode: JsonGraph): Record<string, unknown>[] {
  if (!isRecord(eventNode) || !isRecord(eventNode.ivars)) return [];
  return arrayItems(eventNode.ivars['@pages']).filter(isRecord);
}

/**
 * Build the per-page event documents for one imported map. Each page becomes a
 * separate document so byte-identity is preserved page-by-page; the display name
 * carries a `(page N)` suffix only when the event has more than one page.
 */
export function buildMapEventDocuments(map: ImportedRmvaMapLike): RmvaEventDocument[] {
  const docs: RmvaEventDocument[] = [];

  for (const event of map.imported.events) {
    const pages = eventPages(event._rmvaEvent);
    const baseName = eventName(event._rmvaEvent) || `Event ${event.eventId}`;

    pages.forEach((page, pageIndex) => {
      const list = importEventCommands(pageList(page));
      const eventId = mapEventPageId(map.mapId, event.eventId, pageIndex);
      const name = pages.length > 1 ? `${baseName} (page ${pageIndex + 1})` : baseName;
      docs.push({
        eventId,
        name,
        mapId: map.mapId,
        rmvaEventId: event.eventId,
        pageIndex,
        definition: { ...commandListToEventDefinition(eventId, name, list), templateData: { page: pageGraph(page,map) } }
      });
    });
  }

  return docs;
}

/** Build event documents for every imported map. */
export function buildAllEventDocuments(maps: readonly ImportedRmvaMapLike[]): RmvaEventDocument[] {
  return maps.flatMap((map) => buildMapEventDocuments(map));
}

/**
 * Write a recompiled command list back into a page graph's `@list`, in place.
 * Replaces the array's `items` so the retained `RPG::Event` graph (which the map
 * exporter dumps) carries the edited/unchanged commands. Returns true on success.
 */
export function writePageList(pageNode: unknown, list: readonly RmvaEventCommand[]): boolean {
  if (!isRecord(pageNode) || !isRecord(pageNode.ivars)) return false;

  const exported = exportEventCommands([...list]);
  const listNode = pageNode.ivars['@list'];

  if (isRecord(listNode) && listNode.__class === 'Array' && Array.isArray(listNode.items)) {
    listNode.items = exported;
    return true;
  }

  // Fallback: a bare array (no Ruby wrapper) or missing node.
  pageNode.ivars['@list'] = { __class: 'Array', items: exported };
  return true;
}

/**
 * Apply one edited event document back onto its map's retained `RPG::Event`
 * graph. Looks up the event by `rmvaEventId`, then the page by `pageIndex`, and
 * writes the recompiled list. Returns true when the target page was found.
 */
export function applyEventDocument(map: ImportedRmvaMapLike, doc: RmvaEventDocument): boolean {
  const event = map.imported.events.find((candidate) => candidate.eventId === doc.rmvaEventId);
  if (event === undefined) return false;

  const pages = eventPages(event._rmvaEvent);
  const page = pages[doc.pageIndex];
  if (page === undefined) return false;

  const settings = doc.definition.templateData?.page;
  if (isRecord(settings) && isRecord(settings.ivars) && isRecord(page.ivars)) {
    for (const [key,value] of Object.entries(settings.ivars)) if (key !== '@list') page.ivars[key] = value;
  }
  return writePageList(page, eventDefinitionToCommandList(doc.definition));
}
