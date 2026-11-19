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

import type { LogicFlow } from '@core/types/event';
import type { EventDefinition, EventMetadata } from '@core/types/eventFile';
import type { RmvaEventCommand } from '../eventCommands';
import { parseCommandTree, flattenCommandTree } from './eventTree';
import { buildLogicFlow, flattenLogicFlow } from './eventGraph';
import { RICH_COALESCERS } from './eventCoalesce';
import { STRUCTURAL_COALESCERS } from './eventStructural';

/** Forward: a flat RGSS command list → a Vue Flow graph (LAYER A then B). */
export function commandListToFlow(list: readonly RmvaEventCommand[]): LogicFlow {
  const flow = buildLogicFlow(parseCommandTree(list), RICH_COALESCERS, STRUCTURAL_COALESCERS);
  const remember = (id: string, handle: string, commands: RmvaEventCommand[]): void => {
    const node = flow.nodes.find(node => node.id === id);
    if (!node?.data) return;
    const previous = node.data.params.__rmvaEnds;
    node.data.params.__rmvaEnds = { ...(previous && typeof previous === 'object' ? previous : {}), [handle]: commands };
  };
  for (const node of [...flow.nodes].reverse()) {
    const origin = node.data?.params.__rmva;
    if (!origin || typeof origin !== 'object' || !('code' in origin) || origin.code !== 0) continue;
    const incoming = flow.edges.find(edge => edge.target === node.id);
    const outgoing = flow.edges.find(edge => edge.source === node.id);
    if (!incoming || outgoing) continue;
    const command = list.find(command => command === origin);
    if (command) {
      const ends = node.data?.params.__rmvaEnds;
      const following = ends && typeof ends === 'object' && 'out' in ends && Array.isArray(ends.out) ? ends.out : [];
      remember(incoming.source, incoming.sourceHandle ?? 'out', [command, ...following]);
    }
    flow.nodes = flow.nodes.filter(candidate => candidate !== node);
    flow.edges = flow.edges.filter(edge => edge !== incoming);
  }
  for (const node of flow.nodes) {
    const structural = STRUCTURAL_COALESCERS.find(coalescer => coalescer.nodeType === node.type);
    for (const handle of ['out', ...(structural?.branchHandles ?? [])]) {
      if (flow.edges.some(edge => edge.source === node.id && edge.sourceHandle === handle)) continue;
      const ends = node.data?.params.__rmvaEnds;
      if (!ends || typeof ends !== 'object' || !(handle in ends)) remember(node.id, handle, []);
    }
  }
  return flow;
}

/** Inverse: a Vue Flow graph → a flat RGSS command list (LAYER B⁻¹ then A⁻¹). */
export function flowToCommandList(flow: LogicFlow): RmvaEventCommand[] {
  return flowToCommandProjection(flow).commands;
}

export function flowToCommandProjection(flow: LogicFlow): { commands: RmvaEventCommand[]; nodeCommandIndices: Map<string, number> } {
  const origins = new Map<string, RmvaEventCommand>();
  const tree = flattenLogicFlow(flow, RICH_COALESCERS, STRUCTURAL_COALESCERS, (id, command) => origins.set(id, command), true);
  const commands = flattenCommandTree(tree);
  return { commands, nodeCommandIndices: new Map([...origins].map(([id, command]) => [id, commands.indexOf(command)])) };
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
