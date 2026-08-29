import { describe, expect, it } from 'vitest';
import RmvaWeatherNode from './RmvaWeatherNode';
import RmvaParallaxNode from './RmvaParallaxNode';
import RmvaMovePictureNode from './RmvaMovePictureNode';
import {
  RMVA_WEATHER_NODE_TYPE,
  RMVA_PARALLAX_NODE_TYPE,
  RMVA_MOVE_PICTURE_NODE_TYPE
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

function fireChange(el: Element | null, value: string): void {
  if (!(el instanceof HTMLSelectElement)) throw new Error('expected a select');
  el.value = value;
  el.dispatchEvent(new Event('change'));
}

describe('RmvaWeatherNode (Set Weather 236)', () => {
  it('declares metadata and renders type/power/duration/wait', () => {
    const plugin = RmvaWeatherNode(sdkFor({}, RMVA_WEATHER_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_WEATHER_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Set Weather');

    const container = document.createElement('div');
    const params = { weatherType: 'rain', power: 5, duration: 60, wait: true };
    RmvaWeatherNode(sdkFor(params, RMVA_WEATHER_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_WEATHER_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(2); // power + duration
    expect(container.querySelectorAll('select')).toHaveLength(2); // type + wait
  });

  it('editing the weather type marks dirty', () => {
    const params: Record<string, unknown> = { weatherType: 'rain', power: 5, duration: 60, wait: true };
    const container = document.createElement('div');
    RmvaWeatherNode(sdkFor(params, RMVA_WEATHER_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_WEATHER_NODE_TYPE,
      params
    });
    fireChange(container.querySelectorAll('select')[0], '3'); // TYPE_OPTIONS[3] = snow
    expect(params.weatherType).toBe('snow');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips type/power/duration/wait', () => {
    const result = RmvaWeatherNode(sdkFor({}, RMVA_WEATHER_NODE_TYPE)).serialize({ weatherType: 'storm', power: 8, duration: 90, wait: false });
    expect(result.params).toEqual({ weatherType: 'storm', power: 8, duration: 90, wait: false });
  });
});

describe('RmvaParallaxNode (Change Parallax 284)', () => {
  it('renders name + loop flags + scroll speeds', () => {
    const params: Record<string, unknown> = { name: 'BlueSky', loopX: true, loopY: false, scrollX: 2, scrollY: 0 };
    const container = document.createElement('div');
    RmvaParallaxNode(sdkFor(params, RMVA_PARALLAX_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_PARALLAX_NODE_TYPE,
      params
    });
    // name + scrollX + scrollY = 3 inputs; loopX + loopY = 2 selects.
    expect(container.querySelectorAll('input')).toHaveLength(3);
    expect(container.querySelectorAll('select')).toHaveLength(2);
  });

  it('editing the image name marks dirty', () => {
    const params: Record<string, unknown> = { name: 'BlueSky', loopX: true, loopY: false, scrollX: 2, scrollY: 0 };
    const container = document.createElement('div');
    RmvaParallaxNode(sdkFor(params, RMVA_PARALLAX_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_PARALLAX_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[0], 'Cloud');
    expect(params.name).toBe('Cloud');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips all five fields', () => {
    const result = RmvaParallaxNode(sdkFor({}, RMVA_PARALLAX_NODE_TYPE)).serialize({ name: 'Cloud', loopX: false, loopY: true, scrollX: 1, scrollY: 3 });
    expect(result.params).toEqual({ name: 'Cloud', loopX: false, loopY: true, scrollX: 1, scrollY: 3 });
  });
});

describe('RmvaMovePictureNode (Move Picture 232)', () => {
  it('renders the full field set including duration + wait', () => {
    const plugin = RmvaMovePictureNode(sdkFor({}, RMVA_MOVE_PICTURE_NODE_TYPE));
    expect(plugin.metadata.name).toBe('Move Picture');

    const container = document.createElement('div');
    const params = { pictureId: 1, origin: 0, designation: 0, x: 100, y: 200, zoomX: 100, zoomY: 100, opacity: 255, blend: 0, duration: 30, wait: true };
    RmvaMovePictureNode(sdkFor(params, RMVA_MOVE_PICTURE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_MOVE_PICTURE_NODE_TYPE,
      params
    });
    // id, x, y, zoomX, zoomY, opacity, duration = 7 inputs; origin, position, blend, wait = 4 selects.
    expect(container.querySelectorAll('input')).toHaveLength(7);
    expect(container.querySelectorAll('select')).toHaveLength(4);
  });

  it('editing duration marks dirty', () => {
    const params: Record<string, unknown> = { pictureId: 1, origin: 0, designation: 0, x: 0, y: 0, zoomX: 100, zoomY: 100, opacity: 255, blend: 0, duration: 30, wait: true };
    const container = document.createElement('div');
    RmvaMovePictureNode(sdkFor(params, RMVA_MOVE_PICTURE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_MOVE_PICTURE_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[6], '90');
    expect(params.duration).toBe(90);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips the editable fields (reserved stays in coalescer)', () => {
    const result = RmvaMovePictureNode(sdkFor({}, RMVA_MOVE_PICTURE_NODE_TYPE)).serialize({
      pictureId: 2, origin: 1, designation: 1, x: 7, y: 8, zoomX: 50, zoomY: 50, opacity: 128, blend: 1, duration: 45, wait: false
    });
    expect(result.params).toEqual({ pictureId: 2, origin: 1, designation: 1, x: 7, y: 8, zoomX: 50, zoomY: 50, opacity: 128, blend: 1, duration: 45, wait: false });
  });
});
