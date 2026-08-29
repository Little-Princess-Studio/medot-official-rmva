import { describe, expect, it } from 'vitest';
import RmvaShowPictureNode from './RmvaShowPictureNode';
import RmvaRotatePictureNode from './RmvaRotatePictureNode';
import RmvaErasePictureNode from './RmvaErasePictureNode';
import RmvaFadeoutBgmNode from './RmvaFadeoutBgmNode';
import RmvaFadeoutBgsNode from './RmvaFadeoutBgsNode';
import {
  RMVA_SHOW_PICTURE_NODE_TYPE,
  RMVA_ROTATE_PICTURE_NODE_TYPE,
  RMVA_ERASE_PICTURE_NODE_TYPE,
  RMVA_FADEOUT_BGM_NODE_TYPE,
  RMVA_FADEOUT_BGS_NODE_TYPE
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

describe('RmvaShowPictureNode (Show Picture 231)', () => {
  it('declares metadata and renders the full field set', () => {
    const plugin = RmvaShowPictureNode(sdkFor({}, RMVA_SHOW_PICTURE_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_SHOW_PICTURE_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Show Picture');

    const container = document.createElement('div');
    const params = { pictureId: 1, name: 'Title', origin: 0, designation: 0, x: 100, y: 200, zoomX: 100, zoomY: 100, opacity: 255, blend: 0 };
    RmvaShowPictureNode(sdkFor(params, RMVA_SHOW_PICTURE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SHOW_PICTURE_NODE_TYPE,
      params
    });
    // id, name, x, y, zoomX, zoomY, opacity = 7 inputs; origin, position, blend = 3 selects.
    expect(container.querySelectorAll('input')).toHaveLength(7);
    expect(container.querySelectorAll('select')).toHaveLength(3);
  });

  it('editing the image name marks dirty', () => {
    const params: Record<string, unknown> = { pictureId: 1, name: 'Title', origin: 0, designation: 0, x: 0, y: 0, zoomX: 100, zoomY: 100, opacity: 255, blend: 0 };
    const container = document.createElement('div');
    RmvaShowPictureNode(sdkFor(params, RMVA_SHOW_PICTURE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SHOW_PICTURE_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[1], 'NewImage');
    expect(params.name).toBe('NewImage');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips all ten fields', () => {
    const result = RmvaShowPictureNode(sdkFor({}, RMVA_SHOW_PICTURE_NODE_TYPE)).serialize({
      pictureId: 2, name: 'Bg', origin: 1, designation: 1, x: 7, y: 8, zoomX: 50, zoomY: 50, opacity: 128, blend: 1
    });
    expect(result.params).toEqual({ pictureId: 2, name: 'Bg', origin: 1, designation: 1, x: 7, y: 8, zoomX: 50, zoomY: 50, opacity: 128, blend: 1 });
  });
});

describe('RmvaRotatePictureNode (Rotate Picture 233)', () => {
  it('renders id + speed and edits mark dirty', () => {
    const params: Record<string, unknown> = { pictureId: 1, speed: 5 };
    const container = document.createElement('div');
    RmvaRotatePictureNode(sdkFor(params, RMVA_ROTATE_PICTURE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_ROTATE_PICTURE_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(2);
    fireInput(container.querySelectorAll('input')[1], '-3');
    expect(params.speed).toBe(-3);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaErasePictureNode (Erase Picture 235)', () => {
  it('renders id and edits mark dirty', () => {
    const params: Record<string, unknown> = { pictureId: 2 };
    const container = document.createElement('div');
    RmvaErasePictureNode(sdkFor(params, RMVA_ERASE_PICTURE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_ERASE_PICTURE_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '4');
    expect(params.pictureId).toBe(4);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('Audio fade nodes (Fadeout BGM 242 / BGS 246)', () => {
  it('BGM node renders seconds and clamps negatives to 0', () => {
    const params: Record<string, unknown> = { seconds: 10 };
    const container = document.createElement('div');
    RmvaFadeoutBgmNode(sdkFor(params, RMVA_FADEOUT_BGM_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_FADEOUT_BGM_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '-5');
    expect(params.seconds).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('BGS node declares its own metadata + serialize', () => {
    const plugin = RmvaFadeoutBgsNode(sdkFor({}, RMVA_FADEOUT_BGS_NODE_TYPE));
    expect(plugin.metadata.name).toBe('Fadeout BGS');
    expect(plugin.serialize({ seconds: 3 }).params).toEqual({ seconds: 3 });
  });
});
