import type { TemplateCanvasWorkflowFactory } from '@core/plugins/types';
import type { TransformKind } from '@core/store/assetCanvasModel';
import type { TransformParamUpdate } from '@core/store/assetCanvasStoreTypes';

export const WALKING_CANONICAL_WORKFLOW_ID = 'rmva-walking-canonical';
export const WALKING_CANONICAL_WORKFLOW_KIND = 'walking-canonical';
export const WALKING_CANONICAL_PROJECT_TEMPLATE_ID = 'rmva';

export const WALKING_CANONICAL_DOC =
  'Canonical RMVA 4-direction walk-sheet post-processing pipeline (192x256 PNG, 3 columns x 4 rows, 64x64 cells). ' +
  'Row order: down, left, right, up. Column order: [stepA, neutral, stepB] for RMVA 1-2-3-2 playback. ' +
  'frameAdjust.cell is the OUTPUT canvas size (64x64) and frameAdjust.resize is the CONTENT scale size (68x68, offset -3,-3, sampling: lanczos). ' +
  'mirrorFrames (up-row middle frame only) MUST sit AFTER frameAdjust and BEFORE frameAlign.';

export interface WalkSheetCanonicalDefaults {
  readonly chromaKey: {
    readonly keyColor: string;
    readonly tolerance: number;
    readonly smoothness: number;
    readonly spill: number;
  };
  readonly frameAdjust: {
    readonly cell: { readonly width: number; readonly height: number };
    readonly resize: { readonly width: number; readonly height: number };
    readonly offset: { readonly x: number; readonly y: number };
    readonly sampling: 'nearest' | 'box' | 'area' | 'lanczos';
  };
  readonly mirrorFrames: {
    readonly axis: 'horizontal';
  };
  readonly frameAlign: {
    readonly horizontalAlign: 'center';
    readonly verticalAlign: 'bottom';
    readonly bottomPadding: number;
    readonly offsetX: number;
    readonly offsetY: number;
    readonly minAlpha: number;
  };
  readonly composeSpriteSheet: {
    readonly columns: number;
    readonly padding: number;
    readonly powerOfTwo: boolean;
  };
}

export const WALK_SHEET_CANONICAL_DEFAULTS: WalkSheetCanonicalDefaults = {
  chromaKey: { keyColor: '#00ff00', tolerance: 60, smoothness: 0, spill: 0 },
  frameAdjust: {
    cell: { width: 64, height: 64 },
    resize: { width: 68, height: 68 },
    offset: { x: -3, y: -3 },
    sampling: 'lanczos'
  },
  mirrorFrames: { axis: 'horizontal' },
  frameAlign: {
    horizontalAlign: 'center',
    verticalAlign: 'bottom',
    bottomPadding: 0,
    offsetX: 0,
    offsetY: 0,
    minAlpha: 128
  },
  composeSpriteSheet: {
    columns: 3,
    padding: 0,
    powerOfTwo: false
  }
};

export interface WalkSheetGateResult {
  readonly id: 'G1' | 'G2' | 'G3' | 'G4' | 'G5' | 'G6';
  readonly label: string;
  readonly status: 'pass' | 'fail' | 'skipped';
  readonly detail: string;
}

export interface WalkSheetMeasurementInput {
  readonly cellHeight?: number;
  readonly sheetWidth?: number;
  readonly sheetHeight?: number;
  readonly frames?: readonly {
    readonly row: string;
    readonly y?: number;
    readonly height: number;
    readonly bottom: number;
    readonly centerOffset: number;
  }[];
}

export function evaluateWalkSheetGates(input?: WalkSheetMeasurementInput): {
  readonly ok: boolean;
  readonly gates: readonly WalkSheetGateResult[];
  readonly warnings: readonly string[];
} {
  const gates: WalkSheetGateResult[] = [];
  const warnings: string[] = [];
  const frames = input?.frames;
  const cellHeight = input?.cellHeight ?? WALK_SHEET_CANONICAL_DEFAULTS.frameAdjust.cell.height;

  if (!frames || frames.length === 0) {
    gates.push(
      { id: 'G1', label: 'Per-frame height 60..64', status: 'skipped', detail: 'Run core.image.measure to inspect pixel heights.' },
      { id: 'G2', label: 'Height span <= 2px', status: 'skipped', detail: 'Run core.image.measure to inspect height consistency.' },
      { id: 'G3', label: 'Feet grounded (y + h == cellHeight)', status: 'skipped', detail: 'Run core.image.measure to verify bottom alignment.' },
      { id: 'G4', label: 'Horizontal center offset <= 2px', status: 'skipped', detail: 'Run core.image.measure to verify horizontal centering.' },
      { id: 'G6', label: 'Top headroom >= 1px (y >= 1)', status: 'skipped', detail: 'Run core.image.measure to verify no top-edge clipping.' }
    );
  } else {
    const heights = frames.map((f) => f.height);
    const g1Bad = frames.filter((f) => f.height < 60 || f.height > 64);
    gates.push({
      id: 'G1',
      label: 'Per-frame height 60..64',
      status: g1Bad.length === 0 ? 'pass' : 'fail',
      detail: g1Bad.length === 0
        ? `All ${frames.length} frames within 60..64px.`
        : `${g1Bad.length} frame(s) out of 60..64px range (${g1Bad.map((f) => `${f.row}:${f.height}`).join(', ')}).`
    });

    const span = Math.max(...heights) - Math.min(...heights);
    gates.push({
      id: 'G2',
      label: 'Height span <= 2px',
      status: span <= 2 ? 'pass' : 'fail',
      detail: `Height span is ${span}px (min=${Math.min(...heights)}, max=${Math.max(...heights)}).`
    });

    const g3Bad = frames.filter((f) => f.bottom !== cellHeight);
    gates.push({
      id: 'G3',
      label: 'Feet grounded (y + h == cellHeight)',
      status: g3Bad.length === 0 ? 'pass' : 'fail',
      detail: g3Bad.length === 0
        ? `All ${frames.length} frames grounded at y=${cellHeight}.`
        : `${g3Bad.length} frame(s) not grounded at ${cellHeight} (${g3Bad.map((f) => `${f.row}:${f.bottom}`).join(', ')}).`
    });

    const g4Bad = frames.filter((f) => Math.abs(f.centerOffset) > 2);
    gates.push({
      id: 'G4',
      label: 'Horizontal center offset <= 2px',
      status: g4Bad.length === 0 ? 'pass' : 'fail',
      detail: g4Bad.length === 0
        ? `All ${frames.length} frames within +/-2px of center.`
        : `${g4Bad.length} frame(s) exceed +/-2px center offset.`
    });

    const withTopY = frames.filter((f) => typeof f.y === 'number');
    if (withTopY.length === 0) {
      gates.push({ id: 'G6', label: 'Top headroom >= 1px (y >= 1)', status: 'skipped', detail: 'Frame top y coordinate not provided.' });
    } else {
      const zeroHeadroom = withTopY.filter((f) => (f.y ?? 1) < 1);
      if (zeroHeadroom.length > 0) {
        warnings.push(`G6 headroom warning: ${zeroHeadroom.length} frame(s) touch top edge y=0 (${zeroHeadroom.map((f) => f.row).join(', ')}); consider reducing resize slightly (e.g. 66x66) to avoid RMVA top clipping.`);
      }
      gates.push({
        id: 'G6',
        label: 'Top headroom >= 1px (y >= 1)',
        status: zeroHeadroom.length === 0 ? 'pass' : 'fail',
        detail: zeroHeadroom.length === 0
          ? 'All measured frames have >= 1px top headroom.'
          : `${zeroHeadroom.length} frame(s) touch y=0 (zero headroom).`
      });
    }
  }

  const expectedWidth = WALK_SHEET_CANONICAL_DEFAULTS.composeSpriteSheet.columns * cellHeight;
  const expectedHeight = 4 * cellHeight;
  if (typeof input?.sheetWidth === 'number' && typeof input?.sheetHeight === 'number') {
    const okSize = input.sheetWidth === expectedWidth && input.sheetHeight === expectedHeight;
    gates.push({
      id: 'G5',
      label: `Sheet size ${expectedWidth}x${expectedHeight}`,
      status: okSize ? 'pass' : 'fail',
      detail: `Measured ${input.sheetWidth}x${input.sheetHeight} (expected ${expectedWidth}x${expectedHeight}).`
    });
  } else {
    gates.push({
      id: 'G5',
      label: `Sheet size ${expectedWidth}x${expectedHeight}`,
      status: 'skipped',
      detail: 'Sheet dimensions not provided.'
    });
  }

  for (const g of gates) {
    if (g.status === 'fail') warnings.push(`${g.id} ${g.label}: ${g.detail}`);
  }
  return {
    ok: gates.every((g) => g.status !== 'fail'),
    gates,
    warnings
  };
}

export const insertCanonicalWalkingWorkflow: TemplateCanvasWorkflowFactory = ({ kind, position, scope }) => {
  if (kind !== WALKING_CANONICAL_WORKFLOW_KIND || scope === undefined) {
    return { status: 'refused', reason: scope === undefined ? 'missing_graph' : 'unsupported_kind' };
  }

  const at = (x: number, y: number) => ({ x: position.x + x, y: position.y + y });
  const addTransform = (
    transformKind: TransformKind,
    label: string,
    x: number,
    y: number,
    params?: TransformParamUpdate
  ): string => {
    const node = scope.addTransformNode(transformKind, label, at(x, y));
    node.labelIsDefault = false;
    if (params !== undefined) scope.setTransformParams(node.id, params);
    return node.id;
  };

  const d = WALK_SHEET_CANONICAL_DEFAULTS;
  const matteId = addTransform('chromaKey', 'Chroma Key (#00ff00, tol 60)', 0, 0, {
    keyColor: d.chromaKey.keyColor,
    tolerance: d.chromaKey.tolerance,
    smoothness: d.chromaKey.smoothness,
    spill: d.chromaKey.spill
  });

  const adjustId = addTransform('frameAdjust', 'Frame Adjust (cell 64x64, resize 68x68, lanczos)', 320, 0, {
    cell: { ...d.frameAdjust.cell },
    resize: { ...d.frameAdjust.resize },
    offset: { ...d.frameAdjust.offset },
    sampling: d.frameAdjust.sampling
  });
  scope.connect(matteId, adjustId);

  const mirrorId = addTransform('mirrorFrames', 'Mirror Up Middle Frame (horizontal)', 640, 0, {
    axis: d.mirrorFrames.axis
  });
  scope.connect(adjustId, mirrorId, { sourcePortId: 'output', targetPortId: 'frames' });

  const alignId = addTransform('frameAlign', 'Frame Align (center/bottom, pad 0)', 960, 0, {
    horizontalAlign: d.frameAlign.horizontalAlign,
    verticalAlign: d.frameAlign.verticalAlign,
    bottomPadding: d.frameAlign.bottomPadding,
    offsetX: d.frameAlign.offsetX,
    offsetY: d.frameAlign.offsetY,
    minAlpha: d.frameAlign.minAlpha
  });
  scope.connect(mirrorId, alignId, { sourcePortId: 'output', targetPortId: 'input' });

  const composeId = addTransform('composeSpriteSheet', 'Compose 3x4 Sheet (192x256)', 1280, 0, {
    columns: d.composeSpriteSheet.columns,
    padding: d.composeSpriteSheet.padding,
    powerOfTwo: d.composeSpriteSheet.powerOfTwo
  });
  scope.connect(alignId, composeId, { sourcePortId: 'output', targetPortId: 'input' });

  const outputId = addTransform('outputImage', '$character-4dir.png', 1600, 0);
  scope.connect(composeId, outputId, { sourcePortId: 'output', targetPortId: 'input', artifactSlotKeys: ['primary'] });

  return { status: 'inserted', nodeId: matteId };
};
