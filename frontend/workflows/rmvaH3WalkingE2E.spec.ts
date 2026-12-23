import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useAssetCanvasStore } from '@core/store/useAssetCanvasStore';
import { normalizeWalkingBboxBoxDirections } from '@core/assetLanding/walkingNormalizeTransform';
import type { PixelFrame } from '@core/assetGeneration/pixelTransformContracts';
import { registerBundledPlugins } from '@core/plugins/bundledPlugins';
import {
  insertRmvaH3WalkingE2EWorkflow,
  RMVA_H3_E2E_DEFAULT_PROMPTS,
  RMVA_H3_E2E_DEFAULTS,
  RMVA_H3_E2E_WORKFLOW_KIND
} from './rmvaH3WalkingE2E';

vi.mock('@core/services/sampleWalkingTemplate', () => ({
  loadSampleWalkingTemplate: vi.fn(async () => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))
}));

beforeAll(async () => {
  if (typeof URL.createObjectURL !== 'function') {
    vi.stubGlobal('URL', Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:mock-preview'),
      revokeObjectURL: vi.fn()
    }));
  }
  await registerBundledPlugins();
});

function makeSolidRectFrame(width: number, height: number, rect: { x: number; y: number; w: number; h: number }, rgba: [number, number, number, number]): PixelFrame {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = rect.y; y < rect.y + rect.h; y += 1) {
    for (let x = rect.x; x < rect.x + rect.w; x += 1) {
      const idx = (y * width + x) * 4;
      data[idx] = rgba[0];
      data[idx + 1] = rgba[1];
      data[idx + 2] = rgba[2];
      data[idx + 3] = rgba[3];
    }
  }
  return { width, height, data };
}

function measureAlphaBbox(frame: PixelFrame, threshold = 16): { x: number; y: number; w: number; h: number } {
  let minX = frame.width;
  let minY = frame.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < frame.height; y += 1) {
    for (let x = 0; x < frame.width; x += 1) {
      if ((frame.data[(y * frame.width + x) * 4 + 3] ?? 0) >= threshold) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

describe('rmva-walking-h3-e2e one-click workflow', () => {
  it('inserts complete H3 INT8 graph with prefilled editable prompts, auto-corner chromaKey, bboxBox walkingNormalize, 3x4 sheet, preview GIFs, and outputImage', async () => {
    setActivePinia(createPinia());
    const canvas = useAssetCanvasStore();
    const res = await insertRmvaH3WalkingE2EWorkflow({
      kind: RMVA_H3_E2E_WORKFLOW_KIND,
      position: { x: 100, y: 200 },
      scope: canvas
    });

    expect(res.status).toBe('inserted');

    const h3Nodes = canvas.nodes.filter((n) => n.kind === 'generation' && n.generation?.referenceMode === 'templateAppearance' && n.generation.pipeline === 'h3Walking');
    expect(h3Nodes).toHaveLength(3);
    for (const h3 of h3Nodes) {
      expect(h3.generation?.referenceMode === 'templateAppearance' ? h3.generation.h3Quantization : undefined).toBe('int8');
      expect(h3.promptBinding).toEqual({ portId: 'prompt', required: true });
      const promptEdge = canvas.edges.find((e) => e.target === h3.id && e.targetPortId === 'prompt');
      expect(promptEdge).toBeDefined();
      const promptNode = canvas.nodes.find((n) => n.id === promptEdge?.source);
      const text = promptNode?.variants[0]?.artifacts[0];
      expect(text?.kind).toBe('text');
      const decoded = text?.kind === 'text' ? new TextDecoder().decode(text.bytes) : '';
      expect(decoded.length).toBeGreaterThan(200);
    }

    const chromaNodes = canvas.nodes.filter((n) => n.kind === 'transform' && n.transform?.kind === 'chromaKey');
    expect(chromaNodes).toHaveLength(3);
    for (const c of chromaNodes) {
      expect(c.transform?.kind === 'chromaKey' ? c.transform.keyColor : '').not.toBe('#00ff00');
    }

    const normalize = canvas.nodes.find((n) => n.kind === 'transform' && n.transform?.kind === 'walkingNormalize');
    expect(normalize?.transform).toEqual({
      kind: 'walkingNormalize',
      ...RMVA_H3_E2E_DEFAULTS.walkingNormalize
    });

    const compose = canvas.nodes.find((n) => n.kind === 'transform' && n.transform?.kind === 'composeSpriteSheet');
    expect(compose?.transform).toMatchObject({ columns: 3, padding: 0, powerOfTwo: false });
    expect(canvas.edges.filter((e) => e.target === compose?.id)).toHaveLength(12);

    const gifs = canvas.nodes.filter((n) => n.kind === 'transform' && n.transform?.kind === 'gifCompose');
    expect(gifs).toHaveLength(4);

    const output = canvas.nodes.find((n) => n.kind === 'transform' && n.transform?.kind === 'outputImage');
    expect(output?.label).toBe('$character-4dir-walk.png');

    expect(RMVA_H3_E2E_DEFAULT_PROMPTS.down).toContain('DOWN direction');
    expect(RMVA_H3_E2E_DEFAULT_PROMPTS.left).toContain('SIDE VIEW LOCK');
    expect(RMVA_H3_E2E_DEFAULT_PROMPTS.up).toContain('BACK VIEW LOCK');
  });

  it('normalizes 384x512 keyed frames into 64x64 h=63 y=1 centered cells and mirrors RIGHT pixel-identically from LEFT', () => {
    const down0 = makeSolidRectFrame(384, 512, { x: 60, y: 70, w: 240, h: 360 }, [220, 120, 80, 255]);
    const left0 = makeSolidRectFrame(384, 512, { x: 100, y: 60, w: 200, h: 400 }, [80, 180, 220, 255]);
    for (let y = 60; y < 140; y += 1) {
      for (let x = 100; x < 140; x += 1) {
        const idx = (y * 384 + x) * 4;
        left0.data[idx] = 250;
        left0.data[idx + 1] = 20;
        left0.data[idx + 2] = 20;
        left0.data[idx + 3] = 255;
      }
    }
    const up0 = makeSolidRectFrame(384, 512, { x: 50, y: 64, w: 260, h: 380 }, [120, 220, 100, 255]);

    const result = normalizeWalkingBboxBoxDirections({
      down: [down0, down0, down0],
      left: [left0, left0, left0],
      up: [up0, up0, up0]
    });

    for (const dir of ['down', 'left', 'right', 'up'] as const) {
      for (const frame of result[dir]) {
        expect(frame.width).toBe(64);
        expect(frame.height).toBe(64);
        const box = measureAlphaBbox(frame, 16);
        expect(box.y).toBe(1);
        expect(box.h).toBe(63);
        const leftMargin = box.x;
        const rightMargin = 64 - (box.x + box.w);
        expect(Math.abs(leftMargin - rightMargin)).toBeLessThanOrEqual(1);
      }
    }

    for (let i = 0; i < 3; i += 1) {
      const l = result.left[i];
      const r = result.right[i];
      if (!l || !r) throw new Error('Missing left/right normalized frame');
      for (let y = 0; y < 64; y += 1) {
        for (let x = 0; x < 64; x += 1) {
          const li = (y * 64 + (63 - x)) * 4;
          const ri = (y * 64 + x) * 4;
          expect(r.data[ri]).toBe(l.data[li]);
          expect(r.data[ri + 1]).toBe(l.data[li + 1]);
          expect(r.data[ri + 2]).toBe(l.data[li + 2]);
          expect(r.data[ri + 3]).toBe(l.data[li + 3]);
        }
      }
    }
  });
});
