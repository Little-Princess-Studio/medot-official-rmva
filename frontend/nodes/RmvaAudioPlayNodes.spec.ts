import { describe, expect, it } from 'vitest';
import RmvaPlayBgmNode from './RmvaPlayBgmNode';
import RmvaPlayBgsNode from './RmvaPlayBgsNode';
import RmvaPlayMeNode from './RmvaPlayMeNode';
import RmvaPlaySeNode from './RmvaPlaySeNode';
import {
  RMVA_PLAY_BGM_NODE_TYPE,
  RMVA_PLAY_BGS_NODE_TYPE,
  RMVA_PLAY_ME_NODE_TYPE,
  RMVA_PLAY_SE_NODE_TYPE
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

describe('RmvaPlayBgmNode (Play BGM 241)', () => {
  it('declares metadata and renders name/volume/pitch', () => {
    const plugin = RmvaPlayBgmNode(sdkFor({}, RMVA_PLAY_BGM_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_PLAY_BGM_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Play BGM');

    const container = document.createElement('div');
    const params = { name: 'Theme', volume: 90, pitch: 100 };
    RmvaPlayBgmNode(sdkFor(params, RMVA_PLAY_BGM_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_PLAY_BGM_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(3);
  });

  it('editing the track name marks dirty', () => {
    const params: Record<string, unknown> = { name: 'Theme', volume: 90, pitch: 100 };
    const container = document.createElement('div');
    RmvaPlayBgmNode(sdkFor(params, RMVA_PLAY_BGM_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_PLAY_BGM_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[0], 'Battle');
    expect(params.name).toBe('Battle');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing volume marks dirty', () => {
    const params: Record<string, unknown> = { name: 'Theme', volume: 90, pitch: 100 };
    const container = document.createElement('div');
    RmvaPlayBgmNode(sdkFor(params, RMVA_PLAY_BGM_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_PLAY_BGM_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[1], '70');
    expect(params.volume).toBe(70);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips name/volume/pitch', () => {
    const result = RmvaPlayBgmNode(sdkFor({}, RMVA_PLAY_BGM_NODE_TYPE)).serialize({ name: 'Field', volume: 80, pitch: 110 });
    expect(result.params).toEqual({ name: 'Field', volume: 80, pitch: 110 });
  });
});

describe('Audio play siblings (245 BGS / 249 ME / 250 SE)', () => {
  it('each declares its own metadata', () => {
    expect(RmvaPlayBgsNode(sdkFor({}, RMVA_PLAY_BGS_NODE_TYPE)).metadata.name).toBe('Play BGS');
    expect(RmvaPlayMeNode(sdkFor({}, RMVA_PLAY_ME_NODE_TYPE)).metadata.name).toBe('Play ME');
    expect(RmvaPlaySeNode(sdkFor({}, RMVA_PLAY_SE_NODE_TYPE)).metadata.name).toBe('Play SE');
  });

  it('SE node serialize works', () => {
    expect(RmvaPlaySeNode(sdkFor({}, RMVA_PLAY_SE_NODE_TYPE)).serialize({ name: 'Cursor', volume: 80, pitch: 100 }).params)
      .toEqual({ name: 'Cursor', volume: 80, pitch: 100 });
  });
});
