/**
 * Pure edit-descriptor tables for RMVA composite editors.
 *
 * The read-only formatters in {@link ./rmvaFormatters} switch on a discriminator
 * (Feature `code`, Effect `code`, Drop `kind`, EnemyAction `conditionType`) to
 * decide what a dependent field MEANS. The editable widgets need the same
 * knowledge in reverse: given the discriminator, what CONTROL + option source +
 * value format should the dependent field use, and what is a sensible default
 * when the discriminator changes.
 *
 * This module is that single source of truth, expressed as typed CONFIG TABLES
 * (not mirrored switches) so Feature/Effect editors cannot drift from the code
 * constants. A parity test asserts every FEATURE_CODE / EFFECT_CODE has a spec.
 *
 * Pure data + lookups only — no Vue, no store, no I/O.
 */

import {
  EFFECT_CODE,
  FEATURE_CODE,
  PARAM_LABEL,
  SPARAM_LABEL,
  XPARAM_LABEL
} from './rmvaCodes';

/**
 * Where a dependent id field (Feature/Effect `dataId`, Drop `dataId`,
 * EnemyAction condition param) draws its options from.
 *  - `table`: a database table, resolved id -> row.name (skills, states, ...).
 *  - `system`: a 1-based System name array (elements, skillTypes, ...).
 *  - `index`: a fixed label array (params/xparams/sparams), 0-based.
 *  - `none`: the field is unused for this discriminator (hidden, forced to 0).
 */
export type DataIdSourceKind = 'table' | 'system' | 'index' | 'none';

export interface DataIdSource {
  kind: DataIdSourceKind;
  /** For kind 'table': the database table id (e.g. 'skills', 'states'). */
  table?: string;
  /** For kind 'system': the System array field (e.g. 'elements'). */
  systemField?: string;
  /** For kind 'index': the fixed label list (e.g. PARAM_LABEL). */
  indexLabels?: readonly string[];
}

/**
 * How a numeric value is presented/edited. All are stored RAW (round-trip safe);
 * this only drives the input's label, min, and step — never a unit conversion.
 *  - multiplier:  rate stored as a factor (1.5 == ×150%), step 0.1, min 0.
 *  - probability: 0..1 chance (state add/resist), step 0.1, min 0, max 1.
 *  - additiveRate: signed factor for xparams (0.1 == +10%), step 0.1.
 *  - signedInt:   plain signed integer (+10 / -5), step 1.
 *  - rawNumber:   plain number, step 1.
 *  - turns:       non-negative integer turn count, min 0, step 1.
 *  - unused:      no value input for this discriminator.
 */
export type ValueKind =
  | 'multiplier'
  | 'probability'
  | 'additiveRate'
  | 'signedInt'
  | 'rawNumber'
  | 'turns'
  | 'unused';

export interface FeatureSpec {
  dataId: DataIdSource;
  valueKind: ValueKind;
}

export interface EffectSpec {
  dataId: DataIdSource;
  /** value1 semantics. */
  value1Kind: ValueKind;
  /** value2 semantics. */
  value2Kind: ValueKind;
}

const NONE: DataIdSource = { kind: 'none' };
const SKILLS: DataIdSource = { kind: 'table', table: 'skills' };
const STATES: DataIdSource = { kind: 'table', table: 'states' };
const COMMON_EVENTS: DataIdSource = { kind: 'table', table: 'common_events' };
const ELEMENTS: DataIdSource = { kind: 'system', systemField: 'elements' };
const SKILL_TYPES: DataIdSource = { kind: 'system', systemField: 'skillTypes' };
const WEAPON_TYPES: DataIdSource = { kind: 'system', systemField: 'weaponTypes' };
const ARMOR_TYPES: DataIdSource = { kind: 'system', systemField: 'armorTypes' };
const PARAM_INDEX: DataIdSource = { kind: 'index', indexLabels: PARAM_LABEL };
const XPARAM_INDEX: DataIdSource = { kind: 'index', indexLabels: XPARAM_LABEL };
const SPARAM_INDEX: DataIdSource = { kind: 'index', indexLabels: SPARAM_LABEL };

/**
 * Feature (RPG::BaseItem::Feature) edit specs, keyed by `code`. Mirrors the
 * semantics in formatFeature(): which table/array `dataId` indexes, and how
 * `value` is shown. Covers every FEATURE_CODE constant (parity-tested).
 */
export const FEATURE_SPECS: Readonly<Record<number, FeatureSpec>> = {
  [FEATURE_CODE.ELEMENT_RATE]: { dataId: ELEMENTS, valueKind: 'multiplier' },
  [FEATURE_CODE.DEBUFF_RATE]: { dataId: PARAM_INDEX, valueKind: 'multiplier' },
  [FEATURE_CODE.STATE_RATE]: { dataId: STATES, valueKind: 'multiplier' },
  [FEATURE_CODE.STATE_RESIST]: { dataId: STATES, valueKind: 'multiplier' },
  [FEATURE_CODE.PARAM]: { dataId: PARAM_INDEX, valueKind: 'multiplier' },
  [FEATURE_CODE.XPARAM]: { dataId: XPARAM_INDEX, valueKind: 'additiveRate' },
  [FEATURE_CODE.SPARAM]: { dataId: SPARAM_INDEX, valueKind: 'multiplier' },
  [FEATURE_CODE.ATK_ELEMENT]: { dataId: ELEMENTS, valueKind: 'unused' },
  [FEATURE_CODE.ATK_STATE]: { dataId: STATES, valueKind: 'probability' },
  [FEATURE_CODE.ATK_SPEED]: { dataId: NONE, valueKind: 'signedInt' },
  [FEATURE_CODE.ATK_TIMES]: { dataId: NONE, valueKind: 'signedInt' },
  [FEATURE_CODE.STYPE_ADD]: { dataId: SKILL_TYPES, valueKind: 'unused' },
  [FEATURE_CODE.STYPE_SEAL]: { dataId: SKILL_TYPES, valueKind: 'unused' },
  [FEATURE_CODE.SKILL_ADD]: { dataId: SKILLS, valueKind: 'unused' },
  [FEATURE_CODE.SKILL_SEAL]: { dataId: SKILLS, valueKind: 'unused' },
  [FEATURE_CODE.EQUIP_WTYPE]: { dataId: WEAPON_TYPES, valueKind: 'unused' },
  [FEATURE_CODE.EQUIP_ATYPE]: { dataId: ARMOR_TYPES, valueKind: 'unused' },
  [FEATURE_CODE.EQUIP_FIX]: { dataId: NONE, valueKind: 'unused' },
  [FEATURE_CODE.EQUIP_SEAL]: { dataId: NONE, valueKind: 'unused' },
  [FEATURE_CODE.SLOT_TYPE]: { dataId: NONE, valueKind: 'rawNumber' },
  [FEATURE_CODE.ACTION_PLUS]: { dataId: NONE, valueKind: 'probability' },
  [FEATURE_CODE.SPECIAL_FLAG]: { dataId: NONE, valueKind: 'rawNumber' },
  [FEATURE_CODE.COLLAPSE_TYPE]: { dataId: NONE, valueKind: 'rawNumber' },
  [FEATURE_CODE.PARTY_ABILITY]: { dataId: NONE, valueKind: 'rawNumber' }
};

/**
 * Effect (RPG::UsableItem::Effect) edit specs, keyed by `code`. Mirrors
 * formatEffect(). Covers every EFFECT_CODE constant (parity-tested).
 */
export const EFFECT_SPECS: Readonly<Record<number, EffectSpec>> = {
  [EFFECT_CODE.RECOVER_HP]: { dataId: NONE, value1Kind: 'multiplier', value2Kind: 'rawNumber' },
  [EFFECT_CODE.RECOVER_MP]: { dataId: NONE, value1Kind: 'multiplier', value2Kind: 'rawNumber' },
  [EFFECT_CODE.GAIN_TP]: { dataId: NONE, value1Kind: 'rawNumber', value2Kind: 'unused' },
  [EFFECT_CODE.ADD_STATE]: { dataId: STATES, value1Kind: 'probability', value2Kind: 'unused' },
  [EFFECT_CODE.REMOVE_STATE]: { dataId: STATES, value1Kind: 'probability', value2Kind: 'unused' },
  [EFFECT_CODE.ADD_BUFF]: { dataId: PARAM_INDEX, value1Kind: 'turns', value2Kind: 'unused' },
  [EFFECT_CODE.ADD_DEBUFF]: { dataId: PARAM_INDEX, value1Kind: 'turns', value2Kind: 'unused' },
  [EFFECT_CODE.REMOVE_BUFF]: { dataId: PARAM_INDEX, value1Kind: 'unused', value2Kind: 'unused' },
  [EFFECT_CODE.REMOVE_DEBUFF]: { dataId: PARAM_INDEX, value1Kind: 'unused', value2Kind: 'unused' },
  [EFFECT_CODE.SPECIAL]: { dataId: NONE, value1Kind: 'rawNumber', value2Kind: 'unused' },
  [EFFECT_CODE.GROW]: { dataId: PARAM_INDEX, value1Kind: 'signedInt', value2Kind: 'unused' },
  [EFFECT_CODE.LEARN_SKILL]: { dataId: SKILLS, value1Kind: 'unused', value2Kind: 'unused' },
  [EFFECT_CODE.COMMON_EVENT]: { dataId: COMMON_EVENTS, value1Kind: 'unused', value2Kind: 'unused' }
};

const DEFAULT_FEATURE_SPEC: FeatureSpec = { dataId: NONE, valueKind: 'rawNumber' };
const DEFAULT_EFFECT_SPEC: EffectSpec = { dataId: NONE, value1Kind: 'rawNumber', value2Kind: 'rawNumber' };

/** Feature spec for `code`, with a safe fallback for unknown/custom codes. */
export function featureSpec(code: number): FeatureSpec {
  return FEATURE_SPECS[code] ?? DEFAULT_FEATURE_SPEC;
}

/** Effect spec for `code`, with a safe fallback for unknown/custom codes. */
export function effectSpec(code: number): EffectSpec {
  return EFFECT_SPECS[code] ?? DEFAULT_EFFECT_SPEC;
}

/** The database table an enemy drop `kind` references (1=item,2=weapon,3=armor). */
export function dropSpec(kind: number): DataIdSource {
  switch (kind) {
    case 1:
      return { kind: 'table', table: 'items' };
    case 2:
      return { kind: 'table', table: 'weapons' };
    case 3:
      return { kind: 'table', table: 'armors' };
    default:
      return NONE;
  }
}

/**
 * What an EnemyAction `conditionParam1` references for a given conditionType.
 * (RPG::Enemy::Action) 4=State -> states table; 6=Switch -> switches (handled as
 * a raw number, switches have no name table here); others are plain numbers.
 */
export function enemyActionParam1Source(conditionType: number): DataIdSource {
  switch (conditionType) {
    case 4: // State
      return STATES;
    default:
      return NONE;
  }
}

// --- default factories (used when adding a row or resetting on code change) ---

export interface FeatureValue {
  code: number;
  dataId: number;
  value: number;
}

export interface EffectValue {
  code: number;
  dataId: number;
  value1: number;
  value2: number;
}

export interface DropItemValue {
  kind: number;
  dataId: number;
  denominator: number;
}

export interface LearningValue {
  level: number;
  skillId: number;
}

export interface TroopMemberValue {
  enemyId: number;
  x: number;
  y: number;
  hidden: boolean;
}

export interface EnemyActionValue {
  skillId: number;
  conditionType: number;
  conditionParam1: number;
  conditionParam2: number;
  rating: number;
}

/** A neutral starting value for a value-kind (raw, round-trip safe). */
export function defaultValueFor(kind: ValueKind): number {
  switch (kind) {
    case 'multiplier':
      return 1;
    case 'probability':
      return 1;
    case 'additiveRate':
      return 0;
    case 'turns':
      return 1;
    case 'unused':
      return 0;
    case 'signedInt':
    case 'rawNumber':
    default:
      return 0;
  }
}

/** A fresh Feature for `code`, dataId reset to the first valid id for its source. */
export function defaultFeature(code: number): FeatureValue {
  const spec = featureSpec(code);
  return { code, dataId: defaultDataIdFor(spec.dataId), value: defaultValueFor(spec.valueKind) };
}

/** A fresh Effect for `code`, dataId + values reset to defaults for its spec. */
export function defaultEffect(code: number): EffectValue {
  const spec = effectSpec(code);
  return {
    code,
    dataId: defaultDataIdFor(spec.dataId),
    value1: defaultValueFor(spec.value1Kind),
    value2: defaultValueFor(spec.value2Kind)
  };
}

/** A fresh drop item for `kind` (kind 0 forces dataId 0). */
export function defaultDropItem(kind: number): DropItemValue {
  return { kind, dataId: defaultDataIdFor(dropSpec(kind)), denominator: 1 };
}

export function defaultLearning(): LearningValue {
  return { level: 1, skillId: 1 };
}

export function defaultTroopMember(): TroopMemberValue {
  return { enemyId: 1, x: 0, y: 0, hidden: false };
}

export function defaultEnemyAction(): EnemyActionValue {
  return { skillId: 1, conditionType: 0, conditionParam1: 0, conditionParam2: 0, rating: 5 };
}

/**
 * The default id for a data source when the discriminator changes:
 *  - table/system refs -> 1 (the first real id; system arrays are 1-based and
 *    tables start at 1 in RMVA), so the control points at a valid first entry.
 *  - index labels -> 0 (params/xparams are 0-based).
 *  - none -> 0 (unused).
 */
export function defaultDataIdFor(source: DataIdSource): number {
  if (source.kind === 'table' || source.kind === 'system') return 1;
  return 0;
}
