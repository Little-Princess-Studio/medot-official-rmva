import type { DatabaseDocument } from '@core/database/models';

export const RMVA_TABLE_IDS = [
  'actors',
  'classes',
  'skills',
  'items',
  'weapons',
  'armors',
  'enemies',
  'troops',
  'states',
  'animations',
  'tilesets',
  'common_events',
  'system'
] as const;

export type RmvaTableId = (typeof RMVA_TABLE_IDS)[number];

export interface MapRmvaTableResult {
  tableId: string;
  rows: Record<string, Record<string, unknown>>;
  unmapped: string[];
}

export interface MapRmvaDatabaseResult {
  document: DatabaseDocument;
  mapped: number;
  unmapped: string[];
}

export interface RmvaRawTable {
  tableId: string;
  raw: unknown;
}

interface RubyObject {
  __class?: string;
  __id?: number;
  ivars?: Record<string, unknown>;
  items?: unknown[];
  entries?: [unknown, unknown][];
  __symbol?: string;
  __ref?: number;
}

type FieldTransform = (value: unknown) => unknown;

interface FieldSpec {
  ivar: string;
  field: string;
  transform?: FieldTransform;
  defaultValue?: unknown;
}

interface TableSpec {
  tableId: RmvaTableId;
  className: string;
  fields: FieldSpec[];
  defaults?: Record<string, unknown>;
  singletonId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRubyObject(value: unknown): value is RubyObject {
  return isRecord(value);
}

function isRubyArray(value: unknown): value is RubyObject & { items: unknown[] } {
  return isRubyObject(value) && value.__class === 'Array' && Array.isArray(value.items);
}

function isRubyHash(value: unknown): value is RubyObject & { entries: [unknown, unknown][] } {
  return isRubyObject(value) && value.__class === 'Hash' && Array.isArray(value.entries);
}

function isRubySymbol(value: unknown): value is RubyObject & { __symbol: string } {
  return isRubyObject(value) && typeof value.__symbol === 'string';
}

function createPlainRecord<T = unknown>(): Record<string, T> {
  return Object.create(null) as Record<string, T>;
}

function isDangerousKey(key: string): boolean {
  return key === '__proto__' || key === 'prototype' || key === 'constructor';
}

function stringValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

function numberValue(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function booleanValue(value: unknown): boolean {
  return value === true;
}

function stringId(value: unknown): string {
  return String(value ?? '');
}

function refId(value: unknown): string | number {
  if (typeof value === 'number' && value === 0) return 0;
  return String(value ?? '');
}

function refIdArray(value: unknown): unknown[] {
  return arrayValue(value).map((item) => (typeof item === 'number' ? refId(item) : item));
}

function arrayItems(value: unknown, emptyStringPlaceholder = false): unknown[] {
  const items = isRubyArray(value) ? value.items : Array.isArray(value) ? value : [];
  return items[0] === null || (emptyStringPlaceholder && items[0] === '') ? items.slice(1) : items;
}

function arrayValue(value: unknown, emptyStringPlaceholder = false): unknown[] {
  return arrayItems(value, emptyStringPlaceholder).map((item) => marshalToPlainValue(item));
}

const namedArrayValue: FieldTransform = (value) => arrayValue(value, true);

function objectKey(value: unknown): string {
  if (isRubySymbol(value)) return value.__symbol;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(marshalToPlainValue(value));
}

function ivarToFieldName(ivar: string): string {
  const name = ivar.startsWith('@') ? ivar.slice(1) : ivar;
  return name.replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase());
}

function flattenRubyObject(value: RubyObject): Record<string, unknown> {
  const result = createPlainRecord();
  const ivars = value.ivars ?? {};
  if (value.__class === 'RPG::Animation::Frame' || value.__class === 'RPG::Animation::Timing') result.__animationOrigin = value;

  for (const [ivar, ivarValue] of Object.entries(ivars)) {
    const fieldName = ivarToFieldName(ivar);
    if (isDangerousKey(fieldName)) continue;
    result[fieldName] = marshalToPlainValue(ivarValue);
  }

  return result;
}

function marshalToPlainValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;

  if (Array.isArray(value)) {
    return value.map((item) => marshalToPlainValue(item));
  }

  if (!isRubyObject(value)) {
    return value;
  }

  if (isRubySymbol(value)) {
    return value.__symbol;
  }

  if (isRubyArray(value)) {
    return arrayValue(value);
  }

  if (isRubyHash(value)) {
    const result = createPlainRecord();
    for (const [key, entryValue] of value.entries) {
      const keyName = objectKey(key);
      if (isDangerousKey(keyName)) continue;
      result[keyName] = marshalToPlainValue(entryValue);
    }
    return result;
  }

  if (typeof value.__ref === 'number') {
    return { __ref: value.__ref };
  }

  if (isRecord(value.ivars)) {
    return flattenRubyObject(value);
  }

  return { ...value };
}

function field(ivar: string, fieldName: string, transform?: FieldTransform, defaultValue?: unknown): FieldSpec {
  return { ivar, field: fieldName, transform, defaultValue };
}

const TABLE_SPECS: Record<RmvaTableId, TableSpec> = {
  actors: {
    tableId: 'actors',
    className: 'RPG::Actor',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@nickname', 'nickname', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@class_id', 'classId', refId, 0),
      field('@initial_level', 'initialLevel', numberValue, 1),
      field('@max_level', 'maxLevel', numberValue, 99),
      field('@character_name', 'characterName', stringValue, ''),
      field('@face_index', 'faceIndex', numberValue, 0),
      field('@equips', 'equips', refIdArray, []),
      field('@character_index', 'characterIndex', numberValue, 0),
      field('@face_name', 'faceName', stringValue, ''),
      field('@battler_name', 'battlerName', stringValue, ''),
      field('@features', 'features', arrayValue, []),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@description', 'description', stringValue, '')
    ]
  },
  classes: {
    tableId: 'classes',
    className: 'RPG::Class',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@exp_params', 'expParams', arrayValue, []),
      field('@learnings', 'learnings', arrayValue, []),
      field('@features', 'features', arrayValue, []),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@description', 'description', stringValue, ''),
      field('@params', 'params')
    ]
  },
  skills: {
    tableId: 'skills',
    className: 'RPG::Skill',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@description', 'description', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@stype_id', 'stypeId', numberValue, 0),
      field('@mp_cost', 'mpCost', numberValue, 0),
      field('@tp_cost', 'tpCost', numberValue, 0),
      field('@animation_id', 'animationId', refId, 0),
      field('@scope', 'scope', numberValue, 0),
      field('@occasion', 'occasion', numberValue, 0),
      field('@speed', 'speed', numberValue, 0),
      field('@success_rate', 'successRate', numberValue, 100),
      field('@repeats', 'repeats', numberValue, 1),
      field('@tp_gain', 'tpGain', numberValue, 0),
      field('@hit_type', 'hitType', numberValue, 0),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@required_wtype_id1', 'requiredWtypeId1', numberValue, 0),
      field('@required_wtype_id2', 'requiredWtypeId2', numberValue, 0),
      field('@message1', 'message1', stringValue, ''),
      field('@message2', 'message2', stringValue, ''),
      field('@damage', 'damage'),
      field('@effects', 'effects', arrayValue, []),
      field('@features', 'features', arrayValue, [])
    ]
  },
  items: {
    tableId: 'items',
    className: 'RPG::Item',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@description', 'description', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@itype_id', 'itypeId', numberValue, 1),
      field('@price', 'price', numberValue, 0),
      field('@consumable', 'consumable', booleanValue, false),
      field('@animation_id', 'animationId', refId, 0),
      field('@scope', 'scope', numberValue, 0),
      field('@occasion', 'occasion', numberValue, 0),
      field('@speed', 'speed', numberValue, 0),
      field('@success_rate', 'successRate', numberValue, 100),
      field('@repeats', 'repeats', numberValue, 1),
      field('@tp_gain', 'tpGain', numberValue, 0),
      field('@hit_type', 'hitType', numberValue, 0),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@damage', 'damage'),
      field('@effects', 'effects', arrayValue, []),
      field('@features', 'features', arrayValue, [])
    ]
  },
  weapons: {
    tableId: 'weapons',
    className: 'RPG::Weapon',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@description', 'description', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@wtype_id', 'wtypeId', numberValue, 0),
      field('@price', 'price', numberValue, 0),
      field('@animation_id', 'animationId', refId, 0),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@etype_id', 'etypeId', numberValue, 0),
      field('@params', 'params', arrayValue, []),
      field('@features', 'features', arrayValue, [])
    ]
  },
  armors: {
    tableId: 'armors',
    className: 'RPG::Armor',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@description', 'description', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@atype_id', 'atypeId', numberValue, 0),
      field('@price', 'price', numberValue, 0),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@etype_id', 'etypeId', numberValue, 0),
      field('@params', 'params', arrayValue, []),
      field('@features', 'features', arrayValue, [])
    ]
  },
  enemies: {
    tableId: 'enemies',
    className: 'RPG::Enemy',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@battler_name', 'battlerName', stringValue, ''),
      field('@params', 'params', arrayValue, []),
      field('@exp', 'exp', numberValue, 0),
      field('@gold', 'gold', numberValue, 0),
      field('@battler_hue', 'battlerHue', numberValue, 0),
      field('@drop_items', 'dropItems', arrayValue, []),
      field('@actions', 'actions', arrayValue, []),
      field('@features', 'features', arrayValue, []),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@description', 'description', stringValue, '')
    ]
  },
  troops: {
    tableId: 'troops',
    className: 'RPG::Troop',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@members', 'members', arrayValue, []),
      field('@pages', 'pages', arrayValue, [])
    ],
    defaults: { note: '' }
  },
  states: {
    tableId: 'states',
    className: 'RPG::State',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@restriction', 'restriction', numberValue, 0),
      field('@icon_index', 'iconIndex', numberValue, 0),
      field('@priority', 'priority', numberValue, 50),
      field('@remove_at_battle_end', 'removeAtBattleEnd', booleanValue, false),
      field('@remove_by_restriction', 'removeByRestriction', booleanValue, false),
      field('@auto_removal_timing', 'autoRemovalTiming', numberValue, 0),
      field('@min_turns', 'minTurns', numberValue, 1),
      field('@max_turns', 'maxTurns', numberValue, 1),
      field('@remove_by_damage', 'removeByDamage', booleanValue, false),
      field('@chance_by_damage', 'chanceByDamage', numberValue, 100),
      field('@remove_by_walking', 'removeByWalking', booleanValue, false),
      field('@steps_to_remove', 'stepsToRemove', numberValue, 100),
      field('@message1', 'message1', stringValue, ''),
      field('@message2', 'message2', stringValue, ''),
      field('@message3', 'message3', stringValue, ''),
      field('@message4', 'message4', stringValue, ''),
      field('@features', 'features', arrayValue, []),
      field('@description', 'description', stringValue, '')
    ]
  },
  animations: {
    tableId: 'animations',
    className: 'RPG::Animation',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@position', 'position', numberValue, 1),
      field('@animation1_name', 'animation1Name', stringValue, ''),
      field('@animation1_hue', 'animation1Hue', numberValue, 0),
      field('@animation2_name', 'animation2Name', stringValue, ''),
      field('@animation2_hue', 'animation2Hue', numberValue, 0),
      field('@frame_max', 'frameMax', numberValue, 0),
      field('@frames', 'frames', arrayValue, []),
      field('@timings', 'timings', arrayValue, [])
    ],
    defaults: { note: '' }
  },
  tilesets: {
    tableId: 'tilesets',
    className: 'RPG::Tileset',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@note', 'note', stringValue, ''),
      field('@mode', 'mode', numberValue, 1),
      // The 9-slot image-name array ([A1,A2,A3,A4,A5,B,C,D,E]) that maps this
      // tileset's tiles to actual PNG basenames. Required to render maps with
      // the correct (RTP or project) tileset graphics.
      field('@tileset_names', 'tilesetNames', arrayValue, []),
      field('@flags', 'flags')
    ]
  },
  common_events: {
    tableId: 'common_events',
    className: 'RPG::CommonEvent',
    fields: [
      field('@id', 'id', stringId),
      field('@name', 'name', stringValue, ''),
      field('@trigger', 'trigger', numberValue, 0),
      field('@switch_id', 'switchId', numberValue, 1),
      field('@list', 'list', arrayValue, [])
    ]
  },
  system: {
    tableId: 'system',
    className: 'RPG::System',
    singletonId: '1',
    fields: [
      field('@game_title', 'gameTitle', stringValue, ''),
      field('@currency_unit', 'currencyUnit', stringValue, ''),
      field('@version_id', 'versionId', numberValue, 0),
      field('@elements', 'elements', namedArrayValue, []),
      field('@skill_types', 'skillTypes', namedArrayValue, []),
      field('@weapon_types', 'weaponTypes', namedArrayValue, []),
      field('@armor_types', 'armorTypes', namedArrayValue, []),
      field('@switches', 'switches', namedArrayValue, []),
      field('@variables', 'variables', namedArrayValue, []),
      field('@terms', 'terms'),
      field('@boat', 'boat'),
      field('@ship', 'ship'),
      field('@airship', 'airship'),
      field('@title1_name', 'title1Name', stringValue, ''),
      field('@title2_name', 'title2Name', stringValue, ''),
      field('@start_map_id', 'startMapId', numberValue, 0),
      field('@start_x', 'startX', numberValue, 0),
      field('@start_y', 'startY', numberValue, 0),
      field('@sounds', 'sounds', arrayValue, []),
      field('@window_tone', 'windowTone'),
      field('@title_bgm', 'titleBgm'),
      field('@battle_bgm', 'battleBgm'),
      field('@battle_end_me', 'battleEndMe'),
      field('@gameover_me', 'gameoverMe'),
      field('@japanese', 'japanese', booleanValue, true),
      field('@party_members', 'partyMembers', arrayValue, []),
      field('@opt_draw_title', 'optDrawTitle', booleanValue, true),
      field('@opt_use_midi', 'optUseMidi', booleanValue, false),
      field('@opt_transparent', 'optTransparent', booleanValue, false),
      field('@opt_followers', 'optFollowers', booleanValue, true),
      field('@opt_slip_death', 'optSlipDeath', booleanValue, false),
      field('@opt_floor_death', 'optFloorDeath', booleanValue, false),
      field('@opt_display_tp', 'optDisplayTp', booleanValue, true),
      field('@opt_extra_exp', 'optExtraExp', booleanValue, false),
      field('@test_battlers', 'testBattlers', arrayValue, []),
      field('@test_troop_id', 'testTroopId', numberValue, 1),
      field('@battleback1_name', 'battleback1Name', stringValue, ''),
      field('@battleback2_name', 'battleback2Name', stringValue, ''),
      field('@battler_name', 'battlerName', stringValue, ''),
      field('@battler_hue', 'battlerHue', numberValue, 0),
      field('@edit_map_id', 'editMapId', numberValue, 1)
    ],
    defaults: { id: '1' }
  }
};

function isRmvaTableId(tableId: string): tableId is RmvaTableId {
  return (RMVA_TABLE_IDS as readonly string[]).includes(tableId);
}

// ---------------------------------------------------------------------------
// Scalar-field descriptors (for byte-identity reverse export)
//
// A DB reverse-export can safely patch back ONLY fields whose forward transform
// is a lossless scalar (string / number / boolean). Complex fields (arrays,
// features, damage, `@params`, ref-arrays) went through `arrayValue`/`refIdArray`
// or an untyped passthrough that dropped the Ruby object structure — patching
// those from the flattened row would corrupt the Marshal graph. `@id` is the row
// key, never edited. This descriptor lists, per table, the ivar/field/kind of
// every scalar field so the exporter knows exactly which ones are safe.
// ---------------------------------------------------------------------------

/** The lossless scalar kinds a reverse export may patch. */
export type ScalarFieldKind = 'string' | 'number' | 'boolean';

/** One safely-invertible scalar field: its Ruby ivar, plain field name, and kind. */
export interface ScalarFieldDescriptor {
  ivar: string;
  field: string;
  kind: ScalarFieldKind;
}

function scalarKindOf(transform: FieldTransform | undefined): ScalarFieldKind | null {
  if (transform === stringValue) return 'string';
  if (transform === numberValue) return 'number';
  if (transform === booleanValue) return 'boolean';
  // stringId/refId are id-like (row keys or references) and arrayValue/refIdArray
  // are complex; an absent transform is an untyped passthrough. None are safe.
  return null;
}

/**
 * Scalar (lossless) fields per table, excluding `@id`. These are the only fields a
 * byte-identity reverse export may patch back onto the retained Ruby graph.
 */
export const SCALAR_FIELD_DESCRIPTORS: Record<RmvaTableId, ScalarFieldDescriptor[]> = (() => {
  const result = {} as Record<RmvaTableId, ScalarFieldDescriptor[]>;
  for (const tableId of RMVA_TABLE_IDS) {
    const spec = TABLE_SPECS[tableId];
    const scalars: ScalarFieldDescriptor[] = [];
    for (const fieldSpec of spec.fields) {
      if (fieldSpec.ivar === '@id') continue;
      const kind = scalarKindOf(fieldSpec.transform);
      if (kind !== null) scalars.push({ ivar: fieldSpec.ivar, field: fieldSpec.field, kind });
    }
    result[tableId] = scalars;
  }
  return result;
})();

function getIvars(value: unknown): Record<string, unknown> | undefined {
  if (!isRubyObject(value) || !isRecord(value.ivars)) return undefined;
  return value.ivars;
}

function getRowLabel(tableId: RmvaTableId, value: unknown, fallback: string): string {
  const spec = TABLE_SPECS[tableId];
  if (spec.singletonId) return spec.singletonId;

  const ivars = getIvars(value);
  const id = ivars?.['@id'];
  if (id !== undefined && id !== null) return String(id);

  return fallback;
}

function mapRow(spec: TableSpec, value: unknown, rowLabel: string, unmapped: string[]): Record<string, unknown> | undefined {
  if (!isRubyObject(value)) {
    unmapped.push(`${spec.tableId}.${rowLabel}`);
    return undefined;
  }

  if (value.__class !== spec.className) {
    unmapped.push(`${spec.tableId}.${rowLabel}.__class`);
    return undefined;
  }

  const ivars = getIvars(value) ?? {};
  const knownIvars = new Set(spec.fields.map((item) => item.ivar));
  const row = createPlainRecord();
  for (const [key, defaultValue] of Object.entries(spec.defaults ?? {})) {
    if (isDangerousKey(key)) continue;
    row[key] = defaultValue;
  }

  for (const fieldSpec of spec.fields) {
    if (Object.prototype.hasOwnProperty.call(ivars, fieldSpec.ivar)) {
      const rawValue = ivars[fieldSpec.ivar];
      row[fieldSpec.field] = fieldSpec.transform ? fieldSpec.transform(rawValue) : marshalToPlainValue(rawValue);
      continue;
    }

    if (fieldSpec.defaultValue !== undefined) {
      row[fieldSpec.field] = fieldSpec.defaultValue;
    }
  }

  for (const ivar of Object.keys(ivars)) {
    if (!knownIvars.has(ivar)) {
      unmapped.push(`${spec.tableId}.${rowLabel}.${ivar}`);
    }
  }

  return row;
}

function mapArrayTable(spec: TableSpec, raw: unknown, unmapped: string[]): Record<string, Record<string, unknown>> {
  const rows = createPlainRecord<Record<string, unknown>>();
  const items = isRubyArray(raw) ? raw.items : Array.isArray(raw) ? raw : [];

  items.forEach((item, index) => {
    if (index === 0 && item === null) return;
    if (item === null) return;

    const rowLabel = getRowLabel(spec.tableId, item, String(index));
    const row = mapRow(spec, item, rowLabel, unmapped);

    if (!row) return;

    const rowId = typeof row.id === 'string' || typeof row.id === 'number' ? String(row.id) : undefined;
    if (!rowId || isDangerousKey(rowId)) {
      unmapped.push(`${spec.tableId}.${rowLabel}.@id`);
      return;
    }

    rows[rowId] = row;
  });

  return rows;
}

function mapSingletonTable(spec: TableSpec, raw: unknown, unmapped: string[]): Record<string, Record<string, unknown>> {
  const rowId = spec.singletonId ?? '1';
  const row = mapRow(spec, raw, rowId, unmapped);

  const rows = createPlainRecord<Record<string, unknown>>();
  if (row && !isDangerousKey(rowId)) rows[rowId] = row;
  return rows;
}

export function mapRmvaTable(tableId: string, raw: unknown): MapRmvaTableResult {
  if (!isRmvaTableId(tableId)) {
    return {
      tableId,
      rows: {},
      unmapped: [`${tableId}.__table`]
    };
  }

  const spec = TABLE_SPECS[tableId];
  const unmapped: string[] = [];
  const rows = spec.singletonId ? mapSingletonTable(spec, raw, unmapped) : mapArrayTable(spec, raw, unmapped);

  return { tableId, rows, unmapped };
}

export function mapRmvaDatabase(rawTables: RmvaRawTable[]): MapRmvaDatabaseResult {
  const document = createPlainRecord<Record<string, unknown>>() as DatabaseDocument;
  const unmapped: string[] = [];
  let mapped = 0;

  for (const rawTable of rawTables) {
    if (isDangerousKey(rawTable.tableId)) {
      unmapped.push(`${rawTable.tableId}.__table`);
      continue;
    }
    const result = mapRmvaTable(rawTable.tableId, rawTable.raw);
    document[rawTable.tableId] = result.rows;
    mapped += Object.keys(result.rows).length;
    unmapped.push(...result.unmapped);
  }

  return { document, mapped, unmapped };
}
