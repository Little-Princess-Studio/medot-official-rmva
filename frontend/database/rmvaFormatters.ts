import type { RmvaResolver } from './rmvaResolver';
import {
  ACTION_CONDITION_LABEL,
  DAMAGE_TYPE_LABEL,
  DROP_KIND_LABEL,
  DROP_KIND_TABLE,
  EFFECT_CODE,
  EFFECT_CODE_LABEL,
  FEATURE_CODE,
  FEATURE_CODE_LABEL,
  labelForCode,
  labelForIndex,
  PARAM_LABEL,
  SPARAM_LABEL,
  XPARAM_LABEL
} from './rmvaCodes';

/**
 * Pure, resolver-driven formatters that turn raw RGSS data structs into short
 * human-readable lines for the database editor (e.g. `{code:11,dataId:2,
 * value:1.5}` -> "Element Rate: Fire ×150%"). No Vue, no store: every cross-id
 * lookup goes through the injected {@link RmvaResolver}, so these are trivially
 * unit-testable with a fake resolver.
 *
 * Each formatter is total: malformed/unknown input degrades to a readable
 * fallback rather than throwing, because imported data can contain custom codes.
 */

export interface RmvaFeature {
  code: number;
  dataId: number;
  value: number;
}

export interface RmvaEffect {
  code: number;
  dataId: number;
  value1: number;
  value2: number;
}

export interface RmvaDamage {
  type: number;
  elementId: number;
  formula: string;
  variance: number;
  critical: boolean;
}

export interface RmvaLearning {
  level: number;
  skillId: number;
}

export interface RmvaDropItem {
  kind: number;
  dataId: number;
  denominator: number;
}

export interface RmvaEnemyAction {
  skillId: number;
  conditionType: number;
  conditionParam1: number;
  conditionParam2: number;
  rating: number;
}

/** "1.5" -> "150%". Rounds to avoid float noise (1.2 -> "120%"). */
function asPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Signed integer for additive params/xparams (e.g. +10, -5). */
function asSigned(value: number): string {
  return value >= 0 ? `+${value}` : String(value);
}

export function formatFeature(feature: RmvaFeature, resolver: RmvaResolver): string {
  const { code, dataId, value } = feature;
  const label = labelForCode(FEATURE_CODE_LABEL, code);

  switch (code) {
    case FEATURE_CODE.ELEMENT_RATE:
      return `${label}: ${resolver.systemName('elements', dataId)} ×${asPercent(value)}`;
    case FEATURE_CODE.STATE_RATE:
    case FEATURE_CODE.STATE_RESIST:
      return `${label}: ${resolver.name('states', dataId)} ×${asPercent(value)}`;
    case FEATURE_CODE.PARAM:
      return `${label}: ${labelForIndex(PARAM_LABEL, dataId)} ×${asPercent(value)}`;
    case FEATURE_CODE.XPARAM:
      return `${label}: ${labelForIndex(XPARAM_LABEL, dataId)} ${asSigned(Math.round(value * 100))}%`;
    case FEATURE_CODE.SPARAM:
      return `${label}: ${labelForIndex(SPARAM_LABEL, dataId)} ×${asPercent(value)}`;
    case FEATURE_CODE.ATK_ELEMENT:
      return `${label}: ${resolver.systemName('elements', dataId)}`;
    case FEATURE_CODE.ATK_STATE:
      return `${label}: ${resolver.name('states', dataId)} (${asPercent(value)})`;
    case FEATURE_CODE.STYPE_ADD:
    case FEATURE_CODE.STYPE_SEAL:
      return `${label}: ${resolver.systemName('skillTypes', dataId)}`;
    case FEATURE_CODE.SKILL_ADD:
    case FEATURE_CODE.SKILL_SEAL:
      return `${label}: ${resolver.name('skills', dataId)}`;
    case FEATURE_CODE.DEBUFF_RATE:
      return `${label}: ${labelForIndex(PARAM_LABEL, dataId)} ×${asPercent(value)}`;
    case FEATURE_CODE.ATK_SPEED:
    case FEATURE_CODE.ATK_TIMES:
    case FEATURE_CODE.ACTION_PLUS:
      return `${label}: ${asSigned(value)}`;
    default:
      return `${label} (#${dataId}: ${value})`;
  }
}

export function formatEffect(effect: RmvaEffect, resolver: RmvaResolver): string {
  const { code, dataId, value1, value2 } = effect;
  const label = labelForCode(EFFECT_CODE_LABEL, code);

  switch (code) {
    case EFFECT_CODE.RECOVER_HP:
    case EFFECT_CODE.RECOVER_MP: {
      const parts: string[] = [];
      if (value1 !== 0) parts.push(asPercent(value1));
      if (value2 !== 0) parts.push(String(value2));
      const amount = parts.length > 0 ? parts.join(' + ') : '0';
      return `${label}: ${amount}`;
    }
    case EFFECT_CODE.GAIN_TP:
      return `${label}: ${value1}`;
    case EFFECT_CODE.ADD_STATE:
    case EFFECT_CODE.REMOVE_STATE:
      return `${label}: ${resolver.name('states', dataId)} (${asPercent(value1)})`;
    case EFFECT_CODE.ADD_BUFF:
    case EFFECT_CODE.ADD_DEBUFF:
      return `${label}: ${labelForIndex(PARAM_LABEL, dataId)} (${value1} turns)`;
    case EFFECT_CODE.REMOVE_BUFF:
    case EFFECT_CODE.REMOVE_DEBUFF:
      return `${label}: ${labelForIndex(PARAM_LABEL, dataId)}`;
    case EFFECT_CODE.LEARN_SKILL:
      return `${label}: ${resolver.name('skills', dataId)}`;
    case EFFECT_CODE.COMMON_EVENT:
      return `${label}: ${resolver.name('common_events', dataId)}`;
    case EFFECT_CODE.GROW:
      return `${label}: ${labelForIndex(PARAM_LABEL, dataId)} ${asSigned(value1)}`;
    case EFFECT_CODE.SPECIAL:
      return label;
    default:
      return `${label} (#${dataId}: ${value1}, ${value2})`;
  }
}

export function formatDamage(damage: RmvaDamage, resolver: RmvaResolver): string {
  const typeLabel = labelForCode(DAMAGE_TYPE_LABEL, damage.type);
  if (damage.type === 0) return `${typeLabel}`;

  const element = damage.elementId > 0 ? resolver.systemName('elements', damage.elementId) : 'Normal';
  const crit = damage.critical ? ', can crit' : '';
  const formula = damage.formula.length > 0 ? damage.formula : '0';
  return `${typeLabel} [${element}]: ${formula} (variance ${damage.variance}%${crit})`;
}

export function formatLearning(learning: RmvaLearning, resolver: RmvaResolver): string {
  return `Lv${learning.level} → ${resolver.name('skills', learning.skillId)}`;
}

export function formatDropItem(drop: RmvaDropItem, resolver: RmvaResolver): string {
  if (drop.kind === 0) return labelForCode(DROP_KIND_LABEL, 0);

  const table = DROP_KIND_TABLE[drop.kind];
  const itemName = table ? resolver.name(table, drop.dataId) : `#${drop.dataId}`;
  return `${itemName} (1/${drop.denominator})`;
}

export function formatEnemyAction(action: RmvaEnemyAction, resolver: RmvaResolver): string {
  const skill = resolver.name('skills', action.skillId);
  const base = `${skill} (rating ${action.rating})`;
  if (action.conditionType === 0) return base;

  const condition = labelForCode(ACTION_CONDITION_LABEL, action.conditionType);
  return `${base} — ${condition}`;
}

export function formatParams(params: readonly number[]): string[] {
  return params.map((value, index) => `${labelForIndex(PARAM_LABEL, index)}: ${value}`);
}
