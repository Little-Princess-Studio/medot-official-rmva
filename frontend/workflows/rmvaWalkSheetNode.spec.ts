import { describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useAssetCanvasStore } from '@core/store/useAssetCanvasStore';
import {
  evaluateWalkSheetGates,
  insertCanonicalWalkingWorkflow,
  WALK_SHEET_CANONICAL_DEFAULTS,
  WALKING_CANONICAL_WORKFLOW_KIND
} from './rmvaWalkSheetNode';

describe('rmvaWalkSheetNode', () => {
  it('inserts the 6-node canonical chain with exact defaults and mirrorFrames between frameAdjust and frameAlign', () => {
    setActivePinia(createPinia());
    const canvas = useAssetCanvasStore();
    const scope = canvas.scope([]);
    expect(scope).toBeDefined();

    const result = insertCanonicalWalkingWorkflow({
      kind: WALKING_CANONICAL_WORKFLOW_KIND,
      projectTemplateId: 'rmva',
      position: { x: 100, y: 100 },
      scope
    });
    expect(result.status).toBe('inserted');
    expect(canvas.nodes).toHaveLength(6);
    expect(canvas.edges).toHaveLength(5);

    const kinds = canvas.nodes.map((n) => n.transform?.kind);
    expect(kinds).toEqual([
      'chromaKey',
      'frameAdjust',
      'mirrorFrames',
      'frameAlign',
      'composeSpriteSheet',
      'outputImage'
    ]);

    const chroma = canvas.nodes[0]?.transform;
    const adjust = canvas.nodes[1]?.transform;
    const align = canvas.nodes[3]?.transform;
    const compose = canvas.nodes[4]?.transform;

    expect(chroma).toMatchObject(WALK_SHEET_CANONICAL_DEFAULTS.chromaKey);
    expect(adjust).toMatchObject({
      kind: 'frameAdjust',
      cell: { width: 64, height: 64 },
      resize: { width: 68, height: 68 },
      offset: { x: -3, y: -3 },
      sampling: 'lanczos'
    });
    expect(align).toMatchObject(WALK_SHEET_CANONICAL_DEFAULTS.frameAlign);
    expect(compose).toMatchObject(WALK_SHEET_CANONICAL_DEFAULTS.composeSpriteSheet);
  });

  it('marks unmeasured pixel gates as skipped rather than pass, and flags headroom y=0 warnings', () => {
    const empty = evaluateWalkSheetGates();
    expect(empty.ok).toBe(true);
    expect(empty.gates.every((g) => g.status === 'skipped')).toBe(true);

    const measured = evaluateWalkSheetGates({
      cellHeight: 64,
      sheetWidth: 192,
      sheetHeight: 256,
      frames: [
        { row: 'down:0', y: 3, height: 61, bottom: 64, centerOffset: 0 },
        { row: 'down:1', y: 0, height: 64, bottom: 64, centerOffset: 1 }
      ]
    });
    expect(measured.ok).toBe(false);
    expect(measured.gates.find((g) => g.id === 'G5')?.status).toBe('pass');
    expect(measured.gates.find((g) => g.id === 'G6')?.status).toBe('fail');
    expect(measured.warnings.some((w) => w.includes('G6 headroom warning'))).toBe(true);
  });
});
