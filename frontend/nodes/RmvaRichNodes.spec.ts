import { describe, expect, it } from 'vitest';
import RmvaTextNode from './RmvaTextNode';
import RmvaCommentNode from './RmvaCommentNode';
import RmvaShopNode from './RmvaShopNode';
import RmvaScriptNode from './RmvaScriptNode';
import {
  RMVA_TEXT_NODE_TYPE,
  RMVA_COMMENT_NODE_TYPE,
  RMVA_SHOP_NODE_TYPE,
  RMVA_SCRIPT_NODE_TYPE
} from '../database/eventCoalesce';
import { MedotEditorImpl } from '@core/plugins/core/MedotEditorSDK';
import type { NodeContext } from '@core/plugins/types/sdk';

function sdkFor(params: Record<string, unknown>, type = RMVA_TEXT_NODE_TYPE) {
  const context: NodeContext = { id: 'n1', type, params };
  return new MedotEditorImpl(context, {
    onRefresh: () => undefined,
    onParamUpdate: (key, value) => {
      params[key] = value;
    }
  });
}

function fireInput(el: Element | null, value: string): void {
  if (!(el instanceof HTMLTextAreaElement)) throw new Error('expected a textarea');
  el.value = value;
  el.dispatchEvent(new Event('input'));
}

describe('RmvaTextNode (Show Text 101)', () => {
  it('declares in/out ports and the Show Text metadata', () => {
    const plugin = RmvaTextNode(sdkFor({}));
    expect(plugin.metadata.type).toBe(RMVA_TEXT_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Show Text');
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out']);
  });

  it('renders the message text in a textarea', () => {
    const container = document.createElement('div');
    RmvaTextNode(sdkFor({ text: 'Hello\nWorld', position: 2 })).render(container, {
      id: 'n1',
      type: RMVA_TEXT_NODE_TYPE,
      params: { text: 'Hello\nWorld', position: 2 }
    });
    const textarea = container.querySelector('textarea');
    expect(textarea?.value).toBe('Hello\nWorld');
  });

  it('editing the textarea sets text and marks the node dirty', () => {
    const params: Record<string, unknown> = { text: 'old', position: 2 };
    const container = document.createElement('div');
    RmvaTextNode(sdkFor(params)).render(container, { id: 'n1', type: RMVA_TEXT_NODE_TYPE, params });

    fireInput(container.querySelector('textarea'), 'new text');
    expect(params.text).toBe('new text');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize reflects the editable fields', () => {
    const result = RmvaTextNode(sdkFor({})).serialize({ text: 'hi', position: 1 });
    expect(result).toEqual({ opcode: RMVA_TEXT_NODE_TYPE, params: { text: 'hi', position: 1 } });
  });
});

describe('RmvaCommentNode (Comment 108)', () => {
  it('declares Comment metadata with in/out ports', () => {
    const plugin = RmvaCommentNode(sdkFor({}));
    expect(plugin.metadata.type).toBe(RMVA_COMMENT_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Comment');
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out']);
  });

  it('editing marks the node dirty and stores the text', () => {
    const params: Record<string, unknown> = { text: 'note' };
    const container = document.createElement('div');
    RmvaCommentNode(sdkFor(params)).render(container, { id: 'n1', type: RMVA_COMMENT_NODE_TYPE, params });

    fireInput(container.querySelector('textarea'), 'edited note');
    expect(params.text).toBe('edited note');
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaShopNode (Shop Processing 302 + 605)', () => {
  it('declares Shop Processing metadata with in/out ports', () => {
    const plugin = RmvaShopNode(sdkFor({}, RMVA_SHOP_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_SHOP_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Shop Processing');
    expect(plugin.metadata.inputs?.map((port) => port.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((port) => port.id)).toEqual(['out']);
  });

  it('editing a good price updates the whole goods array and marks dirty', () => {
    const params: Record<string, unknown> = {
      goods: [{ goodsType: 0, itemId: 4, priceType: 1, price: 125 }],
      purchaseOnly: false
    };
    const container = document.createElement('div');
    RmvaShopNode(sdkFor(params, RMVA_SHOP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SHOP_NODE_TYPE,
      params
    });

    const inputs = container.querySelectorAll('input');
    if (!(inputs[1] instanceof HTMLInputElement)) throw new Error('expected a price input');
    inputs[1].value = '250';
    inputs[1].dispatchEvent(new Event('input'));

    expect(params.goods).toEqual([{ goodsType: 0, itemId: 4, priceType: 1, price: 250 }]);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaScriptNode (Script 355/655)', () => {
  it('declares embedded-Ruby Script metadata with in/out ports', () => {
    const plugin = RmvaScriptNode(sdkFor({}, RMVA_SCRIPT_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_SCRIPT_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Script');
    expect(plugin.metadata.description).toContain('355/655');
    expect(plugin.metadata.inputs?.map((port) => port.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((port) => port.id)).toEqual(['out']);
  });

  it('editing the script textarea stores multi-line text and marks dirty', () => {
    const params: Record<string, unknown> = { text: 'old script' };
    const container = document.createElement('div');
    RmvaScriptNode(sdkFor(params, RMVA_SCRIPT_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SCRIPT_NODE_TYPE,
      params
    });

    fireInput(container.querySelector('textarea'), 'line one\nline two');
    expect(params.text).toBe('line one\nline two');
    expect(params.__rmvaDirty).toBe(true);
  });
});
