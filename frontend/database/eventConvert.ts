/**
 * Wave-0 boundary converters between an RGSS command list and a Medot native
 * event document.
 *
 * Composes the two pure layers:
 *   - LAYER A (eventTree.ts):  flat RmvaEventCommand[] ⇄ CommandTree
 *   - LAYER B (eventGraph.ts): CommandTree ⇄ LogicFlow (Vue Flow nodes+edges)
 *
 * Forward (import boundary):
 *   RmvaEventCommand[]  →  LogicFlow  →  EventDefinition (.event.json)
 * Inverse (export boundary):
 *   EventDefinition / LogicFlow  →  RmvaEventCommand[]  →  (exportEventCommands)
 *
 * Note the import path begins AFTER `importEventCommands` (355/655 grouped, opaque
 * retained) and the export path ends BEFORE `exportEventCommands` (which turns the
 * flat list back into a Marshal-equal `RPG::EventCommand` graph). Keeping those
 * two existing functions at the edges preserves the byte-identity guarantee.
 */

import type { LogicFlow } from '../../../types/event';
import type { EventDefinition, EventMetadata } from '../../../types/eventFile';
import type { RmvaEventCommand } from '../eventCommands';
import { parseCommandTree, flattenCommandTree } from './eventTree';
import { buildLogicFlow, flattenLogicFlow } from './eventGraph';
import { RICH_COALESCERS } from './eventCoalesce';
import { STRUCTURAL_COALESCERS } from './eventStructural';

/** Forward: a flat RGSS command list → a Vue Flow graph (LAYER A then B). */
export function commandListToFlow(list: readonly RmvaEventCommand[]): LogicFlow {
  return buildLogicFlow(parseCommandTree(list), RICH_COALESCERS, STRUCTURAL_COALESCERS);
}

/** Inverse: a Vue Flow graph → a flat RGSS command list (LAYER B⁻¹ then A⁻¹). */
export function flowToCommandList(flow: LogicFlow): RmvaEventCommand[] {
  return flattenCommandTree(flattenLogicFlow(flow, RICH_COALESCERS, STRUCTURAL_COALESCERS));
}

/** Stable event id for a map event page, e.g. `map5-ev12-p1`. */
export function mapEventPageId(mapId: string | number, eventId: string | number, pageIndex: number): string {
  return `map${mapId}-ev${eventId}-p${pageIndex}`;
}

/** The parts of a map-event-page document id, as parsed by {@link parseMapEventPageId}. */
export interface ParsedMapEventPageId {
  mapId: string;
  eventId: string;
  pageIndex: number;
}

const MAP_EVENT_PAGE_ID_PATTERN = /^map(.+)-ev(.+)-p(\d+)$/;

/**
 * Inverse of {@link mapEventPageId}: recover `{ mapId, eventId, pageIndex }` from a
 * document id, or `null` when the id is not a map-event-page id (e.g. a
 * `common-7` id or a freshly-created `evt_...` id). Used to decide whether the
 * page-tab wrapper applies and to route a tab click back to a sibling page.
 */
export function parseMapEventPageId(documentId: string): ParsedMapEventPageId | null {
  const match = MAP_EVENT_PAGE_ID_PATTERN.exec(documentId);
  if (match === null) return null;
  return { mapId: match[1], eventId: match[2], pageIndex: Number(match[3]) };
}

/** Stable event id for a common event, e.g. `common-7`. */
export function commonEventId(id: string | number): string {
  return `common-${id}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Wrap a command list as a native `EventDefinition` ready for
 * `EventFileService.saveEventData`. `name`/`id` identify the source so the export
 * boundary can route the recompiled list back to the right page/common event.
 */
export function commandListToEventDefinition(
  id: string,
  name: string,
  list: readonly RmvaEventCommand[],
  existing?: EventMetadata
): EventDefinition {
  const metadata: EventMetadata = {
    id,
    name,
    createdAt: existing?.createdAt ?? nowIso(),
    updatedAt: nowIso(),
    version: (existing?.version ?? 0) + 1,
    viewport: existing?.viewport
  };
  return { metadata, logic: commandListToFlow(list) };
}

/** Inverse of {@link commandListToEventDefinition}: recover the flat command list. */
export function eventDefinitionToCommandList(definition: EventDefinition): RmvaEventCommand[] {
  return flowToCommandList(definition.logic);
}
