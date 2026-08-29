/**
 * Wave-4b common-event EXPORT boundary (byte-identity preserving).
 *
 * The database mapper ({@link ../mapper}) flattens each `RPG::CommonEvent` row into
 * a plain `{ id, name, trigger, switchId, list }` record, DESTROYING the Ruby object
 * graph (Tone/Color/AudioFile params become plain records, symbols become strings,
 * `__class`/`__id` are dropped). A reverse-export built on that flattened row can
 * never be byte-identical. So — exactly like map events — this module works on the
 * RETAINED raw `CommonEvents.rvdata2` graph instead:
 *
 *   - IMPORT: walk the raw table graph, hand each row's real `@list` of
 *     `RPG::EventCommand` graphs to `importEventCommands` (origin bytes ride in each
 *     node's `__rmvaGraph`), and wrap as an `EventDefinition` keyed `common-<id>`.
 *   - EXPORT: for each row whose flowchart was edited, recompile via
 *     `exportEventCommands` and replace ONLY that `RPG::CommonEvent`'s `@list` items
 *     inside the retained graph, in place. Untouched rows and untouched command
 *     parameters keep their exact original graph objects, so `dump_rvdata2` of the
 *     whole retained table is byte-identical for everything the user did not touch.
 *
 * Pure and fixture-testable: no fs, no Tauri. The caller supplies the parsed raw
 * table graph (from `parse_rvdata2`) and the fs glue around `dump_rvdata2`.
 */

import type { EventDefinition } from '../../../types/eventFile';
import {
  importEventCommands,
  exportEventCommands,
  type JsonGraph
} from '../eventCommands';
import {
  commandListToEventDefinition,
  eventDefinitionToCommandList,
  commonEventId
} from './eventConvert';

/** One common-event export unit: its stable id, the retained row graph, and doc. */
export interface RmvaCommonEventGraphDocument {
  /** Stable id used as the `.event.json` filename and editor `eventId`. */
  eventId: string;
  /** Display name (`@name`, or a fallback). */
  name: string;
  /** Source `common_events` row id. */
  rowId: string;
  /** The retained `RPG::CommonEvent` graph node (patched in place on export). */
  rowGraph: JsonGraph;
  /** The native event document built from the row's real command graphs. */
  definition: EventDefinition;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Ruby `{ __class:'Array', items }` or a bare array → its items (never nil-sliced). */
function rawArrayItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && value.__class === 'Array' && Array.isArray(value.items)) return value.items;
  return [];
}

/** Build id → node map so `__ref` links in the parsed graph can be resolved. */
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
    if (Array.isArray(node.items)) {
      stack.push(...node.items);
    } else if (Array.isArray(node.entries)) {
      for (const entry of node.entries) {
        if (Array.isArray(entry)) stack.push(entry[0], entry[1]);
      }
    } else if (isRecord(node.ivars)) {
      stack.push(...Object.values(node.ivars));
    }
  }
  return idMap;
}

/** Resolve a `{ __ref }` link to its target node (cycle-safe). */
function deref(value: unknown, idMap: Map<number, Record<string, unknown>>): unknown {
  let current = value;
  const seen = new Set<number>();
  while (isRecord(current) && typeof current.__ref === 'number') {
    const targetId = current.__ref;
    if (seen.has(targetId)) return current;
    seen.add(targetId);
    const target = idMap.get(targetId);
    if (target === undefined) return current;
    current = target;
  }
  return current;
}

function ivarString(ivars: Record<string, unknown>, key: string): string {
  const value = ivars[key];
  return typeof value === 'string' ? value : '';
}

function ivarId(ivars: Record<string, unknown>): string | null {
  const id = ivars['@id'];
  if (typeof id === 'string' && id.length > 0) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
}

/**
 * Build export documents for every `RPG::CommonEvent` in a raw `CommonEvents`
 * table graph. The table is a 1-indexed array whose element 0 is `nil`; each
 * non-nil entry is an `RPG::CommonEvent` object. Rows without a usable id or
 * command list are skipped. Each document retains the row graph node for in-place
 * export patching and carries a flowchart built from the row's REAL command graphs.
 */
export function buildCommonEventGraphDocuments(tableGraph: unknown): RmvaCommonEventGraphDocument[] {
  const idMap = buildIdMap(tableGraph);
  const root = deref(tableGraph, idMap);
  const items = rawArrayItems(root);

  const docs: RmvaCommonEventGraphDocument[] = [];
  for (const rawRow of items) {
    const rowGraph = deref(rawRow, idMap);
    if (!isRecord(rowGraph) || rowGraph.__class !== 'RPG::CommonEvent' || !isRecord(rowGraph.ivars)) {
      continue;
    }
    const ivars = rowGraph.ivars;
    const rowId = ivarId(ivars);
    if (rowId === null) continue;

    const listItems = rawArrayItems(deref(ivars['@list'], idMap)).map((item) => deref(item, idMap));
    const commands = importEventCommands(listItems as JsonGraph[]);
    const eventId = commonEventId(rowId);
    const name = ivarString(ivars, '@name') || `Common Event ${rowId}`;

    docs.push({
      eventId,
      name,
      rowId,
      rowGraph,
      definition: commandListToEventDefinition(eventId, name, commands)
    });
  }

  return docs;
}

/**
 * The plain top-level fields of a `RPG::CommonEvent` the database grid can edit
 * (mirrors the flattened row's `name`/`trigger`/`switchId`). Patched back onto the
 * retained graph's `@name`/`@trigger`/`@switch_id` ivars on export.
 */
export interface CommonEventTopLevelFields {
  name?: string;
  trigger?: number;
  switchId?: number;
}

/**
 * Patch one edited common-event flowchart back into its retained `RPG::CommonEvent`
 * graph, in place. Recompiles the flowchart to `RPG::EventCommand` graphs and
 * replaces the `@list` array's `items` (preserving the array node object itself so
 * its `__id`/link topology stays intact). Untouched commands replay their original
 * graph verbatim via `exportEventCommands`, so byte-identity holds for everything
 * the user did not edit.
 *
 * When `fields` is given, the grid-editable top-level ivars are also patched — but
 * ONLY for ivars that already exist on the graph, so an absent ivar is never added
 * (which would break byte-identity for rows the grid never touched). Returns true
 * on success.
 */
export function applyCommonEventGraphDocument(
  rowGraph: JsonGraph,
  definition: EventDefinition,
  fields?: CommonEventTopLevelFields
): boolean {
  if (!isRecord(rowGraph) || !isRecord(rowGraph.ivars)) return false;

  if (fields !== undefined) {
    const ivars = rowGraph.ivars;
    const has = (ivar: string): boolean => Object.prototype.hasOwnProperty.call(ivars, ivar);
    if (typeof fields.name === 'string' && has('@name')) {
      ivars['@name'] = fields.name;
    }
    if (typeof fields.trigger === 'number' && Number.isFinite(fields.trigger) && has('@trigger')) {
      ivars['@trigger'] = fields.trigger;
    }
    if (typeof fields.switchId === 'number' && Number.isFinite(fields.switchId) && has('@switch_id')) {
      ivars['@switch_id'] = fields.switchId;
    }
  }

  const commands = eventDefinitionToCommandList(definition);
  const exported = exportEventCommands(commands);

  const listNode = rowGraph.ivars['@list'];
  if (isRecord(listNode) && listNode.__class === 'Array' && Array.isArray(listNode.items)) {
    // Preserve the array node object (its __id / link topology); swap only items.
    listNode.items = exported;
    return true;
  }

  // Fallback: a bare array or missing node.
  rowGraph.ivars['@list'] = { __class: 'Array', items: exported };
  return true;
}
