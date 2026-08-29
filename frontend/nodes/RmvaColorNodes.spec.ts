import { describe, expect, it } from 'vitest';
import RmvaTintScreenNode from './RmvaTintScreenNode';
import RmvaFlashScreenNode from './RmvaFlashScreenNode';
import RmvaTintPictureNode from './RmvaTintPictureNode';
import {
  RMVA_TINT_SCREEN_NODE_TYPE,
  RMVA_FLASH_SCREEN_NODE_TYPE,
  RMVA_TINT_PICTURE_NODE_TYPE
} from '../database/eventCoalesce';
import { MedotEditorImpl } from '@core/plugins/core/MedotEditorSDK';
import type { NodeContext } from '@core/plugins/types/sdk';

function sdkFor(params: Record<string, unknown>, type: string) {
  const context: NodeContext = { id: 'n1', type, params };
  return new MedotEditorImpl(context, {
    onRefresh: () => undefined,
    onParamUpdate: (key, value) => {
      params[key] = value;
    }
  });
}

function fireInput(el: Element | null, value: string): void {
  if (!(el instanceof HTMLInputElement)) throw new Error('expected an input');
  el.value = value;
  el.dispatchEvent(new Event('input'));
}

function fireChange(el: Element | null, optionIndex: number): void {
  if (!(el instanceof HTMLSelectElement)) throw new Error('expected a select');
  el.value = String(optionIndex);
  el.dispatchEvent(new Event('change'));
}

const tone = { __class: 'Tone', __id: 42, ivars: { '@red': -68, '@green': -68, '@blue': 0, '@gray': 68 } };

describe('RmvaTintScreenNode (Tint Screen 223)', () => {
  it('declares metadata and renders duration + wait (no color inputs)', () => {
    const plugin = RmvaTintScreenNode(sdkFor({}, RMVA_TINT_SCREEN_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_TINT_SCREEN_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Tint Screen');

    const container = document.createElement('div');
    const params = { __rmvaColorObject: tone, duration: 60, wait: true };
    RmvaTintScreenNode(sdkFor(params, RMVA_TINT_SCREEN_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_TINT_SCREEN_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(1); // duration only
    expect(container.querySelectorAll('select')).toHaveLength(1); // wait
    expect(container.textContent).toContain('R -68'); // preserved tone described
  });

  it('editing duration marks dirty without touching the color object', () => {
    const params: Record<string, unknown> = { __rmvaColorObject: tone, duration: 60, wait: true };
    const container = document.createElement('div');
    RmvaTintScreenNode(sdkFor(params, RMVA_TINT_SCREEN_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_TINT_SCREEN_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '120');
    expect(params.duration).toBe(120);
    expect(params.__rmvaColorObject).toBe(tone);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing wait marks dirty', () => {
    const params: Record<string, unknown> = { __rmvaColorObject: tone, duration: 60, wait: true };
    const container = document.createElement('div');
    RmvaTintScreenNode(sdkFor(params, RMVA_TINT_SCREEN_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_TINT_SCREEN_NODE_TYPE,
      params
    });
    fireChange(container.querySelector('select'), 0); // No
    expect(params.wait).toBe(false);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize exposes only duration + wait (color stays in coalescer)', () => {
    const result = RmvaTintScreenNode(sdkFor({}, RMVA_TINT_SCREEN_NODE_TYPE)).serialize({ duration: 45, wait: false });
    expect(result.params).toEqual({ duration: 45, wait: false });
  });
});

describe('RmvaFlashScreenNode (Flash Screen 224)', () => {
  it('declares its own metadata + serialize', () => {
    const plugin = RmvaFlashScreenNode(sdkFor({}, RMVA_FLASH_SCREEN_NODE_TYPE));
    expect(plugin.metadata.name).toBe('Flash Screen');
    expect(plugin.serialize({ duration: 30, wait: true }).params).toEqual({ duration: 30, wait: true });
  });
});

describe('RmvaTintPictureNode (Tint Picture 234)', () => {
  it('renders pictureId + duration + wait, preserving the tone', () => {
    const params: Record<string, unknown> = { pictureId: 3, __rmvaColorObject: tone, duration: 60, wait: true };
    const container = document.createElement('div');
    RmvaTintPictureNode(sdkFor(params, RMVA_TINT_PICTURE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_TINT_PICTURE_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(2); // pictureId + duration
    expect(container.querySelectorAll('select')).toHaveLength(1); // wait

    fireInput(container.querySelectorAll('input')[0], '7');
    expect(params.pictureId).toBe(7);
    expect(params.__rmvaColorObject).toBe(tone);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize exposes pictureId + duration + wait', () => {
    const result = RmvaTintPictureNode(sdkFor({}, RMVA_TINT_PICTURE_NODE_TYPE)).serialize({ pictureId: 2, duration: 30, wait: false });
    expect(result.params).toEqual({ pictureId: 2, duration: 30, wait: false });
  });
});
