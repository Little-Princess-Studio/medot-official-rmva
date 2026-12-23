/**
 * walkSheetAB.ts — ac-5 的 A/B 闸门。
 *
 * baseline = rmva-walk-sheet-node@0.4.0 里已发布的合约（逐行拷自 0.4.0 的 evaluateMeasurement：
 *   height 60..64 / bottom==64 / |center-32|<=2 / 全表高差<=2 / 192×256；默认 sampling=lanczos；无颜色·半透明·绿残留·空帧·同行高差·profile）。
 * candidate = 0.5.0 guard（G0..G9 + 两 profile + fixes；默认 sampling=box，nearest 可选作硬边备选）。
 * 同一批夹具上跑两边，数「判定与期望一致」的条数。candidate 必须全对且严格高于 baseline 才允许改本体。
 */
import { evaluateGuard, type SheetMeasurement } from './walkSheetGuard';
import { CASE_SPECS } from './walkSheetFixtures';

export interface BaselineVerdict {
  ok: boolean;
  failures: string[];
}

export interface ABResult {
  total: number;
  baseline: { label: string; correct: number; wrong: string[] };
  candidate: { label: string; correct: number; wrong: string[] };
  delta: number;
  pass: boolean;
  rollback: string;
  baselineArtifact: string;
}

/** 逐行复刻 0.4.0 已发布的 evaluateMeasurement 合约（基线，不允许偷偷加强） */
export function evaluateBaselineV040(m: SheetMeasurement): BaselineVerdict {
  const failures: string[] = [];
  const frames = m.perFrame ?? [];
  const heights = frames.map((f) => f.height);
  for (const f of frames) {
    if (f.height < 60 || f.height > 64) failures.push('G1 ' + f.frameIndex + ' 帧高 ' + f.height + ' 不在 60..64');
    if (f.y + f.height !== 64) failures.push('G3 ' + f.frameIndex + ' 脚底 ' + (f.y + f.height) + ' != 64');
    if (Math.abs(f.x + f.width / 2 - 32) > 2) failures.push('G4 ' + f.frameIndex + ' 水平偏差 ' + (f.x + f.width / 2 - 32));
  }
  if (heights.length > 0 && Math.max(...heights) - Math.min(...heights) > 2) {
    failures.push('G2 跨帧高差 ' + (Math.max(...heights) - Math.min(...heights)) + ' > 2');
  }
  if (m.imageWidth !== 192 || m.imageHeight !== 256) failures.push('G5 总表 ' + m.imageWidth + '×' + m.imageHeight + ' != 192×256');
  return { ok: failures.length === 0, failures };
}

export function runAB(): ABResult {
  let baseCorrect = 0;
  let candCorrect = 0;
  const baseWrong: string[] = [];
  const candWrong: string[] = [];
  for (const spec of CASE_SPECS) {
    const desired = spec.expectOk;
    const base = evaluateBaselineV040(spec.measurement);
    if (base.ok === desired) baseCorrect += 1;
    else baseWrong.push(spec.name);
    const cand = evaluateGuard(spec.measurement, spec.options ?? {});
    if (cand.ok === desired) candCorrect += 1;
    else candWrong.push(spec.name);
  }
  return {
    total: CASE_SPECS.length,
    baseline: {
      label: 'rmva-walk-sheet-node@0.4.0 已发布合约（5 门；无颜色/半透明/绿残留/空帧/同行高差/profile；默认 lanczos）',
      correct: baseCorrect,
      wrong: baseWrong
    },
    candidate: {
      label: 'rmva-walk-sheet-node@0.5.0 guard（G0..G9；两 profile；逐门 fix；默认 box，可选 nearest）',
      correct: candCorrect,
      wrong: candWrong
    },
    delta: candCorrect - baseCorrect,
    pass: candCorrect === CASE_SPECS.length && candCorrect > baseCorrect,
    rollback: 'PackageStore 保留 0.4.0（sha aa0a2cc19c5bc732db3e08a3cf7132a3095a69500688ab8ee95acf6052ae4ae5）；core.pluginPackage.activate({pluginId:"rmva-walk-sheet-node", packageVersion:"0.4.0"}) 一键回滚。',
    baselineArtifact: 'workspace revision wsrev-84eebad2-cdb5-4030-a2f1-ac022a6a921f（0.4.0 源码快照）+ 安装件 0.4.0 sha aa0a2cc1…'
  };
}
