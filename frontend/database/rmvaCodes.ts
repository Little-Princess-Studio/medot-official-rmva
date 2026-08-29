/**
 * RGSS3 (RPG Maker VX Ace) numeric code tables.
 *
 * These map the opaque integer codes stored in `.rvdata2` data structures
 * (features/traits, effects, damage types, etc.) to human-readable labels so
 * the database editor can show "Element Rate: Fire ×150%" instead of raw
 * `{code:11,dataId:2,value:1.5}`. Values mirror the constants defined in the
 * RGSS3 default scripts (Game_BattlerBase / RPG::UsableItem::Effect / etc.).
 *
 * Pure data + tiny lookup helpers only — no Vue, no store, no I/O.
 */

// --- Feature / Trait codes (RPG::BaseItem::Feature `code`) -------------------
export const FEATURE_CODE = {
  ELEMENT_RATE: 11,
  DEBUFF_RATE: 12,
  STATE_RATE: 13,
  STATE_RESIST: 14,
  PARAM: 21,
  XPARAM: 22,
  SPARAM: 23,
  ATK_ELEMENT: 31,
  ATK_STATE: 32,
  ATK_SPEED: 33,
  ATK_TIMES: 34,
  STYPE_ADD: 41,
  STYPE_SEAL: 42,
  SKILL_ADD: 43,
  SKILL_SEAL: 44,
  EQUIP_WTYPE: 51,
  EQUIP_ATYPE: 52,
  EQUIP_FIX: 53,
  EQUIP_SEAL: 54,
  SLOT_TYPE: 55,
  ACTION_PLUS: 61,
  SPECIAL_FLAG: 62,
  COLLAPSE_TYPE: 63,
  PARTY_ABILITY: 64
} as const;

export const FEATURE_CODE_LABEL: Readonly<Record<number, string>> = {
  [FEATURE_CODE.ELEMENT_RATE]: 'Element Rate',
  [FEATURE_CODE.DEBUFF_RATE]: 'Debuff Rate',
  [FEATURE_CODE.STATE_RATE]: 'State Rate',
  [FEATURE_CODE.STATE_RESIST]: 'State Resist',
  [FEATURE_CODE.PARAM]: 'Parameter',
  [FEATURE_CODE.XPARAM]: 'Ex-Parameter',
  [FEATURE_CODE.SPARAM]: 'Sp-Parameter',
  [FEATURE_CODE.ATK_ELEMENT]: 'Attack Element',
  [FEATURE_CODE.ATK_STATE]: 'Attack State',
  [FEATURE_CODE.ATK_SPEED]: 'Attack Speed',
  [FEATURE_CODE.ATK_TIMES]: 'Attack Times+',
  [FEATURE_CODE.STYPE_ADD]: 'Add Skill Type',
  [FEATURE_CODE.STYPE_SEAL]: 'Seal Skill Type',
  [FEATURE_CODE.SKILL_ADD]: 'Add Skill',
  [FEATURE_CODE.SKILL_SEAL]: 'Seal Skill',
  [FEATURE_CODE.EQUIP_WTYPE]: 'Equip Weapon Type',
  [FEATURE_CODE.EQUIP_ATYPE]: 'Equip Armor Type',
  [FEATURE_CODE.EQUIP_FIX]: 'Lock Equip',
  [FEATURE_CODE.EQUIP_SEAL]: 'Seal Equip',
  [FEATURE_CODE.SLOT_TYPE]: 'Slot Type',
  [FEATURE_CODE.ACTION_PLUS]: 'Action Times+',
  [FEATURE_CODE.SPECIAL_FLAG]: 'Special Flag',
  [FEATURE_CODE.COLLAPSE_TYPE]: 'Collapse Effect',
  [FEATURE_CODE.PARTY_ABILITY]: 'Party Ability'
};

// --- Effect codes (RPG::UsableItem::Effect `code`) --------------------------
export const EFFECT_CODE = {
  RECOVER_HP: 11,
  RECOVER_MP: 12,
  GAIN_TP: 13,
  ADD_STATE: 21,
  REMOVE_STATE: 22,
  ADD_BUFF: 31,
  ADD_DEBUFF: 32,
  REMOVE_BUFF: 33,
  REMOVE_DEBUFF: 34,
  SPECIAL: 41,
  GROW: 42,
  LEARN_SKILL: 43,
  COMMON_EVENT: 44
} as const;

export const EFFECT_CODE_LABEL: Readonly<Record<number, string>> = {
  [EFFECT_CODE.RECOVER_HP]: 'Recover HP',
  [EFFECT_CODE.RECOVER_MP]: 'Recover MP',
  [EFFECT_CODE.GAIN_TP]: 'Gain TP',
  [EFFECT_CODE.ADD_STATE]: 'Add State',
  [EFFECT_CODE.REMOVE_STATE]: 'Remove State',
  [EFFECT_CODE.ADD_BUFF]: 'Add Buff',
  [EFFECT_CODE.ADD_DEBUFF]: 'Add Debuff',
  [EFFECT_CODE.REMOVE_BUFF]: 'Remove Buff',
  [EFFECT_CODE.REMOVE_DEBUFF]: 'Remove Debuff',
  [EFFECT_CODE.SPECIAL]: 'Special Effect',
  [EFFECT_CODE.GROW]: 'Grow',
  [EFFECT_CODE.LEARN_SKILL]: 'Learn Skill',
  [EFFECT_CODE.COMMON_EVENT]: 'Common Event'
};

// --- Parameter name tables --------------------------------------------------
/** Base parameters (RPG `params` index 0..7). */
export const PARAM_LABEL: readonly string[] = [
  'Max HP',
  'Max MP',
  'Attack',
  'Defense',
  'M.Attack',
  'M.Defense',
  'Agility',
  'Luck'
];

/** Ex-parameters (xparam index 0..9). */
export const XPARAM_LABEL: readonly string[] = [
  'Hit Rate',
  'Evasion',
  'Critical Rate',
  'Critical Evasion',
  'Magic Evasion',
  'Magic Reflection',
  'Counter Attack',
  'HP Regen',
  'MP Regen',
  'TP Regen'
];

/** Sp-parameters (sparam index 0..9). */
export const SPARAM_LABEL: readonly string[] = [
  'Target Rate',
  'Guard Effect',
  'Recovery Effect',
  'Pharmacology',
  'MP Cost Rate',
  'TP Charge Rate',
  'Physical Damage',
  'Magical Damage',
  'Floor Damage',
  'Experience Rate'
];

// --- Enum-style single-value code tables ------------------------------------
export const DAMAGE_TYPE_LABEL: Readonly<Record<number, string>> = {
  0: 'None',
  1: 'HP Damage',
  2: 'MP Damage',
  3: 'HP Recover',
  4: 'MP Recover',
  5: 'HP Drain',
  6: 'MP Drain'
};

export const HIT_TYPE_LABEL: Readonly<Record<number, string>> = {
  0: 'Certain Hit',
  1: 'Physical Attack',
  2: 'Magical Attack'
};

/** Scope of a usable item/skill (RPG::UsableItem `scope`). */
export const SCOPE_LABEL: Readonly<Record<number, string>> = {
  0: 'None',
  1: '1 Enemy',
  2: 'All Enemies',
  3: '1 Random Enemy',
  4: '2 Random Enemies',
  5: '3 Random Enemies',
  6: '4 Random Enemies',
  7: '1 Ally',
  8: 'All Allies',
  9: '1 Ally (Dead)',
  10: 'All Allies (Dead)',
  11: 'The User'
};

/** Usage timing (RPG::UsableItem `occasion`). */
export const OCCASION_LABEL: Readonly<Record<number, string>> = {
  0: 'Always',
  1: 'Only in Battle',
  2: 'Only from Menu',
  3: 'Never'
};

/** Enemy drop kind (RPG::Enemy::DropItem `kind`). */
export const DROP_KIND_LABEL: Readonly<Record<number, string>> = {
  0: 'None',
  1: 'Item',
  2: 'Weapon',
  3: 'Armor'
};

/** The table a drop `kind` references. */
export const DROP_KIND_TABLE: Readonly<Record<number, string>> = {
  1: 'items',
  2: 'weapons',
  3: 'armors'
};

/** Enemy action condition (RPG::Enemy::Action `condition_type`). */
export const ACTION_CONDITION_LABEL: Readonly<Record<number, string>> = {
  0: 'Always',
  1: 'Turn',
  2: 'HP',
  3: 'MP',
  4: 'State',
  5: 'Party Level',
  6: 'Switch'
};

/** State auto-removal timing (RPG::State `auto_removal_timing`). */
export const AUTO_REMOVAL_LABEL: Readonly<Record<number, string>> = {
  0: 'None',
  1: 'End of Action',
  2: 'End of Turn'
};

/** State restriction (RPG::State `restriction`). */
export const RESTRICTION_LABEL: Readonly<Record<number, string>> = {
  0: 'None',
  1: 'Attack an Enemy',
  2: 'Attack Anyone',
  3: 'Attack an Ally',
  4: 'Cannot Move'
};

/** Common event trigger (RPG::CommonEvent `trigger`). */
export const TRIGGER_LABEL: Readonly<Record<number, string>> = {
  0: 'None',
  1: 'Autorun',
  2: 'Parallel'
};

/** Generic lookup with a graceful fallback for unknown codes. */
export function labelForCode(table: Readonly<Record<number, string>>, code: number, fallback?: string): string {
  const label = table[code];
  if (label !== undefined) return label;
  return fallback ?? `#${code}`;
}

/** Index-based label lookup (params/xparams/sparams), tolerant of bad indices. */
export function labelForIndex(table: readonly string[], index: number, fallback?: string): string {
  const label = table[index];
  if (label !== undefined) return label;
  return fallback ?? `#${index}`;
}
