/**
 * walkSheetGuard.ts — RMVA 四向行走图量化 guard（纯 TS，零宿主 import，可整文件拷进 rmva-template）。
 *
 * 门槛来自 ds-adventure 两周踩坑（全量总账见 docs/WALK-SHEET-LESSON-LEDGER.md，L01..L32）。
 * 输入 = core.image.measure 的原始输出（alphaThreshold 16 与 255 各测一次）。
 * 输出 = 逐门报告 + 可执行修复指令（fix）。不合格绝不只返回 fail。
 */

export type GuardProfileRequest = 'auto' | 'canonical' | 'legacy';
export type GuardProfile = 'canonical' | 'legacy';
export type GateStatus = 'pass' | 'fail' | 'skip';

export interface MeasuredFrame {
  frameIndex: number;
  col: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rawAlphaZeroHeight?: number;
  edgeNoiseDelta?: number;
  nonTransparentPixels?: number;
}

export interface SheetMeasurement {
  imageWidth: number;
  imageHeight: number;
  grid: { cols: number; rows: number; cellWidth?: number; cellHeight?: number };
  perFrame: MeasuredFrame[];
  uniqueColorCount?: number;
  topPalette?: string[];
  alphaThreshold?: number;
  minHeight?: number;
  maxHeight?: number;
}

export interface GuardOptions {
  profile?: GuardProfileRequest;
  /** 同图以 core.image.measure alphaThreshold:255 复测的结果：nonTransparentPixels 差值 = 半透明像素数 */
  strictMeasurement?: SheetMeasurement;
  semiTransparentPixels?: number;
  greenResidualPixels?: number;
  sheetName?: string;
}

export interface Gate {
  id: string;
  label: string;
  rule: string;
  status: GateStatus;
  measured: string;
  fix?: string;
  canonicalOnly?: boolean;
}

export interface GuardReport {
  ok: boolean;
  sheetName?: string;
  profile: GuardProfile;
  requestedProfile: GuardProfileRequest;
  gates: Gate[];
  passed: number;
  failed: number;
  skipped: number;
  fixes: string[];
  verdict: string;
}

export interface QualityReport {
  ok: boolean;
  gates: Gate[];
  fixes: string[];
  uniqueColorCount: number | null;
  topPalette: string[];
}

export const GUARD_THRESHOLDS = {
  sheetWidth: 192,
  sheetHeight: 256,
  columns: 3,
  rows: 4,
  cell: 64,
  heightMin: 60,
  heightMax: 64,
  rowSpanMax: 2,
  globalSpanCanonical: 2,
  globalSpanLegacy: 4,
  bottomCanonical: 64,
  bottomRangeLegacyMax: 4,
  centerOffsetMax: 2,
  centerRangeMax: 4,
  uniqueColorsMax: 12,
  semiTransparentRatioMax: 0.02,
  greenResidualMax: 0
} as const;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function frameCenter(f: MeasuredFrame): number {
  return f.x + f.width / 2;
}

export function frameCenterOffset(f: MeasuredFrame, cellWidth: number): number {
  return frameCenter(f) - cellWidth / 2;
}

export function frameBottom(f: MeasuredFrame): number {
  return f.y + f.height;
}

/** #rrggbb 是否属于「绿幕类」残留色（g 明显主导） */
export function isGreenKey(hex: string): boolean {
  const match = /^#?([0-9a-fA-F]{6})$/.exec(String(hex).trim());
  if (!match) return false;
  const r = parseInt(match[1].slice(0, 2), 16);
  const g = parseInt(match[1].slice(2, 4), 16);
  const b = parseInt(match[1].slice(4, 6), 16);
  return g >= 120 && g - r >= 40 && g - b >= 40;
}

/** auto profile：12 帧 y+h 全部 == 64 → canonical；否则 legacy（历史资产回归）。 */
export function detectProfile(m: SheetMeasurement): GuardProfile {
  const frames = m.perFrame ?? [];
  if (frames.length === 0) return 'legacy';
  return frames.every((f) => frameBottom(f) === GUARD_THRESHOLDS.cell) ? 'canonical' : 'legacy';
}

export function evaluateGuard(m: SheetMeasurement, options: GuardOptions = {}): GuardReport {
  const T = GUARD_THRESHOLDS;
  const frames = [...(m.perFrame ?? [])].sort((a, b) => a.frameIndex - b.frameIndex);
  const cols = m.grid ? m.grid.cols : 0;
  const rows = m.grid ? m.grid.rows : 0;
  const cellW = m.grid && typeof m.grid.cellWidth === 'number' ? m.grid.cellWidth : cols > 0 ? m.imageWidth / cols : T.cell;
  const requestedProfile: GuardProfileRequest = options.profile ?? 'auto';
  const profile: GuardProfile = requestedProfile === 'auto' ? detectProfile(m) : requestedProfile;
  const gates: Gate[] = [];

  // G0 总表尺寸
  const sizeOk = m.imageWidth === T.sheetWidth && m.imageHeight === T.sheetHeight;
  gates.push({
    id: 'G0',
    label: '总表 192×256',
    rule: 'imageWidth===192 && imageHeight===256（= 3 列 × 4 行 × 64）',
    status: sizeOk ? 'pass' : 'fail',
    measured: m.imageWidth + '×' + m.imageHeight,
    fix: sizeOk
      ? undefined
      : '表尺寸 ' + m.imageWidth + '×' + m.imageHeight + ' ≠ 192×256：composeSpriteSheet 必须 columns=3, rows=4, padding=0, powerOfTwo=false, outputFormat=png（cell=64）。若 frameAdjust.cell 不是 64×64（例如 980），改回 cell 64×64 / resize 68×68 / offset -3,-3 重跑；columns=1 产出 768×1024（256px 素材板），不是 RMVA 成品。'
  });

  // G1 3×4 网格 + 12 格非空
  const emptyFrames = frames.filter((f) => (typeof f.nonTransparentPixels === 'number' ? f.nonTransparentPixels <= 0 : false));
  const gridOk = cols === T.columns && rows === T.rows && frames.length === T.columns * T.rows && emptyFrames.length === 0;
  gates.push({
    id: 'G1',
    label: '3 列 × 4 行 = 12 格非空',
    rule: 'grid 3×4，perFrame 长度 12，每格 nonTransparentPixels > 0',
    status: gridOk ? 'pass' : 'fail',
    measured: 'grid ' + cols + '×' + rows + '，' + frames.length + ' 帧，空帧 ' + emptyFrames.length,
    fix: gridOk
      ? undefined
      : '12 格必须都有像素：每方向 3 帧横排 × 4 方向（行序 down/left/right/up）；空帧 = 缺帧或列序错位，先补齐源图再跑链路。'
  });

  const heights = frames.map((f) => f.height);
  const minH = heights.length > 0 ? Math.min(...heights) : 0;
  const maxH = heights.length > 0 ? Math.max(...heights) : 0;

  // G2 逐帧高 60–64（canonical）
  if (profile === 'legacy') {
    gates.push({
      id: 'G2',
      label: '逐帧高 60–64（canonical）',
      rule: '每帧 bbox.height ∈ [60,64]',
      status: 'skip',
      measured: 'min ' + minH + ' / max ' + maxH + '（legacy profile 不判绝对高度）',
      canonicalOnly: true
    });
  } else {
    const heightOk = frames.length > 0 && frames.every((f) => f.height >= T.heightMin && f.height <= T.heightMax);
    gates.push({
      id: 'G2',
      label: '逐帧高 60–64',
      rule: '每帧 bbox.height ∈ [60,64]',
      status: heightOk ? 'pass' : 'fail',
      measured: 'min ' + minH + ' / max ' + maxH,
      canonicalOnly: true,
      fix: heightOk
        ? undefined
        : '帧高 ' + minH + '..' + maxH + ' 不在 60–64：frameAdjust{cell:64×64, resize:68×68, offset:-3,-3, sampling:"box"}（nearest 可选作硬边备选）→ frameAlign{horizontal:"center", vertical:"bottom", bottomPadding:0} 后重跑。'
    });
  }

  // G3 同行跨帧高差
  const byRow = new Map<number, number[]>();
  for (const f of frames) {
    const list = byRow.get(f.row) ?? [];
    list.push(f.height);
    byRow.set(f.row, list);
  }
  let worstRowSpan = 0;
  let worstRow = -1;
  for (const [row, list] of byRow) {
    const span = Math.max(...list) - Math.min(...list);
    if (span > worstRowSpan) {
      worstRowSpan = span;
      worstRow = row;
    }
  }
  const rowSpanOk = worstRowSpan <= T.rowSpanMax;
  gates.push({
    id: 'G3',
    label: '同行跨帧高差 ≤2',
    rule: '同一方向行内 max(height)-min(height) ≤ 2',
    status: rowSpanOk ? 'pass' : 'fail',
    measured: 'worst row ' + worstRow + ' span ' + worstRowSpan + 'px',
    fix: rowSpanOk
      ? undefined
      : '第 ' + worstRow + ' 行跨帧高差 ' + worstRowSpan + 'px > 2：同一方向 3 帧比例不一致（逐帧单独生成/缩放漂移）；用同一 resize(68×68) 重出该方向三帧。'
  });

  // G4 全表 12 帧高差
  const globalSpan = maxH - minH;
  const spanMax = profile === 'canonical' ? T.globalSpanCanonical : T.globalSpanLegacy;
  const globalSpanOk = frames.length > 0 && globalSpan <= spanMax;
  gates.push({
    id: 'G4',
    label: '12 帧高差 ≤' + spanMax + '（' + profile + '）',
    rule: 'max(height)-min(height) ≤ ' + spanMax,
    status: globalSpanOk ? 'pass' : 'fail',
    measured: globalSpan + 'px (' + minH + '..' + maxH + ')',
    fix: globalSpanOk
      ? undefined
      : profile === 'canonical'
        ? '12 帧高差 ' + globalSpan + 'px > 2：四个方向必须同一 resize(68×68) 输出，禁止逐方向单独缩放；整表重跑。'
        : '12 帧高差 ' + globalSpan + 'px > 4（legacy 上限）：疑似逐方向单独适配过；统一 resize 后重导出。'
  });

  // G5 脚底贴底 / 基线极差
  const bottoms = frames.map(frameBottom);
  const minB = bottoms.length > 0 ? Math.min(...bottoms) : 0;
  const maxB = bottoms.length > 0 ? Math.max(...bottoms) : 0;
  const bottomRange = maxB - minB;
  if (profile === 'canonical') {
    const bottomOk = frames.length > 0 && frames.every((f) => frameBottom(f) === T.bottomCanonical);
    gates.push({
      id: 'G5',
      label: '脚底贴底 y+h==64',
      rule: '每帧 bbox.y + bbox.height === 64',
      status: bottomOk ? 'pass' : 'fail',
      measured: 'y+h ' + minB + '..' + maxB,
      canonicalOnly: true,
      fix: bottomOk
        ? undefined
        : '脚底 y+h = ' + minB + '..' + maxB + '，canonical 要求恒为 64：frameAlign{horizontal:"center", vertical:"bottom", bottomPadding:0}；仍为空底时检查 frameAdjust{cell:64×64, offset:-3,-3}。'
    });
  } else {
    const bottomOk = frames.length > 0 && bottomRange <= T.bottomRangeLegacyMax;
    gates.push({
      id: 'G5',
      label: '脚底基线极差 ≤4px',
      rule: '跨帧 (y+height) 极差 ≤ 4',
      status: bottomOk ? 'pass' : 'fail',
      measured: 'y+h ' + minB + '..' + maxB + '（极差 ' + bottomRange + 'px）',
      fix: bottomOk
        ? undefined
        : '脚底基线极差 ' + bottomRange + 'px > 4：frameAlign{horizontal:"center", vertical:"bottom", bottomPadding:0} 对齐后重导出。'
    });
  }

  // G6 水平居中
  const offsets = frames.map((f) => frameCenterOffset(f, cellW));
  const maxAbsOffset = offsets.length > 0 ? Math.max(...offsets.map((o) => Math.abs(o))) : 0;
  const centers = frames.map(frameCenter);
  const centerRange = centers.length > 0 ? Math.max(...centers) - Math.min(...centers) : 0;
  const centerOk = maxAbsOffset <= T.centerOffsetMax + 1e-9 && centerRange <= T.centerRangeMax + 1e-9;
  gates.push({
    id: 'G6',
    label: '水平居中（逐帧 ≤2px，极差 ≤4px）',
    rule: '|center-cell/2| ≤ 2 且 max(center)-min(center) ≤ 4',
    status: centerOk ? 'pass' : 'fail',
    measured: 'max|offset| ' + round2(maxAbsOffset) + 'px, 极差 ' + round2(centerRange) + 'px',
    fix: centerOk
      ? undefined
      : '水平中心偏移 max ' + round2(maxAbsOffset) + 'px / 极差 ' + round2(centerRange) + 'px 超限（逐帧 ≤2px 且极差 ≤4px）：frameAlign{horizontal:"center"}；源图三帧必须等宽并居中裁剪（crop 三等分）。'
  });

  // G7 唯一色 ≤12（12 色锁板）
  const colors = m.uniqueColorCount;
  if (typeof colors !== 'number') {
    gates.push({ id: 'G7', label: '唯一色 ≤12', rule: 'uniqueColorCount ≤ 12', status: 'skip', measured: '未提供 uniqueColorCount' });
  } else {
    const colorOk = colors <= T.uniqueColorsMax;
    gates.push({
      id: 'G7',
      label: '唯一色 ≤12（12 色锁板）',
      rule: 'uniqueColorCount ≤ 12',
      status: colorOk ? 'pass' : 'fail',
      measured: String(colors),
      fix: colorOk
        ? undefined
        : '唯一色 ' + colors + ' > 12：sampling 改 box（Medot 统一默认；nearest 可选作硬边备选），禁 lanczos/bilinear/bicubic，chromaKey smoothness=0 spill=0，输出锁 12 色板；实测 lanczos 产物 15357 色 vs 整数采样产物 12 色。'
    });
  }

  // G8 半透明 ≤2%
  const totalPixels = m.imageWidth * m.imageHeight;
  let semi: number | undefined = typeof options.semiTransparentPixels === 'number' ? options.semiTransparentPixels : undefined;
  let semiSource = 'options.semiTransparentPixels';
  if (semi === undefined && options.strictMeasurement) {
    const strictByIndex = new Map<number, MeasuredFrame>();
    for (const f of options.strictMeasurement.perFrame ?? []) strictByIndex.set(f.frameIndex, f);
    let diff = 0;
    let comparable = 0;
    for (const f of frames) {
      const s = strictByIndex.get(f.frameIndex);
      if (s && typeof f.nonTransparentPixels === 'number' && typeof s.nonTransparentPixels === 'number') {
        diff += Math.max(0, f.nonTransparentPixels - s.nonTransparentPixels);
        comparable += 1;
      }
    }
    if (comparable > 0 && comparable === frames.length) {
      semi = diff;
      semiSource = 'Σ(nonTransp@α16 − nonTransp@α255)';
    }
  }
  if (semi === undefined) {
    gates.push({
      id: 'G8',
      label: '半透明 ≤2%',
      rule: 'semiTransparentPixels / totalPixels ≤ 0.02',
      status: 'skip',
      measured: '未提供 α255 复测（core.image.measure alphaThreshold:255）'
    });
  } else {
    const ratio = totalPixels > 0 ? semi / totalPixels : 0;
    const semiOk = ratio <= T.semiTransparentRatioMax;
    gates.push({
      id: 'G8',
      label: '半透明 ≤2%',
      rule: 'semiTransparentPixels / totalPixels ≤ 0.02',
      status: semiOk ? 'pass' : 'fail',
      measured: semi + ' px / ' + totalPixels + ' = ' + round2(ratio * 100) + '%（来源：' + semiSource + '）',
      fix: semiOk
        ? undefined
        : '半透明像素 ' + round2(ratio * 100) + '% > 2%：chromaKey smoothness=0 spill=0；采样改 box（默认；nearest 可选作硬边备选）；禁止羽化/抗锯齿缩放（平滑缩放会造出 α 过渡像素）。'
    });
  }

  // G9 绿残留 = 0
  const palette = m.topPalette ?? [];
  const paletteGreen = palette.filter(isGreenKey);
  const explicitGreen = typeof options.greenResidualPixels === 'number' ? options.greenResidualPixels : undefined;
  const greenOk = explicitGreen !== undefined ? explicitGreen <= T.greenResidualMax : paletteGreen.length === 0;
  gates.push({
    id: 'G9',
    label: '绿残留 = 0',
    rule: 'greenResidualPixels === 0（或 topPalette 采样无 #00ff00 类绿）',
    status: greenOk ? 'pass' : 'fail',
    measured: explicitGreen !== undefined
      ? explicitGreen + ' px（显式计数）'
      : paletteGreen.length > 0
        ? 'topPalette 命中绿 ' + paletteGreen.join(',')
        : 'topPalette 采样 0/' + palette.length + ' 绿',
    fix: greenOk
      ? undefined
      : '绿残留 ' + (explicitGreen !== undefined ? explicitGreen + ' px' : '命中 ' + paletteGreen.join(',')) + '：源图背景必须纯 #00ff00（非近绿/渐变/带阴影）；chromaKey{keyColor:"#00ff00", tolerance:60, smoothness:0, spill:0}。'
  });

  const failedGates = gates.filter((g) => g.status === 'fail');
  const fixes = failedGates.map((g) => (g.fix ? g.fix : g.id + ' ' + g.label + ' 未通过（' + g.measured + '）'));
  const passed = gates.filter((g) => g.status === 'pass').length;
  const skipped = gates.filter((g) => g.status === 'skip').length;
  const verdict = failedGates.length === 0
    ? 'PASS（' + profile + '）' + passed + ' 门通过' + (skipped > 0 ? '，' + skipped + ' 门跳过' : '')
    : 'FAIL（' + profile + '）' + failedGates.map((g) => g.id).join(',') + ' 未通过';

  return {
    ok: failedGates.length === 0,
    sheetName: options.sheetName,
    profile,
    requestedProfile,
    gates,
    passed,
    failed: failedGates.length,
    skipped,
    fixes,
    verdict
  };
}

/** 颜色/透明度子集（唯一色 / 半透明 / 绿残留）。 */
export function evaluateQuality(m: SheetMeasurement, options: GuardOptions = {}): QualityReport {
  const full = evaluateGuard(m, options);
  const gates = full.gates.filter((g) => g.id === 'G7' || g.id === 'G8' || g.id === 'G9');
  const failed = gates.filter((g) => g.status === 'fail');
  return {
    ok: failed.length === 0,
    gates,
    fixes: failed.map((g) => (g.fix ? g.fix : g.id + ' 未通过')),
    uniqueColorCount: typeof m.uniqueColorCount === 'number' ? m.uniqueColorCount : null,
    topPalette: m.topPalette ?? []
  };
}

export interface PlanStep {
  step: number;
  kind: string;
  params: Record<string, unknown>;
  note: string;
}

export interface WalkSheetPlan {
  target: string;
  projectTemplateId: string;
  sheet: { width: number; height: number; cols: number; rows: number; cell: number };
  rowOrder: string[];
  columnOrder: string[];
  playbackSequence: number[];
  steps: PlanStep[];
  acceptance: string[];
}

/** 两套目标尺寸的固化链路。columns 语义随目标而变，禁止混用。 */
export function buildPlan(target: string): WalkSheetPlan {
  const acceptance = [
    'canonical：192×256 · 3×4=12 格非空 · 逐帧高 60–64 · 同行高差 ≤2 · 全表高差 ≤2 · y+h==64 · 逐帧水平偏移 ≤2px 且极差 ≤4px · 唯一色 ≤12 · 半透明 ≤2% · 绿残留 0',
    'legacy（历史资产）：192×256 · 12 格非空 · 同行高差 ≤2 · 全表高差 ≤4 · 脚底极差 ≤4px · 水平同 canonical · 颜色/半透明/绿同 canonical',
    '复核：core.image.measure{grid:{cols:3,rows:4}} at alphaThreshold 16 与 255 各一次 → walk_sheet.guard({measurement, strictMeasurement}) → ok:true 才交付'
  ];
  if (target === 'studio-768x1024') {
    return {
      target: 'studio-768x1024',
      projectTemplateId: 'rmva',
      sheet: { width: 768, height: 1024, cols: 3, rows: 4, cell: 256 },
      rowOrder: ['down', 'left', 'right', 'up'],
      columnOrder: ['stepA', 'neutral', 'stepB'],
      playbackSequence: [1, 2, 3, 2],
      steps: [
        { step: 1, kind: 'chromaKey', params: { keyColor: '#00ff00', tolerance: 60, smoothness: 0, spill: 0 }, note: '绿幕抠图；smoothness/spill 必须 0' },
        { step: 2, kind: 'frameAdjust', params: { cell: { width: 256, height: 256 }, sampling: 'box' }, note: '256px 素材板（非 RMVA 成品格）；sampling 默认 box，nearest 可选作硬边备选' },
        { step: 3, kind: 'mirrorFrames', params: { axis: 'horizontal', rows: ['up'], columns: [1] }, note: 'up 行只镜中间列，位于 frameAdjust 之后 frameAlign 之前' },
        { step: 4, kind: 'frameAlign', params: { horizontal: 'center', vertical: 'bottom', bottomPadding: 0 }, note: '' },
        { step: 5, kind: 'composeSpriteSheet', params: { columns: 1, padding: 0, powerOfTwo: false, outputFormat: 'png' }, note: '256px 素材板：columns=1 → 768×1024；不是 RMVA 成品，不进 Graphics/Characters' }
      ],
      acceptance
    };
  }
  return {
    target: 'rmva-192x256',
    projectTemplateId: 'rmva',
    sheet: { width: 192, height: 256, cols: 3, rows: 4, cell: 64 },
    rowOrder: ['down', 'left', 'right', 'up'],
    columnOrder: ['stepA', 'neutral', 'stepB'],
    playbackSequence: [1, 2, 3, 2],
    steps: [
      { step: 1, kind: 'chromaKey', params: { keyColor: '#00ff00', tolerance: 60, smoothness: 0, spill: 0 }, note: 'smoothness/spill 非 0 → 半透明绿边' },
      { step: 2, kind: 'frameAdjust', params: { cell: { width: 64, height: 64 }, resize: { width: 68, height: 68 }, offset: { x: -3, y: -3 }, sampling: 'box' }, note: 'cell=输出画布(64)，resize=内容(68)，offset=-3,-3；sampling 默认 box，nearest 可选作硬边备选' },
      { step: 3, kind: 'mirrorFrames', params: { axis: 'horizontal', rows: ['up'], columns: [1] }, note: '只镜 up 行中性帧，必须在 frameAdjust 之后、frameAlign 之前' },
      { step: 4, kind: 'frameAlign', params: { horizontal: 'center', vertical: 'bottom', bottomPadding: 0 }, note: '贴底 + 居中' },
      { step: 5, kind: 'composeSpriteSheet', params: { columns: 3, rows: 4, padding: 0, powerOfTwo: false, outputFormat: 'png' }, note: 'columns=3 → 192×256 RMVA 成品；powerOfTwo 必须 false' }
    ],
    acceptance
  };
}

/** landing target 白名单与提交规则（静态事实，来自两周实测）。 */
export function landingTargets(): Record<string, unknown> {
  return {
    rule: 'canvas.landOutput 的 targetId 只能取 canvas.catalog 当前返回的白名单；不得自造字面量路径。',
    illegalTargets: ['.medot/verification', '.medot/**', '任何不在 canvas.catalog 白名单里的路径'],
    rmvaSheetTarget: 'RMProject/Graphics/Characters/$<name>.png',
    dollarPrefix: '$ 前缀 = 单角色 3 帧图集（RMVA 约定）；改名时不要丢 $。',
    submitRule: 'board.submit 的 outputs 路径必须以 RMProject/ 为前缀且文件真实落盘存在（先落盘再提交）。',
    checklist: [
      '先调 canvas.catalog 取 targetId 白名单，再 landOutput；不要猜。',
      '调试/验收产物放 .medot/verification 是合法的「验证产物」，但它不是 canvas.landOutput 的合法 target。',
      '落地前 walk_sheet.guard ok:true；落地后 core.image.inspect 目视复核（棋盘格背景看透明区）。',
      'board.submit 的 outputs 用 RMProject/Graphics/Characters/$<name>.png（真实存在）。'
    ]
  };
}
