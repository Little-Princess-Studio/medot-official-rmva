import { describe, expect, it } from 'vitest';
import RmvaLabelNode from './RmvaLabelNode';
import RmvaJumpNode from './RmvaJumpNode';
import RmvaShakeNode from './RmvaShakeNode';
import {
  RMVA_LABEL_NODE_TYPE,
  RMVA_JUMP_NODE_TYPE,
  RMVA_SHAKE_NODE_TYPE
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

describe('RmvaLabelNode (Label 118)', () => {
  it('declares Label metadata with in/out ports', () => {
    const plugin = RmvaLabelNode(sdkFor({}, RMVA_LABEL_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_LABEL_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Label');
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual(['out']);
  });

  it('editing the name sets name and marks dirty', () => {
    const params: Record<string, unknown> = { name: 'old' };
    const container = document.createElement('div');
    RmvaLabelNode(sdkFor(params, RMVA_LABEL_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_LABEL_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), 'loop_top');
    expect(params.name).toBe('loop_top');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize reflects the name', () => {
    expect(RmvaLabelNode(sdkFor({}, RMVA_LABEL_NODE_TYPE)).serialize({ name: 'x' })).toEqual({
      opcode: RMVA_LABEL_NODE_TYPE,
      params: { name: 'x' }
    });
  });
});

describe('RmvaJumpNode (Jump to Label 119)', () => {
  it('declares Jump metadata', () => {
    const plugin = RmvaJumpNode(sdkFor({}, RMVA_JUMP_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_JUMP_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Jump to Label');
  });

  it('editing the target sets name and marks dirty', () => {
    const params: Record<string, unknown> = { name: '' };
    const container = document.createElement('div');
    RmvaJumpNode(sdkFor(params, RMVA_JUMP_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_JUMP_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), 'loop_top');
    expect(params.name).toBe('loop_top');
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaShakeNode (Shake Screen 225)', () => {
  it('declares Shake Screen metadata', () => {
    expect(RmvaShakeNode(sdkFor({}, RMVA_SHAKE_NODE_TYPE)).metadata.name).toBe('Shake Screen');
  });

  it('renders power/speed/duration inputs', () => {
    const container = document.createElement('div');
    const params = { power: 5, speed: 6, duration: 60 };
    RmvaShakeNode(sdkFor(params, RMVA_SHAKE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SHAKE_NODE_TYPE,
      params
    });
    const inputs = container.querySelectorAll('input');
    expect(inputs[0].value).toBe('5');
    expect(inputs[1].value).toBe('6');
    expect(inputs[2].value).toBe('60');
  });

  it('editing the power sets it and marks dirty', () => {
    const params: Record<string, unknown> = { power: 5, speed: 5, duration: 60 };
    const container = document.createElement('div');
    RmvaShakeNode(sdkFor(params, RMVA_SHAKE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_SHAKE_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '8');
    expect(params.power).toBe(8);
    expect(params.__rmvaDirty).toBe(true);
  });
});
