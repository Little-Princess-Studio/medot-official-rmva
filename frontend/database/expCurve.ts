/**
 * Pure (no-Vue, no-DOM) RPG Maker VX Ace experience-curve maths.
 *
 * A class's `exp_params` is a 4-number array [basis, extra, accelerationA,
 * accelerationB] driving the cumulative-EXP-to-reach-level curve. Ported
 * verbatim from RGSS3 `RPG::Class#exp_for_level` (RGSS/rpg/class.rb):
 *
 *   def exp_for_level(level)
 *     lv = level.to_f
 *     basis = @exp_params[0].to_f
 *     extra = @exp_params[1].to_f
 *     acc_a = @exp_params[2].to_f
 *     acc_b = @exp_params[3].to_f
 *     return (basis*((lv-1)**(0.9+acc_a/250))*lv*(lv+1)/
 *       (6+lv**2/50/acc_b)+(lv-1)*extra).round.to_i
 *   end
 *
 * `expForLevel` returns the CUMULATIVE total EXP required to reach `level`
 * (level 1 = 0). `expForNextLevel` is the delta from the previous level.
 */

export const EXP_PARAM_COUNT = 4;
export const MAX_LEVEL = 99;

export interface ExpParams {
  basis: number;
  extra: number;
  accelerationA: number;
  accelerationB: number;
}

export interface ExpLevelRow {
  /** 1-based level. */
  level: number;
  /** Cumulative total EXP needed to reach this level. */
  totalExp: number;
  /** EXP needed to advance from the previous level to this one (0 at level 1). */
  toNext: number;
}

/** Coerce an unknown stored array into a clean 4-number ExpParams. */
export function normalizeExpParams(value: unknown): ExpParams {
  const source = Array.isArray(value) ? value : [];
  const at = (index: number, fallback: number): number => {
    const raw = source[index];
    return typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
  };
  // VX Ace editor clamps basis/extra to >= 1 and acc to a 10..50 range, but the
  // formula only needs finite values; keep defaults matching the engine default
  // class ([30,20,30,30]).
  return {
    basis: at(0, 30),
    extra: at(1, 20),
    accelerationA: at(2, 30),
    accelerationB: at(3, 30)
  };
}

/** Convert an ExpParams back to the stored [basis, extra, accA, accB] array. */
export function expParamsToArray(params: ExpParams): number[] {
  return [params.basis, params.extra, params.accelerationA, params.accelerationB];
}

/**
 * Cumulative total EXP required to reach `level` for the given params. Mirrors
 * RGSS3 exactly (including the integer-rounding). `accelerationB` of 0 would
 * divide by zero; the engine never allows it (min 10), so a 0/invalid value is
 * floored to 1 here to stay finite.
 */
export function expForLevel(level: number, params: ExpParams): number {
  const lv = level;
  if (lv <= 1) return 0;
  const accB = params.accelerationB === 0 ? 1 : params.accelerationB;
  const value =
    (params.basis * Math.pow(lv - 1, 0.9 + params.accelerationA / 250) * lv * (lv + 1)) /
      (6 + (lv * lv) / 50 / accB) +
    (lv - 1) * params.extra;
  return Math.round(value);
}

/** EXP needed to advance FROM `level - 1` TO `level` (0 at level 1). */
export function expForNextLevel(level: number, params: ExpParams): number {
  if (level <= 1) return 0;
  return expForLevel(level, params) - expForLevel(level - 1, params);
}

/**
 * Build the full level table from 1..maxLevel (default 99): for each level its
 * cumulative total EXP and the delta from the previous level.
 */
export function buildExpTable(params: ExpParams, maxLevel: number = MAX_LEVEL): ExpLevelRow[] {
  const rows: ExpLevelRow[] = [];
  let previousTotal = 0;
  for (let level = 1; level <= maxLevel; level += 1) {
    const totalExp = expForLevel(level, params);
    rows.push({ level, totalExp, toNext: level === 1 ? 0 : totalExp - previousTotal });
    previousTotal = totalExp;
  }
  return rows;
}
