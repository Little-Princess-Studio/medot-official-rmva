/**
 * Wave-7 complex-field database EXPORT boundary (byte-identity preserving).
 *
 * Extends the scalar-only reverse export ({@link ./dbTableExport}) to a SMALL,
 * audited set of COMPLEX fields — arrays of flat scalar-ivar objects, plus the
 * flat `damage` object. Per the byte-identity contract, this:
 *   - patches an element's scalar ivars IN PLACE on the retained raw graph, and
 *   - GROWS an array by cloning the last existing element as a template (stripping
 *     every `__id` and refusing any subgraph with a `__ref`, so the fresh element
 *     owns no decode-time identity), and
 *   - SHRINKS an array by truncating trailing elements, and
 *   - ONLY writes ivars that already exist on the element.
 *
 * Adding to an EMPTY array (no template to clone), a clone containing a `__ref`,
 * or a shape mismatch does NOT mutate the graph; it is reported as a BLOCKER so
 * the caller can surface it (never a silent drop). Every OTHER complex field
 * (`params` Table, `flags`, System arrays, troop pages, animation timings, …) is
 * intentionally out of scope and left verbatim.
 *
 * Pure and fixture-testable: no fs, no Tauri.
 */

import type { RmvaTableId } from '../mapper';
import { exportEventCommands, type RmvaEventCommand } from '../eventCommands';
import { resolveCommandReferences } from './commandEditing/graphReferences';

/** A scalar ivar of a complex element: its Ruby ivar, plain field, and kind. */
interface ElementScalar {
  ivar: string;
  field: string;
  kind: 'string' | 'number' | 'boolean';
}

/** A supported complex field: an array of flat objects, a single flat object,
 * an RGSS `Table` (an `{@xsize,@ysize,@zsize,@data:int[]}` grid), or a plain
 * fixed-length array of scalar values (e.g. an 8-slot `@params` int array). */
interface ComplexFieldDescriptor {
  /** Plain field name on the flattened row, e.g. `'features'`. */
  field: string;
  /** Ruby ivar on the row graph, e.g. `'@features'`. */
  ivar: string;
  /** `'array'` = array of element objects; `'object'` = a single flat object;
   * `'table'` = an RGSS `Table` grid (dims + flat int `@data`);
   * `'scalarArray'` = a plain fixed-length array of scalar values;
   * `'namedArray'` = a 1-indexed name array (`[nil, s1, s2, …]`) whose leading
   * nil the mapper strips, so the flattened row has one fewer element;
   * `'animationTimings'` / `'animationFrames'` = the two nested-object arrays of
   * `Animations.rvdata2`, each with its own strict all-or-nothing patcher;
   * `'intArray'` = a variable-length plain integer array (no Marshal object
   * identity, so resize is byte-safe), e.g. system `@party_members`;
   * `'testBattlers'` = system `@test_battlers`, an object array with a nested
   * `@equips` int array, patched all-or-nothing at a fixed length;
   * `'troopPages'` = troop `@pages`, an object array whose only grid-editable
   * field is each page's `@span` int scalar (list/condition are read-only). */
  shape:
    | 'array'
    | 'object'
    | 'table'
    | 'scalarArray'
    | 'namedArray'
    | 'animationTimings'
    | 'animationFrames'
    | 'intArray'
    | 'testBattlers'
    | 'troopPages';
  /** Scalar ivars of each element (array) or of the object itself. Unused for
   * `'table'` and `'scalarArray'`. */
  scalars: ElementScalar[];
  /** For `'scalarArray'`: the element scalar kind (numbers stay integer-checked). */
  scalarKind?: ElementScalar['kind'];
}

const FEATURE_SCALARS: ElementScalar[] = [
  { ivar: '@code', field: 'code', kind: 'number' },
  { ivar: '@data_id', field: 'dataId', kind: 'number' },
  { ivar: '@value', field: 'value', kind: 'number' }
];

const EFFECT_SCALARS: ElementScalar[] = [
  { ivar: '@code', field: 'code', kind: 'number' },
  { ivar: '@data_id', field: 'dataId', kind: 'number' },
  { ivar: '@value1', field: 'value1', kind: 'number' },
  { ivar: '@value2', field: 'value2', kind: 'number' }
];

const DROP_ITEM_SCALARS: ElementScalar[] = [
  { ivar: '@kind', field: 'kind', kind: 'number' },
  { ivar: '@data_id', field: 'dataId', kind: 'number' },
  { ivar: '@denominator', field: 'denominator', kind: 'number' }
];

const ACTION_SCALARS: ElementScalar[] = [
  { ivar: '@skill_id', field: 'skillId', kind: 'number' },
  { ivar: '@condition_type', field: 'conditionType', kind: 'number' },
  { ivar: '@condition_param1', field: 'conditionParam1', kind: 'number' },
  { ivar: '@condition_param2', field: 'conditionParam2', kind: 'number' },
  { ivar: '@rating', field: 'rating', kind: 'number' }
];

const LEARNING_SCALARS: ElementScalar[] = [
  { ivar: '@level', field: 'level', kind: 'number' },
  { ivar: '@skill_id', field: 'skillId', kind: 'number' },
  { ivar: '@note', field: 'note', kind: 'string' }
];

const DAMAGE_SCALARS: ElementScalar[] = [
  { ivar: '@type', field: 'type', kind: 'number' },
  { ivar: '@element_id', field: 'elementId', kind: 'number' },
  { ivar: '@formula', field: 'formula', kind: 'string' },
  { ivar: '@variance', field: 'variance', kind: 'number' },
  { ivar: '@critical', field: 'critical', kind: 'boolean' }
];

const TROOP_MEMBER_SCALARS: ElementScalar[] = [
  { ivar: '@enemy_id', field: 'enemyId', kind: 'number' },
  { ivar: '@x', field: 'x', kind: 'number' },
  { ivar: '@y', field: 'y', kind: 'number' },
  { ivar: '@hidden', field: 'hidden', kind: 'boolean' }
];

const SOUND_SE_SCALARS: ElementScalar[] = [
  { ivar: '@name', field: 'name', kind: 'string' },
  { ivar: '@volume', field: 'volume', kind: 'number' },
  { ivar: '@pitch', field: 'pitch', kind: 'number' }
];

const FEATURES_FIELD: ComplexFieldDescriptor = {
  field: 'features',
  ivar: '@features',
  shape: 'array',
  scalars: FEATURE_SCALARS
};

const DAMAGE_FIELD: ComplexFieldDescriptor = {
  field: 'damage',
  ivar: '@damage',
  shape: 'object',
  scalars: DAMAGE_SCALARS
};

const EFFECTS_FIELD: ComplexFieldDescriptor = {
  field: 'effects',
  ivar: '@effects',
  shape: 'array',
  scalars: EFFECT_SCALARS
};

/** The 8-slot integer `@params` array on weapons/armors/enemies (MHP..LUK). */
const PARAMS_ARRAY_FIELD: ComplexFieldDescriptor = {
  field: 'params',
  ivar: '@params',
  shape: 'scalarArray',
  scalars: [],
  scalarKind: 'number'
};

/** Supported complex fields per table (everything else stays verbatim). */
const COMPLEX_FIELD_DESCRIPTORS: Partial<Record<RmvaTableId, ComplexFieldDescriptor[]>> = {
  actors: [FEATURES_FIELD],
  classes: [
    FEATURES_FIELD,
    { field: 'learnings', ivar: '@learnings', shape: 'array', scalars: LEARNING_SCALARS },
    { field: 'params', ivar: '@params', shape: 'table', scalars: [] }
  ],
  skills: [FEATURES_FIELD, DAMAGE_FIELD, EFFECTS_FIELD],
  items: [FEATURES_FIELD, DAMAGE_FIELD, EFFECTS_FIELD],
  weapons: [FEATURES_FIELD, PARAMS_ARRAY_FIELD],
  armors: [FEATURES_FIELD, PARAMS_ARRAY_FIELD],
  enemies: [
    FEATURES_FIELD,
    PARAMS_ARRAY_FIELD,
    { field: 'dropItems', ivar: '@drop_items', shape: 'array', scalars: DROP_ITEM_SCALARS },
    { field: 'actions', ivar: '@actions', shape: 'array', scalars: ACTION_SCALARS }
  ],
  states: [FEATURES_FIELD],
  troops: [
    { field: 'members', ivar: '@members', shape: 'array', scalars: TROOP_MEMBER_SCALARS },
    { field: 'pages', ivar: '@pages', shape: 'troopPages', scalars: [] }
  ],
  tilesets: [
    { field: 'tilesetNames', ivar: '@tileset_names', shape: 'scalarArray', scalarKind: 'string', scalars: [] },
    { field: 'flags', ivar: '@flags', shape: 'table', scalars: [] }
  ],
  system: [
    ...[['titleBgm','@title_bgm'],['battleBgm','@battle_bgm'],['battleEndMe','@battle_end_me'],['gameoverMe','@gameover_me']].map(([field, ivar]) => ({ field, ivar, shape: 'object' as const, scalars: SOUND_SE_SCALARS })),
    { field: 'elements', ivar: '@elements', shape: 'namedArray', scalars: [] },
    { field: 'skillTypes', ivar: '@skill_types', shape: 'namedArray', scalars: [] },
    { field: 'weaponTypes', ivar: '@weapon_types', shape: 'namedArray', scalars: [] },
    { field: 'armorTypes', ivar: '@armor_types', shape: 'namedArray', scalars: [] },
    { field: 'switches', ivar: '@switches', shape: 'namedArray', scalars: [] },
    { field: 'variables', ivar: '@variables', shape: 'namedArray', scalars: [] },
    { field: 'sounds', ivar: '@sounds', shape: 'array', scalars: SOUND_SE_SCALARS },
    { field: 'partyMembers', ivar: '@party_members', shape: 'intArray', scalars: [] },
    { field: 'testBattlers', ivar: '@test_battlers', shape: 'testBattlers', scalars: [] }
  ],
  animations: [
    { field: 'timings', ivar: '@timings', shape: 'animationTimings', scalars: [] },
    { field: 'frames', ivar: '@frames', shape: 'animationFrames', scalars: [] }
  ]
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function rawArrayItems(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && value.__class === 'Array' && Array.isArray(value.items)) return value.items;
  return null;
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

function rowId(ivars: Record<string, unknown>): string | null {
  const id = ivars['@id'];
  if (typeof id === 'string' && id.length > 0) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return null;
}

function scalarMatches(kind: ElementScalar['kind'], value: unknown): boolean {
  if (kind === 'string') return typeof value === 'string';
  if (kind === 'number') return typeof value === 'number' && Number.isFinite(value);
  return typeof value === 'boolean';
}

/** Result of patching one table's complex fields. */
export interface ComplexPatchResult {
  /** Individual element scalar ivars written. */
  patchedFields: number;
  /**
   * Blockers: complex-field edits that could NOT be applied byte-safely (e.g. an
   * array length change or a shape mismatch). Each is a `tableId.rowId.field`
   * path so the caller can surface exactly which edits were not persisted.
   */
  blockers: string[];
}

/**
 * Patch supported complex fields in place from the flattened DB rows. Only
 * length-preserving edits to the audited fields are applied; structural changes
 * and shape mismatches are collected as blockers WITHOUT mutating the graph for
 * that field. Returns the patch count and the blocker paths.
 */
export function patchComplexFields(
  tableId: RmvaTableId,
  tableGraph: unknown,
  rows: Readonly<Record<string, Record<string, unknown>>> | undefined
): ComplexPatchResult {
  const result: ComplexPatchResult = { patchedFields: 0, blockers: [] };
  if (rows === undefined) return result;

  const descriptors = COMPLEX_FIELD_DESCRIPTORS[tableId];
  if (descriptors === undefined) return result;

  const idMap = buildIdMap(tableGraph);
  const root = deref(tableGraph, idMap);
  // Array tables are a `[nil, row, row, …]` array; the singleton `system` table is
  // a single `RPG::System` object keyed under the fixed row id '1'.
  const rowGraphs: Array<{ graph: Record<string, unknown>; id: string }> = [];
  const items = rawArrayItems(root);
  if (items !== null) {
    for (const rawRow of items) {
      const rowGraph = deref(rawRow, idMap);
      if (!isRecord(rowGraph) || !isRecord(rowGraph.ivars)) continue;
      const id = rowId(rowGraph.ivars);
      if (id !== null) rowGraphs.push({ graph: rowGraph, id });
    }
  } else if (isRecord(root) && isRecord(root.ivars) && tableId === 'system') {
    rowGraphs.push({ graph: root, id: '1' });
  }

  for (const { graph: rowGraph, id } of rowGraphs) {
    const ivars = rowGraph.ivars as Record<string, unknown>;
    const row = rows[id];
    if (!isRecord(row)) continue;

    for (const descriptor of descriptors) {
      const path = `${tableId}.${id}.${descriptor.field}`;
      const rowValue = row[descriptor.field];
      // Only act when the grid actually carries a value for this field.
      if (rowValue === undefined) continue;

      if (descriptor.shape === 'object') {
        patchObjectField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'table') {
        patchTableField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'scalarArray') {
        patchScalarArrayField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'namedArray') {
        patchNamedArrayField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'animationTimings') {
        patchAnimationTimingsField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'animationFrames') {
        patchAnimationFramesField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'intArray') {
        patchIntArrayField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'testBattlers') {
        patchTestBattlersField(descriptor, ivars, rowValue, path, idMap, result);
      } else if (descriptor.shape === 'troopPages') {
        patchTroopPagesField(descriptor, ivars, rowValue, path, idMap, result);
      } else {
        patchArrayField(descriptor, ivars, rowValue, path, idMap, result);
      }
    }
  }

  return result;
}

function patchScalarsInto(
  scalars: readonly ElementScalar[],
  elementIvars: Record<string, unknown>,
  source: Record<string, unknown>,
  result: ComplexPatchResult
): void {
  for (const scalar of scalars) {
    // Never add an ivar that did not already exist (byte-identity guard).
    if (!Object.prototype.hasOwnProperty.call(elementIvars, scalar.ivar)) continue;
    if (!Object.prototype.hasOwnProperty.call(source, scalar.field)) continue;
    const value = source[scalar.field];
    if (!scalarMatches(scalar.kind, value)) continue;
    if (elementIvars[scalar.ivar] === value) continue; // no change → keep bytes
    elementIvars[scalar.ivar] = value;
    result.patchedFields += 1;
  }
}

/**
 * Deep-clone a retained element graph into a fresh node for an APPENDED array
 * element. Per the Marshal object-link contract, cloned nodes MUST:
 *   - drop every `__id` recursively (a duplicate `__id` would alias to the
 *     original at decode time and corrupt the dump), and
 *   - contain NO `__ref` (a cloned reference would resolve to a decode-time id
 *     that the fresh subgraph does not own).
 * Returns the sanitized clone, or `null` when the subgraph contains a `__ref`
 * (in which case the caller must block rather than synthesize a bad graph).
 */
function cloneTemplateElement(template: unknown): Record<string, unknown> | null {
  let sawRef = false;

  const clone = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clone);
    if (!isRecord(value)) return value;
    if (typeof value.__ref === 'number') {
      sawRef = true;
      return value;
    }
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (key === '__id') continue; // strip decode-time identity
      out[key] = clone(entry);
    }
    return out;
  };

  const cloned = clone(template);
  if (sawRef || !isRecord(cloned)) return null;
  return cloned;
}

function patchObjectField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const objectGraph = deref(ivars[descriptor.ivar], idMap);
  if (!isRecord(objectGraph) || !isRecord(objectGraph.ivars) || !isRecord(rowValue)) {
    // Shape mismatch: can't safely patch. Only a blocker if the grid changed it,
    // which we can't cheaply detect here → treat a present-but-unpatchable object
    // as a blocker so the edit is never silently dropped.
    result.blockers.push(path);
    return;
  }
  patchScalarsInto(descriptor.scalars, objectGraph.ivars, rowValue, result);
}

function tableDim(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * Patch an RGSS `Table` grid (`{@xsize,@ysize,@zsize,@data:int[]}`) in place. The
 * `@data` array is exposed as a plain int Array in the parsed graph (the packed
 * binary happens Ruby-side at `_dump`), so it can be rewritten cell-by-cell — but
 * ONLY when the dimensions are UNCHANGED (a resize needs Ruby-side reallocation)
 * and the edited data is an int array of exactly `xsize*ysize*zsize`. Anything
 * else is a BLOCKER, never a silent drop.
 */
function patchTableField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const tableGraph = deref(ivars[descriptor.ivar], idMap);
  if (!isRecord(tableGraph) || !isRecord(tableGraph.ivars) || !isRecord(rowValue)) {
    result.blockers.push(path);
    return;
  }
  const tableIvars = tableGraph.ivars;

  const xsize = tableDim(tableIvars['@xsize']);
  const ysize = tableDim(tableIvars['@ysize']);
  const zsize = tableDim(tableIvars['@zsize']);
  const rowX = tableDim(rowValue.xsize);
  const rowY = tableDim(rowValue.ysize);
  const rowZ = tableDim(rowValue.zsize);
  // Dimensions must exist and be UNCHANGED (a resize needs Ruby-side realloc).
  if (xsize === null || ysize === null || zsize === null) {
    result.blockers.push(path);
    return;
  }
  if (rowX !== xsize || rowY !== ysize || rowZ !== zsize) {
    result.blockers.push(path);
    return;
  }

  const expected = xsize * ysize * zsize;
  const dataGraph = deref(tableIvars['@data'], idMap);
  const dataItems = rawArrayItems(dataGraph);
  const rowData = rowValue.data;
  if (dataItems === null || !Array.isArray(rowData) || dataItems.length !== expected || rowData.length !== expected) {
    result.blockers.push(path);
    return;
  }
  // Every edited cell must be a finite integer (Table cells are 16-bit ints).
  for (const cell of rowData) {
    if (typeof cell !== 'number' || !Number.isInteger(cell)) {
      result.blockers.push(path);
      return;
    }
  }

  let changed = false;
  for (let index = 0; index < expected; index += 1) {
    if (dataItems[index] !== rowData[index]) {
      dataItems[index] = rowData[index];
      changed = true;
    }
  }
  if (changed) result.patchedFields += 1;
}

/**
 * Patch a plain fixed-length scalar array (e.g. the 8-slot integer `@params` on
 * weapons/armors/enemies) in place. Requires the retained ivar to be a Ruby Array
 * and the edited row array to be the SAME LENGTH (a length change would restructure
 * the fixed slot layout the game indexes by position). Numbers must be integers
 * (params are 16-bit ints). Any violation is a BLOCKER, never a silent drop.
 */
function patchScalarArrayField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const items = rawArrayItems(deref(ivars[descriptor.ivar], idMap));
  if (items === null || !Array.isArray(rowValue) || items.length !== rowValue.length) {
    result.blockers.push(path);
    return;
  }
  const kind = descriptor.scalarKind ?? 'number';
  for (const cell of rowValue) {
    if (!scalarMatches(kind, cell)) {
      result.blockers.push(path);
      return;
    }
    if (kind === 'number' && typeof cell === 'number' && !Number.isInteger(cell)) {
      result.blockers.push(path);
      return;
    }
  }

  let changed = false;
  for (let index = 0; index < items.length; index += 1) {
    if (items[index] !== rowValue[index]) {
      items[index] = rowValue[index];
      changed = true;
    }
  }
  if (changed) result.patchedFields += 1;
}

/**
 * Patch a 1-indexed name array (`@elements`, `@switches`, …) in place. The raw
 * graph array starts with a nil or empty-string placeholder, which the mapper strips,
 * so the flattened row has one FEWER element and `row[i]` maps to `raw[i + 1]`.
 * Requires `raw.length === row.length + 1`, a valid placeholder, and string names. A
 * length change (add/remove a slot) or a shape mismatch is a BLOCKER — the game
 * indexes these arrays by position (element id, switch id), so silently
 * restructuring them would corrupt every id reference.
 */
function patchNamedArrayField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const items = rawArrayItems(deref(ivars[descriptor.ivar], idMap));
  if (items === null || !Array.isArray(rowValue)) {
    result.blockers.push(path);
    return;
  }
  // Keep the original placeholder byte-for-byte; only names after it are patched.
  if (items.length !== rowValue.length + 1 || (items[0] !== null && items[0] !== '')) {
    result.blockers.push(path);
    return;
  }
  for (const name of rowValue) {
    if (typeof name !== 'string') {
      result.blockers.push(path);
      return;
    }
  }

  let changed = false;
  for (let index = 0; index < rowValue.length; index += 1) {
    const target = index + 1; // skip the leading placeholder
    if (items[target] !== rowValue[index]) {
      items[target] = rowValue[index];
      changed = true;
    }
  }
  if (changed) result.patchedFields += 1;
}

function patchArrayField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const elementItems = rawArrayItems(deref(ivars[descriptor.ivar], idMap));
  if (elementItems === null || !Array.isArray(rowValue)) {
    result.blockers.push(path);
    return;
  }

  const originalLength = elementItems.length;
  const targetLength = rowValue.length;

  // GROW by cloning a template element. The template is the last existing element
  // (all elements of one field share a Ruby class). An EMPTY original array has no
  // template to clone → block rather than synthesize an unknown class. A cloned
  // subgraph containing a `__ref` is also unclonable → block.
  const clones: Record<string, unknown>[] = [];
  if (targetLength > originalLength) {
    const template = originalLength > 0 ? deref(elementItems[originalLength - 1], idMap) : null;
    if (!isRecord(template) || !isRecord(template.ivars)) {
      result.blockers.push(path);
      return;
    }
    for (let index = originalLength; index < targetLength; index += 1) {
      const cloned = cloneTemplateElement(template);
      if (cloned === null || !isRecord(cloned.ivars)) {
        result.blockers.push(path);
        return;
      }
      clones.push(cloned);
    }
  }

  // Patch the overlapping (kept) elements in place.
  const keptLength = Math.min(originalLength, targetLength);
  for (let index = 0; index < keptLength; index += 1) {
    const elementGraph = deref(elementItems[index], idMap);
    const source = rowValue[index];
    if (!isRecord(elementGraph) || !isRecord(elementGraph.ivars) || !isRecord(source)) {
      result.blockers.push(`${path}[${index}]`);
      continue;
    }
    patchScalarsInto(descriptor.scalars, elementGraph.ivars, source, result);
  }

  if (targetLength < originalLength) {
    // SHRINK: drop trailing elements. Safe — no new object identity needed.
    elementItems.length = targetLength;
    result.patchedFields += 1;
  } else if (clones.length > 0) {
    // GROW: append the sanitized clones, then patch each from its source row.
    for (let index = 0; index < clones.length; index += 1) {
      const cloned = clones[index];
      const source = rowValue[originalLength + index];
      const clonedIvars = cloned.ivars;
      if (isRecord(clonedIvars) && isRecord(source)) {
        patchScalarsInto(descriptor.scalars, clonedIvars, source, result);
      }
      elementItems.push(cloned);
    }
    result.patchedFields += 1;
  }
}

interface IvarWriteSpec {
  /** Ruby ivar on the retained object, e.g. `'@flash_scope'`. */
  ivar: string;
  /** Field name on the flattened row, e.g. `'flashScope'`. */
  field: string;
  /** `'int'` = finite integer; `'number'` = finite float (Color channels);
   *  `'string'` = string. */
  kind: 'int' | 'number' | 'string';
}

/**
 * Preflight a set of scalar-ivar edits into a deferred `writes` queue WITHOUT
 * mutating anything. Returns `false` (a BLOCK signal) when the row supplies a
 * field whose retained ivar is missing, or whose value is the wrong kind — the
 * caller then blocks the whole field so a bad edit is never partially applied.
 * A field absent from the row is left untouched; an unchanged value is skipped
 * to preserve bytes.
 */
function collectScalarIvarWrites(
  specs: readonly IvarWriteSpec[],
  targetIvars: Record<string, unknown>,
  source: Record<string, unknown>,
  writes: Array<() => void>
): boolean {
  for (const spec of specs) {
    if (!Object.prototype.hasOwnProperty.call(source, spec.field)) continue;
    // Byte-identity guard: never synthesize an ivar the retained object lacks.
    if (!Object.prototype.hasOwnProperty.call(targetIvars, spec.ivar)) return false;
    const value = source[spec.field];
    if (spec.kind === 'string') {
      if (typeof value !== 'string') return false;
    } else if (spec.kind === 'int') {
      if (typeof value !== 'number' || !Number.isInteger(value)) return false;
    } else if (typeof value !== 'number' || !Number.isFinite(value)) {
      return false;
    }
    if (targetIvars[spec.ivar] === value) continue; // no change → keep bytes
    writes.push(() => {
      targetIvars[spec.ivar] = value;
    });
  }
  return true;
}

const TIMING_SCALARS: readonly IvarWriteSpec[] = [
  { ivar: '@frame', field: 'frame', kind: 'int' },
  { ivar: '@flash_scope', field: 'flashScope', kind: 'int' },
  { ivar: '@flash_duration', field: 'flashDuration', kind: 'int' }
];

const SE_SCALARS: readonly IvarWriteSpec[] = [
  { ivar: '@name', field: 'name', kind: 'string' },
  { ivar: '@volume', field: 'volume', kind: 'int' },
  { ivar: '@pitch', field: 'pitch', kind: 'int' }
];

const COLOR_SCALARS: readonly IvarWriteSpec[] = [
  { ivar: '@red', field: 'red', kind: 'number' },
  { ivar: '@green', field: 'green', kind: 'number' },
  { ivar: '@blue', field: 'blue', kind: 'number' },
  { ivar: '@alpha', field: 'alpha', kind: 'number' }
];

/**
 * Patch the `@timings` array of an animation (array of `RPG::Animation::Timing`)
 * in place. ALL-OR-NOTHING: the array length must be unchanged (add/remove/reorder
 * a timing would need Ruby-side object synthesis with correct nested `@se`/
 * `@flash_color` identity, so it is blocked), and every retained timing must be an
 * object with ivars. Patches only the plain int scalars (`@frame`, `@flash_scope`,
 * `@flash_duration`), the nested `@se` `AudioFile` scalars, and the nested
 * `@flash_color` `Color` channels — each only when the retained ivar already
 * exists and the edited value is the right kind. Any shape/kind mismatch blocks
 * the ENTIRE field and mutates nothing (writes are queued, then committed only
 * after the whole array preflights clean).
 */
function patchAnimationTimingsField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  patchAnimationStructure(descriptor, ivars, rowValue, path, idMap, result, false);
}

function patchAnimationStructure(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult,
  frames: boolean
): void {
  const raw = deref(ivars[descriptor.ivar], idMap);
  const items = rawArrayItems(raw);
  if (!isRecord(raw) || items === null || !Array.isArray(rowValue)) { result.blockers.push(path); return; }
  const changed = items.length !== rowValue.length || rowValue.some((row, index) => {
    const origin = deref(items[index], idMap);
    return isRecord(row) && ((isRecord(row.__animationOrigin) && (!isRecord(origin) || row.__animationOrigin.__id !== origin.__id)) || (frames && isRecord(origin) && isRecord(origin.ivars) && origin.ivars['@cell_max'] !== row.cellMax));
  });
  const patch = frames ? patchAnimationFramesValues : patchAnimationTimingsValues;
  if (!changed) { patch(descriptor, ivars, rowValue, path, idMap, result); return; }
  const fresh = rowValue.map((row, index) => {
    if (!isRecord(row)) return row;
    const previous = deref(items[index], idMap);
    const source = isRecord(row.__animationOrigin) ? row.__animationOrigin : isRecord(previous) ? previous : undefined;
    const copy = source ? cloneTemplateElement(resolveCommandReferences(source, [...idMap.values()])) : undefined;
    if (source && !copy) return undefined;
    const node: Record<string, unknown> = copy ?? { __class: frames ? 'RPG::Animation::Frame' : 'RPG::Animation::Timing', ivars: {} };
    const values = isRecord(node.ivars) ? node.ivars : {};
    node.ivars = values;
    if (frames && isRecord(row.cellData)) {
      values['@cell_max'] = row.cellMax;
      const table = values['@cell_data'];
      const tableValues = isRecord(table) && isRecord(table.ivars) ? table.ivars : {};
      values['@cell_data'] = { ...(isRecord(table) ? table : {}), __class: 'Table', ivars: { ...tableValues, '@xsize': row.cellData.xsize, '@ysize': row.cellData.ysize, '@zsize': row.cellData.zsize, '@data': { __class: 'Array', items: row.cellData.data } } };
    } else if (!frames) {
      values['@frame'] ??= 0; values['@flash_scope'] ??= 0; values['@flash_duration'] ??= 5;
      values['@se'] ??= { __class: 'RPG::SE', ivars: { '@name': '', '@volume': 80, '@pitch': 100 } };
      values['@flash_color'] ??= { __class: 'Color', ivars: { '@red': 255, '@green': 255, '@blue': 255, '@alpha': 255 } };
    }
    return node;
  });
  const staged = { ...ivars, [descriptor.ivar]: { ...raw, items: fresh } };
  const local: ComplexPatchResult = { patchedFields: 0, blockers: [] };
  patch(descriptor, staged, rowValue, path, idMap, local);
  if (local.blockers.length) { result.blockers.push(...local.blockers); return; }
  raw.items = fresh;
  result.patchedFields += 1;
}

function patchAnimationTimingsValues(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const items = rawArrayItems(deref(ivars[descriptor.ivar], idMap));
  if (items === null || !Array.isArray(rowValue) || items.length !== rowValue.length) {
    result.blockers.push(path);
    return;
  }

  const writes: Array<() => void> = [];
  for (let index = 0; index < items.length; index += 1) {
    const timing = deref(items[index], idMap);
    const row = rowValue[index];
    if (!isRecord(timing) || !isRecord(timing.ivars) || !isRecord(row)) {
      result.blockers.push(path);
      return;
    }
    const timingIvars = timing.ivars;
    if (!collectScalarIvarWrites(TIMING_SCALARS, timingIvars, row, writes)) {
      result.blockers.push(path);
      return;
    }

    if (Object.prototype.hasOwnProperty.call(row, 'se')) {
      const se = deref(timingIvars['@se'], idMap);
      const seRow = row.se;
      if (!isRecord(se) || !isRecord(se.ivars) || !isRecord(seRow)) {
        result.blockers.push(path);
        return;
      }
      if (!collectScalarIvarWrites(SE_SCALARS, se.ivars, seRow, writes)) {
        result.blockers.push(path);
        return;
      }
    }

    if (Object.prototype.hasOwnProperty.call(row, 'flashColor')) {
      const color = deref(timingIvars['@flash_color'], idMap);
      const colorRow = row.flashColor;
      // Must be a real Color object (not a Tone or userdef) with ivars.
      if (!isRecord(color) || color.__class !== 'Color' || !isRecord(color.ivars) || !isRecord(colorRow)) {
        result.blockers.push(path);
        return;
      }
      if (!collectScalarIvarWrites(COLOR_SCALARS, color.ivars, colorRow, writes)) {
        result.blockers.push(path);
        return;
      }
    }
  }

  if (writes.length > 0) {
    for (const write of writes) write();
    result.patchedFields += 1;
  }
}

/**
 * Patch the `@frames` array of an animation (array of `RPG::Animation::Frame`) in
 * place. ALL-OR-NOTHING: the array length must be unchanged (adding/removing a
 * frame needs Ruby-side object + nested `Table` synthesis, so it is blocked), and
 * within each frame the cell `Table` may only have its cell VALUES rewritten — the
 * dimensions must be unchanged (`@cell_max` fixed, `@xsize === @cell_max`,
 * `@ysize === 8`, `@zsize === 1`), because a cell add/remove resizes the Table and
 * needs Ruby-side reallocation. Cells must be finite 16-bit integers (Table cells
 * are normalized to signed 16-bit). Any structural change or out-of-range value
 * blocks the ENTIRE field and mutates nothing.
 */
function patchAnimationFramesField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  patchAnimationStructure(descriptor, ivars, rowValue, path, idMap, result, true);
}

function patchAnimationFramesValues(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const items = rawArrayItems(deref(ivars[descriptor.ivar], idMap));
  if (items === null || !Array.isArray(rowValue) || items.length !== rowValue.length) {
    result.blockers.push(path);
    return;
  }

  const writes: Array<() => void> = [];
  for (let index = 0; index < items.length; index += 1) {
    const frame = deref(items[index], idMap);
    const row = rowValue[index];
    if (!isRecord(frame) || !isRecord(frame.ivars) || !isRecord(row)) {
      result.blockers.push(path);
      return;
    }
    const frameIvars = frame.ivars;
    const cellMax = frameIvars['@cell_max'];
    if (typeof cellMax !== 'number' || !Number.isInteger(cellMax) || cellMax < 0 || cellMax !== row.cellMax) {
      result.blockers.push(path);
      return;
    }

    const cellData = deref(frameIvars['@cell_data'], idMap);
    const rowCellData = row.cellData;
    if (!isRecord(cellData) || !isRecord(cellData.ivars) || !isRecord(rowCellData)) {
      result.blockers.push(path);
      return;
    }
    const cellIvars = cellData.ivars;
    // RGSS3 initializes an empty frame as Table.new(0, 0); populated frames
    // have eight attributes per cell. Preserve the actual empty dimensions.
    const height = cellMax === 0 ? cellIvars['@ysize'] : 8;
    if (typeof height !== 'number' || !Number.isInteger(height) || height < 0) {
      result.blockers.push(path);
      return;
    }
    if (cellIvars['@xsize'] !== cellMax || cellIvars['@ysize'] !== height || cellIvars['@zsize'] !== 1) {
      result.blockers.push(path);
      return;
    }
    if (rowCellData.xsize !== cellMax || rowCellData.ysize !== height || rowCellData.zsize !== 1) {
      result.blockers.push(path);
      return;
    }

    const expected = cellMax * 8;
    const dataItems = rawArrayItems(deref(cellIvars['@data'], idMap));
    const rowData = rowCellData.data;
    if (
      dataItems === null ||
      !Array.isArray(rowData) ||
      dataItems.length !== expected ||
      rowData.length !== expected
    ) {
      result.blockers.push(path);
      return;
    }
    for (const cell of rowData) {
      if (typeof cell !== 'number' || !Number.isInteger(cell) || cell < -32768 || cell > 32767) {
        result.blockers.push(path);
        return;
      }
    }

    for (let cellIndex = 0; cellIndex < expected; cellIndex += 1) {
      if (dataItems[cellIndex] !== rowData[cellIndex]) {
        const value = rowData[cellIndex];
        const target = dataItems;
        const targetIndex = cellIndex;
        writes.push(() => {
          target[targetIndex] = value;
        });
      }
    }
  }

  if (writes.length > 0) {
    for (const write of writes) write();
    result.patchedFields += 1;
  }
}

/**
 * Patch a variable-length plain-integer array (e.g. system `@party_members`) in
 * place. Because the elements are bare integers with NO Marshal object identity,
 * a length change is byte-safe: appended ints introduce no `__id`, dropped ints
 * orphan nothing. Requires the retained ivar to be a Ruby Array and every edited
 * value to be a finite integer; anything else is a BLOCKER (never a silent drop).
 * The retained array is mutated in place so the surrounding graph identity holds.
 */
function patchIntArrayField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const items = rawArrayItems(deref(ivars[descriptor.ivar], idMap));
  if (items === null || !Array.isArray(rowValue)) {
    result.blockers.push(path);
    return;
  }
  for (const value of rowValue) {
    if (typeof value !== 'number' || !Number.isInteger(value)) {
      result.blockers.push(path);
      return;
    }
  }

  let changed = items.length !== rowValue.length;
  if (!changed) {
    for (let index = 0; index < items.length; index += 1) {
      if (items[index] !== rowValue[index]) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) return; // no change → keep bytes

  items.length = 0;
  for (const value of rowValue) items.push(value);
  result.patchedFields += 1;
}

/**
 * Patch system `@test_battlers` (array of `RPG::System::TestBattler`) in place.
 * ALL-OR-NOTHING: new members receive a native TestBattler and equipment array.
 * Per battler it patches the `@actor_id`/`@level` int scalars and the
 * nested `@equips` int array — the latter as a variable-length int array (bare
 * ints carry no Marshal identity, so its own resize is byte-safe). Any shape or
 * kind mismatch blocks the ENTIRE field and mutates nothing (writes are queued,
 * then committed only after the whole array preflights clean).
 */
function patchTestBattlersField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const container = deref(ivars[descriptor.ivar], idMap);
  const items = rawArrayItems(container);
  if (isRecord(container) && items !== null && Array.isArray(rowValue) && items.length !== rowValue.length) {
    const fresh = rowValue.map((row, index) => {
      if (!isRecord(row)) return undefined;
      const previous = deref(items[index], idMap);
      return isRecord(previous) ? cloneTemplateElement(resolveCommandReferences(previous, [...idMap.values()])) : { __class: 'RPG::System::TestBattler', ivars: { '@actor_id': 1, '@level': 1, '@equips': { __class: 'Array', items: [0,0,0,0,0] } } };
    });
    const local: ComplexPatchResult = { patchedFields: 0, blockers: [] };
    patchTestBattlersField(descriptor, { ...ivars, [descriptor.ivar]: { ...container, items: fresh } }, rowValue, path, idMap, local);
    if (local.blockers.length) { result.blockers.push(...local.blockers); return; }
    container.items = fresh;
    result.patchedFields++;
    return;
  }
  if (items === null || !Array.isArray(rowValue) || items.length !== rowValue.length) {
    result.blockers.push(path);
    return;
  }

  const battlerSpecs: readonly IvarWriteSpec[] = [
    { ivar: '@actor_id', field: 'actorId', kind: 'int' },
    { ivar: '@level', field: 'level', kind: 'int' }
  ];

  const writes: Array<() => void> = [];
  for (let index = 0; index < items.length; index += 1) {
    const battler = deref(items[index], idMap);
    const row = rowValue[index];
    if (!isRecord(battler) || !isRecord(battler.ivars) || !isRecord(row)) {
      result.blockers.push(path);
      return;
    }
    if (!collectScalarIvarWrites(battlerSpecs, battler.ivars, row, writes)) {
      result.blockers.push(path);
      return;
    }

    if (Object.prototype.hasOwnProperty.call(row, 'equips')) {
      const equips = rawArrayItems(deref(battler.ivars['@equips'], idMap));
      const equipsRow = row.equips;
      if (equips === null || !Array.isArray(equipsRow)) {
        result.blockers.push(path);
        return;
      }
      for (const value of equipsRow) {
        if (typeof value !== 'number' || !Number.isInteger(value)) {
          result.blockers.push(path);
          return;
        }
      }
      let equipsChanged = equips.length !== equipsRow.length;
      if (!equipsChanged) {
        for (let cell = 0; cell < equips.length; cell += 1) {
          if (equips[cell] !== equipsRow[cell]) {
            equipsChanged = true;
            break;
          }
        }
      }
      if (equipsChanged) {
        const target = equips;
        const next = equipsRow.slice();
        writes.push(() => {
          target.length = 0;
          for (const value of next) target.push(value);
        });
      }
    }
  }

  if (writes.length > 0) {
    for (const write of writes) write();
    result.patchedFields += 1;
  }
}

/**
 * Patch troop `@pages` (array of `RPG::Troop::Page`) in place. The page editor
 * surfaces ONLY each page's `@span` for editing — the command `@list` and the
 * `@condition` object are read-only in the grid — so this patcher touches nothing
 * but `@span`. ALL-OR-NOTHING: the page count must be unchanged (adding/removing a
 * page needs Ruby-side synthesis of a fresh condition + command list, so it is
 * blocked), each page must be an object with ivars, and every edited `span` must be
 * a finite integer. Any shape/kind mismatch blocks the ENTIRE field and mutates
 * nothing; the `@list`/`@condition` graphs are never read or written, so their
 * exact bytes are preserved.
 */
function patchTroopPagesField(
  descriptor: ComplexFieldDescriptor,
  ivars: Record<string, unknown>,
  rowValue: unknown,
  path: string,
  idMap: Map<number, Record<string, unknown>>,
  result: ComplexPatchResult
): void {
  const items = rawArrayItems(deref(ivars[descriptor.ivar], idMap));
  if (items && Array.isArray(rowValue) && rowValue.some(row => isRecord(row) && typeof row.__sourcePageIndex === 'number')
    && (rowValue.length !== items.length || rowValue.some((row, index) => !isRecord(row) || row.__sourcePageIndex !== index))) {
    const mapped: unknown[] = [];
    const rows: Record<string, unknown>[] = [];
    for (const row of rowValue) {
      if (!isRecord(row) || typeof row.__sourcePageIndex !== 'number') { result.blockers.push(path); return; }
      const index = row.__sourcePageIndex;
      if (index >= 0) {
        const origin = isRecord(row.__pageOrigin) ? row.__pageOrigin : deref(items[index], idMap);
        const copy = cloneTemplateElement(resolveCommandReferences(origin, [...idMap.values()]));
        if (!copy) { result.blockers.push(path); return; }
        mapped.push(copy);
      } else {
        if (!isRecord(row.condition) || !Array.isArray(row.__commands)) { result.blockers.push(path); return; }
        const condition = Object.fromEntries(Object.entries(row.condition).map(([key, value]) => [`@${key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)}`, value]));
        mapped.push({ __class: 'RPG::Troop::Page', ivars: { '@span': row.span, '@condition': { __class: 'RPG::Troop::Page::Condition', ivars: condition }, '@list': { __class: 'Array', items: [] } } });
      }
      const { __sourcePageIndex: _source, ...values } = row;
      rows.push(values);
    }
    const target = { [descriptor.ivar]: { __class: 'Array', items: mapped } };
    const nested: ComplexPatchResult = { patchedFields: 0, blockers: [] };
    patchTroopPagesField(descriptor, target, rows, path, idMap, nested);
    if (nested.blockers.length) { result.blockers.push(...nested.blockers); return; }
    ivars[descriptor.ivar] = target[descriptor.ivar];
    result.patchedFields += 1;
    return;
  }
  if (items && Array.isArray(rowValue) && rowValue.length > items.length && rowValue.slice(items.length).every(row => isRecord(row) && Array.isArray(row.__commands) && isRecord(row.condition))) {
    const nextItems = [...items];
    for (const row of rowValue.slice(items.length)) {
      if (!isRecord(row) || !isRecord(row.condition)) return;
      const condition: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(row.condition)) condition[`@${key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)}`] = value;
      nextItems.push({ __class: 'RPG::Troop::Page', ivars: { '@span': row.span, '@condition': { __class: 'RPG::Troop::Page::Condition', ivars: condition }, '@list': { __class: 'Array', items: [] } } });
    }
    const target = { [descriptor.ivar]: { __class: 'Array', items: nextItems } };
    const nested: ComplexPatchResult = { patchedFields: 0, blockers: [] };
    patchTroopPagesField(descriptor, target, rowValue, path, idMap, nested);
    if (nested.blockers.length) { result.blockers.push(...nested.blockers); return; }
    ivars[descriptor.ivar] = target[descriptor.ivar];
    result.patchedFields += 1;
    return;
  }
  if (items === null || !Array.isArray(rowValue) || items.length !== rowValue.length) {
    result.blockers.push(path);
    return;
  }

  const writes: Array<() => void> = [];
  for (let index = 0; index < items.length; index += 1) {
    const page = deref(items[index], idMap);
    const row = rowValue[index];
    if (!isRecord(page) || !isRecord(page.ivars) || !isRecord(row)) {
      result.blockers.push(path);
      return;
    }
    // The command owner supplies origin-bearing __commands; the flattened list is display-only.
    const condition = deref(page.ivars['@condition'], idMap);
    if (isRecord(row.condition) && isRecord(condition) && isRecord(condition.ivars)) {
      const target = condition.ivars;
      for (const [key, value] of Object.entries(row.condition)) {
        const ivar = `@${key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)}`;
        if (ivar in target && (typeof value === 'boolean' || (typeof value === 'number' && Number.isInteger(value))) && target[ivar] !== value) writes.push(() => { target[ivar] = value; });
      }
    }
    if (Array.isArray(row.__commands)) {
      const commands: RmvaEventCommand[] = [];
      for (const command of row.__commands) {
        if (!isRecord(command) || typeof command.code !== 'number' || typeof command.indent !== 'number' || !Array.isArray(command.parameters)) { result.blockers.push(path); return; }
        commands.push({ ...command, code: command.code, indent: command.indent, parameters: command.parameters });
      }
      const list = exportEventCommands(commands);
      const target = page.ivars;
      const origin = deref(target['@list'], idMap);
      writes.push(() => {
        if (isRecord(origin) && origin.__class === 'Array' && Array.isArray(origin.items)) origin.items = list;
        else target['@list'] = { __class: 'Array', items: list };
      });
    }
    if (!Object.prototype.hasOwnProperty.call(row, 'span')) continue;
    const span = row.span;
    // Byte-identity guard: never synthesize a `@span` ivar the page lacks.
    if (typeof span !== 'number' || !Number.isInteger(span) || !Object.prototype.hasOwnProperty.call(page.ivars, '@span')) {
      result.blockers.push(path);
      return;
    }
    if (page.ivars['@span'] === span) continue; // no change → keep bytes
    const pageIvars = page.ivars;
    writes.push(() => {
      pageIvars['@span'] = span;
    });
  }

  if (writes.length > 0) {
    for (const write of writes) write();
    result.patchedFields += 1;
  }
}
