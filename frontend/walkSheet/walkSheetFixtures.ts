/**
 * walkSheetFixtures.ts — selftest 夹具。
 *
 * 前两组是 2026-12-18 在 ds-adventure 真工程上用 core.image.measure 实测的快照（非手写）：
 *   $claude-4dir-walk.png  α16 / α255
 *   $whale-4dir-v2.png     α16 / α255
 * 其余为合成夹具，每个只打一个门，用来证明 10 个门都能单独红。
 */
import { evaluateGuard, type GuardOptions, type GuardReport, type MeasuredFrame, type SheetMeasurement } from './walkSheetGuard';

export function frameAt(index: number, x: number, y: number, width: number, height: number, nonTransparentPixels: number): MeasuredFrame {
  return {
    frameIndex: index,
    col: index % 3,
    row: Math.floor(index / 3),
    x,
    y,
    width,
    height,
    rawAlphaZeroHeight: height,
    edgeNoiseDelta: 0,
    nonTransparentPixels
  };
}

export function sheetOf(frames: MeasuredFrame[], uniqueColorCount: number, topPalette: string[], width = 192, height = 256, cols = 3, rows = 4): SheetMeasurement {
  return {
    imageWidth: width,
    imageHeight: height,
    grid: { cols, rows, cellWidth: width / cols, cellHeight: height / rows },
    perFrame: frames,
    uniqueColorCount,
    topPalette
  };
}

export function warmPalette12(): string[] {
  return ['#c44813', '#903211', '#564742', '#1d1819', '#4f1d15', '#c9632c', '#e7be93', '#dc8434', '#e8b15c', '#fadbb9', '#d4c0ac', '#ecd5c0'];
}

const W = [
  13, 6, 36, 52, 1298,
  13, 5, 36, 54, 1334,
  13, 5, 36, 54, 1331,
  18, 6, 29, 50, 975,
  18, 6, 28, 50, 964,
  18, 6, 29, 50, 988,
  17, 6, 29, 50, 975,
  18, 6, 28, 50, 964,
  17, 6, 29, 50, 988,
  16, 7, 31, 53, 1182,
  16, 6, 32, 53, 1184,
  16, 7, 31, 53, 1179
];

function buildFrames(flat: number[]): MeasuredFrame[] {
  const frames: MeasuredFrame[] = [];
  for (let i = 0; i < flat.length; i += 5) {
    frames.push(frameAt(i / 5, flat[i], flat[i + 1], flat[i + 2], flat[i + 3], flat[i + 4]));
  }
  return frames;
}

/** $claude-4dir-walk.png @ alphaThreshold 16（实测快照） */
export const CLAUDE_16: SheetMeasurement = sheetOf(buildFrames(W), 12, warmPalette12());
/** $claude-4dir-walk.png @ alphaThreshold 255（实测快照：与 α16 逐帧完全一致 → 半透明 0） */
export const CLAUDE_255: SheetMeasurement = sheetOf(buildFrames(W), 12, warmPalette12());

const WHALE16 = [
  10, 2, 44, 62, 1736,
  8, 1, 48, 63, 1858,
  10, 2, 44, 62, 1660,
  10, 2, 43, 62, 1532,
  10, 3, 43, 61, 1512,
  10, 2, 43, 62, 1528,
  10, 2, 43, 62, 1534,
  10, 3, 43, 61, 1512,
  10, 2, 43, 62, 1558,
  10, 3, 44, 61, 1683,
  10, 2, 44, 62, 1705,
  10, 3, 44, 61, 1678
];

const WHALE255 = [
  10, 2, 44, 62, 1722,
  9, 1, 47, 63, 1837,
  10, 2, 44, 62, 1639,
  10, 2, 43, 62, 1521,
  10, 3, 43, 61, 1498,
  10, 2, 43, 62, 1519,
  10, 2, 43, 62, 1522,
  10, 3, 43, 61, 1501,
  10, 2, 43, 62, 1545,
  10, 3, 44, 61, 1666,
  10, 2, 44, 62, 1689,
  10, 3, 44, 61, 1662
];

const WHALE_PALETTE = [
  '#fefffe', '#feffff', '#ffffff', '#fefffd', '#fffffe', '#fdfefd', '#fffffd', '#fdfffd',
  '#fdfffc', '#fdfffb', '#fdfffe', '#fdffff', '#000000', '#fefffc', '#fdfefc', '#fefefd',
  '#fffffc', '#fcfffb', '#fdfefe', '#204a75', '#fefefe', '#fcfffd', '#fdfdfd', '#fefffb',
  '#fcffff', '#fcfffc', '#fdfeff', '#fdfdfb', '#1c4470', '#1f4672', '#1e4570', '#204b75'
];

/** $whale-4dir-v2.png @ alphaThreshold 16（实测快照） */
export const WHALE_16: SheetMeasurement = sheetOf(buildFrames(WHALE16), 15357, WHALE_PALETTE);
/** $whale-4dir-v2.png @ alphaThreshold 255（实测快照：差 175 px → 0.36% 半透明） */
export const WHALE_255: SheetMeasurement = sheetOf(buildFrames(WHALE255), 15183, WHALE_PALETTE);

const GOOD_HEIGHTS = [62, 63, 62, 61, 62, 61, 62, 61, 62, 61, 62, 61];

function framesFromHeights(heights: number[], bottom = 64, pixels = 1500, x = 10, width = 44): MeasuredFrame[] {
  return heights.map((h, i) => frameAt(i, x, bottom - h, width, h, pixels));
}

function replaceFrame(frames: MeasuredFrame[], index: number, next: MeasuredFrame): MeasuredFrame[] {
  return frames.map((f, i) => (i === index ? next : f));
}

const GOOD_FRAMES = framesFromHeights(GOOD_HEIGHTS);

/** canonical 合格样张（合成） */
export const SYNTH_GOOD: SheetMeasurement = sheetOf(GOOD_FRAMES, 12, warmPalette12());
export const SYNTH_GOOD_STRICT: SheetMeasurement = sheetOf(framesFromHeights(GOOD_HEIGHTS, 64, 1500), 12, warmPalette12());

/** frameAdjust.cell=980 的静默灾难（合成） */
export const SYNTH_CELL980: SheetMeasurement = sheetOf(
  GOOD_HEIGHTS.map((_, i) => frameAt(i, 380, 600, 620, 900, 420000)),
  12,
  warmPalette12(),
  2940,
  3920
);

/** powerOfTwo/columns=4 打出来 256×256（合成） */
export const SYNTH_SIZE_256: SheetMeasurement = sheetOf(GOOD_FRAMES, 12, warmPalette12(), 256, 256);

/** 同行跨帧高差 3px（legacy 下） */
export const SYNTH_ROW_SPAN: SheetMeasurement = sheetOf(
  framesFromHeights([60, 63, 62, 61, 62, 61, 61, 62, 61, 61, 62, 61]),
  12,
  warmPalette12()
);

/** 脚底基线极差 7px */
export const SYNTH_BOTTOM_RANGE: SheetMeasurement = sheetOf(
  [55, 58, 62, 55, 58, 62, 55, 58, 62, 55, 58, 62].map((b, i) => frameAt(i, 10, b - 55, 44, 55, 900)),
  12,
  warmPalette12()
);

/** 水平偏移 5px */
export const SYNTH_CENTER_OFF: SheetMeasurement = sheetOf(
  replaceFrame(GOOD_FRAMES, 5, frameAt(5, 15, 64 - 62, 44, 62, 1500)),
  12,
  warmPalette12()
);

/** 13 色（超 12 色锁板） */
export const SYNTH_COLORS_13: SheetMeasurement = sheetOf(GOOD_FRAMES, 13, warmPalette12());

/** 半透明 2400px = 4.88% */
export const SYNTH_SEMI_STRICT: SheetMeasurement = sheetOf(framesFromHeights(GOOD_HEIGHTS, 64, 1300), 12, warmPalette12());

/** topPalette 命中绿幕 */
export const SYNTH_GREEN_PALETTE: SheetMeasurement = sheetOf(GOOD_FRAMES, 12, ['#00ff00', '#c44813', '#903211']);

/** 第 7 格空帧 */
export const SYNTH_EMPTY_FRAME: SheetMeasurement = sheetOf(
  replaceFrame(GOOD_FRAMES, 7, frameAt(7, 10, 64 - 61, 44, 61, 0)),
  12,
  warmPalette12()
);

/** 全表高差 3px（canonical 要求 ≤2） */
export const SYNTH_GLOBAL_SPAN: SheetMeasurement = sheetOf(
  framesFromHeights([61, 62, 63, 62, 63, 62, 62, 63, 62, 64, 64, 64]),
  12,
  warmPalette12()
);

export interface CaseSpec {
  name: string;
  measurement: SheetMeasurement;
  options?: GuardOptions;
  expectOk: boolean;
  expectFailed: string[];
  note: string;
}

export const CASE_SPECS: CaseSpec[] = [
  { name: 'real.claude-4dir-walk@auto→legacy', measurement: CLAUDE_16, options: { strictMeasurement: CLAUDE_255, sheetName: '$claude-4dir-walk.png' }, expectOk: true, expectFailed: [], note: '真工程回归样例：12 色锁板 + 零半透明 + 居中' },
  { name: 'real.claude-4dir-walk@canonical', measurement: CLAUDE_16, options: { strictMeasurement: CLAUDE_255, profile: 'canonical', sheetName: '$claude-4dir-walk.png' }, expectOk: false, expectFailed: ['G2', 'G4', 'G5'], note: '同一张图按 canonical 直判：帧高 50–54、y+h 56–60 → 给修复指令' },
  { name: 'real.whale-4dir-v2@auto→canonical', measurement: WHALE_16, options: { strictMeasurement: WHALE_255, sheetName: '$whale-4dir-v2.png' }, expectOk: false, expectFailed: ['G7'], note: '真工程反例：几何全绿但 15357 色（lanczos）→ 12 色锁板门抓到' },
  { name: 'synth.canonical-good', measurement: SYNTH_GOOD, options: { strictMeasurement: SYNTH_GOOD_STRICT }, expectOk: true, expectFailed: [], note: '合格样张全绿' },
  { name: 'synth.cell-980', measurement: SYNTH_CELL980, expectOk: false, expectFailed: ['G0'], note: 'frameAdjust.cell 被填大 → 总表尺寸错' },
  { name: 'synth.size-256x256', measurement: SYNTH_SIZE_256, expectOk: false, expectFailed: ['G0'], note: 'powerOfTwo/columns=4 → 256×256' },
  { name: 'synth.row-span-3', measurement: SYNTH_ROW_SPAN, options: { profile: 'legacy' }, expectOk: false, expectFailed: ['G3'], note: '同行跨帧高差 >2' },
  { name: 'synth.bottom-range-7', measurement: SYNTH_BOTTOM_RANGE, expectOk: false, expectFailed: ['G5'], note: '脚底基线极差 >4px' },
  { name: 'synth.center-offset-5', measurement: SYNTH_CENTER_OFF, expectOk: false, expectFailed: ['G6'], note: '水平偏移 5px >2px' },
  { name: 'synth.colors-13', measurement: SYNTH_COLORS_13, expectOk: false, expectFailed: ['G7'], note: '唯一色 13 >12' },
  { name: 'synth.semi-4.88pct', measurement: SYNTH_GOOD, options: { strictMeasurement: SYNTH_SEMI_STRICT }, expectOk: false, expectFailed: ['G8'], note: 'α16−α255 = 2400px = 4.88% >2%' },
  { name: 'synth.green-palette', measurement: SYNTH_GREEN_PALETTE, expectOk: false, expectFailed: ['G9'], note: 'topPalette 命中 #00ff00' },
  { name: 'synth.green-pixels-12', measurement: SYNTH_GOOD, options: { strictMeasurement: SYNTH_GOOD_STRICT, greenResidualPixels: 12 }, expectOk: false, expectFailed: ['G9'], note: '显式绿残留 12px' },
  { name: 'synth.empty-frame-7', measurement: SYNTH_EMPTY_FRAME, expectOk: false, expectFailed: ['G1'], note: '第 7 格空帧' },
  { name: 'synth.global-span-3', measurement: SYNTH_GLOBAL_SPAN, expectOk: false, expectFailed: ['G4'], note: '全表高差 3px >2（canonical）' }
];

export interface SelftestCaseResult {
  name: string;
  ok: boolean;
  expected: string;
  actual: string;
  profile: string;
  failedGates: string[];
  firstFix: string;
  note: string;
}

export interface SelftestResult {
  ok: boolean;
  total: number;
  fail: number;
  cases: SelftestCaseResult[];
}

export function evaluateCase(spec: CaseSpec): GuardReport {
  return evaluateGuard(spec.measurement, spec.options ?? {});
}

export function runSelftest(): SelftestResult {
  const cases: SelftestCaseResult[] = [];
  for (const spec of CASE_SPECS) {
    const report = evaluateCase(spec);
    const failedGates = report.gates.filter((g) => g.status === 'fail').map((g) => g.id);
    const ok = report.ok === spec.expectOk && spec.expectFailed.every((id) => failedGates.indexOf(id) >= 0);
    cases.push({
      name: spec.name,
      ok,
      expected: (spec.expectOk ? 'PASS' : 'FAIL') + (spec.expectFailed.length > 0 ? ' [' + spec.expectFailed.join(',') + ']' : ''),
      actual: (report.ok ? 'PASS' : 'FAIL') + (failedGates.length > 0 ? ' [' + failedGates.join(',') + ']' : ''),
      profile: report.profile,
      failedGates,
      firstFix: report.fixes.length > 0 ? report.fixes[0] : '',
      note: spec.note
    });
  }
  const fail = cases.filter((c) => !c.ok).length;
  return { ok: fail === 0, total: cases.length, fail, cases };
}
