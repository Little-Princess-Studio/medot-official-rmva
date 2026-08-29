import { describe, expect, it } from 'vitest';
import { EFFECT_CODE, EFFECT_CODE_LABEL, FEATURE_CODE, FEATURE_CODE_LABEL } from './rmvaCodes';
import {
  EFFECT_SPECS,
  FEATURE_SPECS,
  defaultDataIdFor,
  defaultDropItem,
  defaultEffect,
  defaultEnemyAction,
  defaultFeature,
  defaultLearning,
  defaultTroopMember,
  defaultValueFor,
  dropSpec,
  effectSpec,
  enemyActionParam1Source,
  featureSpec
} from './rmvaEditDescriptors';

describe('feature/effect descriptor parity with code tables', () => {
  it('has exactly one FeatureSpec for every FEATURE_CODE constant (no gaps, no extras)', () => {
    const codeValues = Object.values(FEATURE_CODE).sort((a, b) => a - b);
    const specKeys = Object.keys(FEATURE_SPECS).map(Number).sort((a, b) => a - b);
    expect(specKeys).toEqual(codeValues);
    // And every label has a spec (so the editor's code dropdown never has a gap).
    for (const code of Object.keys(FEATURE_CODE_LABEL).map(Number)) {
      expect(FEATURE_SPECS[code]).toBeDefined();
    }
  });

  it('has exactly one EffectSpec for every EFFECT_CODE constant (no gaps, no extras)', () => {
    const codeValues = Object.values(EFFECT_CODE).sort((a, b) => a - b);
    const specKeys = Object.keys(EFFECT_SPECS).map(Number).sort((a, b) => a - b);
    expect(specKeys).toEqual(codeValues);
    for (const code of Object.keys(EFFECT_CODE_LABEL).map(Number)) {
      expect(EFFECT_SPECS[code]).toBeDefined();
    }
  });
});

describe('featureSpec', () => {
  it('maps ELEMENT_RATE dataId to the System elements array as a multiplier', () => {
    const spec = featureSpec(FEATURE_CODE.ELEMENT_RATE);
    expect(spec.dataId).toEqual({ kind: 'system', systemField: 'elements' });
    expect(spec.valueKind).toBe('multiplier');
  });

  it('maps STATE_RATE/STATE_RESIST dataId to the states table', () => {
    expect(featureSpec(FEATURE_CODE.STATE_RATE).dataId).toEqual({ kind: 'table', table: 'states' });
    expect(featureSpec(FEATURE_CODE.STATE_RESIST).dataId).toEqual({ kind: 'table', table: 'states' });
  });

  it('maps PARAM dataId to the param index labels', () => {
    const spec = featureSpec(FEATURE_CODE.PARAM);
    expect(spec.dataId.kind).toBe('index');
    expect(spec.dataId.indexLabels?.[2]).toBe('Attack');
  });

  it('maps SKILL_ADD dataId to the skills table with no value input', () => {
    const spec = featureSpec(FEATURE_CODE.SKILL_ADD);
    expect(spec.dataId).toEqual({ kind: 'table', table: 'skills' });
    expect(spec.valueKind).toBe('unused');
  });

  it('treats ATK_TIMES as a no-dataId signed integer', () => {
    const spec = featureSpec(FEATURE_CODE.ATK_TIMES);
    expect(spec.dataId.kind).toBe('none');
    expect(spec.valueKind).toBe('signedInt');
  });

  it('falls back safely for an unknown/custom code', () => {
    const spec = featureSpec(9999);
    expect(spec.dataId.kind).toBe('none');
    expect(spec.valueKind).toBe('rawNumber');
  });
});

describe('effectSpec', () => {
  it('maps ADD_STATE dataId to states with a probability value1', () => {
    const spec = effectSpec(EFFECT_CODE.ADD_STATE);
    expect(spec.dataId).toEqual({ kind: 'table', table: 'states' });
    expect(spec.value1Kind).toBe('probability');
    expect(spec.value2Kind).toBe('unused');
  });

  it('maps COMMON_EVENT dataId to the common_events table', () => {
    expect(effectSpec(EFFECT_CODE.COMMON_EVENT).dataId).toEqual({ kind: 'table', table: 'common_events' });
  });

  it('maps RECOVER_HP to no dataId with multiplier + raw amounts', () => {
    const spec = effectSpec(EFFECT_CODE.RECOVER_HP);
    expect(spec.dataId.kind).toBe('none');
    expect(spec.value1Kind).toBe('multiplier');
    expect(spec.value2Kind).toBe('rawNumber');
  });

  it('falls back safely for an unknown code', () => {
    const spec = effectSpec(9999);
    expect(spec.dataId.kind).toBe('none');
    expect(spec.value1Kind).toBe('rawNumber');
  });
});

describe('dropSpec', () => {
  it('maps kind 1/2/3 to items/weapons/armors and 0 to none', () => {
    expect(dropSpec(1)).toEqual({ kind: 'table', table: 'items' });
    expect(dropSpec(2)).toEqual({ kind: 'table', table: 'weapons' });
    expect(dropSpec(3)).toEqual({ kind: 'table', table: 'armors' });
    expect(dropSpec(0).kind).toBe('none');
  });
});

describe('enemyActionParam1Source', () => {
  it('maps State condition (4) to the states table, others to none', () => {
    expect(enemyActionParam1Source(4)).toEqual({ kind: 'table', table: 'states' });
    expect(enemyActionParam1Source(1).kind).toBe('none');
    expect(enemyActionParam1Source(6).kind).toBe('none');
  });
});

describe('defaultDataIdFor', () => {
  it('returns 1 for table/system sources and 0 for index/none', () => {
    expect(defaultDataIdFor({ kind: 'table', table: 'skills' })).toBe(1);
    expect(defaultDataIdFor({ kind: 'system', systemField: 'elements' })).toBe(1);
    expect(defaultDataIdFor({ kind: 'index', indexLabels: ['a'] })).toBe(0);
    expect(defaultDataIdFor({ kind: 'none' })).toBe(0);
  });
});

describe('defaultValueFor', () => {
  it('uses neutral, round-trip-safe defaults per value kind', () => {
    expect(defaultValueFor('multiplier')).toBe(1);
    expect(defaultValueFor('probability')).toBe(1);
    expect(defaultValueFor('additiveRate')).toBe(0);
    expect(defaultValueFor('turns')).toBe(1);
    expect(defaultValueFor('signedInt')).toBe(0);
    expect(defaultValueFor('rawNumber')).toBe(0);
    expect(defaultValueFor('unused')).toBe(0);
  });
});

describe('default factories', () => {
  it('defaultFeature resets dataId + value to the spec defaults for the code', () => {
    // ELEMENT_RATE -> system elements (dataId 1), multiplier (value 1).
    expect(defaultFeature(FEATURE_CODE.ELEMENT_RATE)).toEqual({ code: FEATURE_CODE.ELEMENT_RATE, dataId: 1, value: 1 });
    // ATK_TIMES -> no dataId (0), signed int (0).
    expect(defaultFeature(FEATURE_CODE.ATK_TIMES)).toEqual({ code: FEATURE_CODE.ATK_TIMES, dataId: 0, value: 0 });
    // PARAM -> index (dataId 0), multiplier (value 1).
    expect(defaultFeature(FEATURE_CODE.PARAM)).toEqual({ code: FEATURE_CODE.PARAM, dataId: 0, value: 1 });
  });

  it('defaultEffect resets dataId + value1/value2 for the code', () => {
    expect(defaultEffect(EFFECT_CODE.ADD_STATE)).toEqual({ code: EFFECT_CODE.ADD_STATE, dataId: 1, value1: 1, value2: 0 });
    expect(defaultEffect(EFFECT_CODE.RECOVER_HP)).toEqual({ code: EFFECT_CODE.RECOVER_HP, dataId: 0, value1: 1, value2: 0 });
  });

  it('defaultDropItem forces dataId 0 for kind 0 and denominator >= 1', () => {
    expect(defaultDropItem(0)).toEqual({ kind: 0, dataId: 0, denominator: 1 });
    expect(defaultDropItem(1)).toEqual({ kind: 1, dataId: 1, denominator: 1 });
  });

  it('provides sane defaults for learning, troop member, and enemy action', () => {
    expect(defaultLearning()).toEqual({ level: 1, skillId: 1 });
    expect(defaultTroopMember()).toEqual({ enemyId: 1, x: 0, y: 0, hidden: false });
    expect(defaultEnemyAction()).toEqual({ skillId: 1, conditionType: 0, conditionParam1: 0, conditionParam2: 0, rating: 5 });
  });
});
