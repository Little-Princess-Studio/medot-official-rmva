import { describe, expect, it } from 'vitest';
import RmvaChangeStateNode from './RmvaChangeStateNode';
import RmvaChangeSkillsNode from './RmvaChangeSkillsNode';
import RmvaNameInputNode from './RmvaNameInputNode';
import {
  RMVA_CHANGE_STATE_NODE_TYPE,
  RMVA_CHANGE_SKILLS_NODE_TYPE,
  RMVA_NAME_INPUT_NODE_TYPE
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

describe('RmvaChangeStateNode (Change State 313)', () => {
  it('declares metadata and renders actor/operation/state-id controls', () => {
    const plugin = RmvaChangeStateNode(sdkFor({}, RMVA_CHANGE_STATE_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_CHANGE_STATE_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Change State');

    const container = document.createElement('div');
    const params = { actorDesignation: 0, actorId: 1, operation: 0, dataId: 5 };
    RmvaChangeStateNode(sdkFor(params, RMVA_CHANGE_STATE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_STATE_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(2); // actor id + state id
    expect(container.querySelectorAll('select')).toHaveLength(1); // operation
    expect(container.textContent).toContain('State ID');
  });

  it('editing operation (Add->Remove) marks dirty', () => {
    const params: Record<string, unknown> = { actorDesignation: 0, actorId: 1, operation: 0, dataId: 5 };
    const container = document.createElement('div');
    RmvaChangeStateNode(sdkFor(params, RMVA_CHANGE_STATE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_STATE_NODE_TYPE,
      params
    });
    fireChange(container.querySelector('select'), 1);
    expect(params.operation).toBe(1);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing the actor id forces direct designation and marks dirty', () => {
    const params: Record<string, unknown> = { actorDesignation: 1, actorId: 0, operation: 0, dataId: 5 };
    const container = document.createElement('div');
    RmvaChangeStateNode(sdkFor(params, RMVA_CHANGE_STATE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_STATE_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[0], '2');
    expect(params.actorId).toBe(2);
    expect(params.actorDesignation).toBe(0);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips the four fields', () => {
    const result = RmvaChangeStateNode(sdkFor({}, RMVA_CHANGE_STATE_NODE_TYPE)).serialize({
      actorDesignation: 0,
      actorId: 3,
      operation: 1,
      dataId: 7
    });
    expect(result.params).toEqual({ actorDesignation: 0, actorId: 3, operation: 1, dataId: 7 });
  });
});

describe('RmvaChangeSkillsNode (Change Skills 318)', () => {
  it('declares metadata with Learn/Forget + Skill ID label', () => {
    const plugin = RmvaChangeSkillsNode(sdkFor({}, RMVA_CHANGE_SKILLS_NODE_TYPE));
    expect(plugin.metadata.name).toBe('Change Skills');

    const container = document.createElement('div');
    const params = { actorDesignation: 0, actorId: 1, operation: 0, dataId: 12 };
    RmvaChangeSkillsNode(sdkFor(params, RMVA_CHANGE_SKILLS_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_SKILLS_NODE_TYPE,
      params
    });
    expect(container.textContent).toContain('Skill ID');
    expect(container.textContent).toContain('Learn');
    expect(container.textContent).toContain('Forget');
  });

  it('editing the skill id marks dirty', () => {
    const params: Record<string, unknown> = { actorDesignation: 0, actorId: 1, operation: 0, dataId: 12 };
    const container = document.createElement('div');
    RmvaChangeSkillsNode(sdkFor(params, RMVA_CHANGE_SKILLS_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_CHANGE_SKILLS_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[1], '20');
    expect(params.dataId).toBe(20);
    expect(params.__rmvaDirty).toBe(true);
  });
});

describe('RmvaNameInputNode (Name Input 303)', () => {
  it('declares metadata and renders actor + max-chars inputs', () => {
    const plugin = RmvaNameInputNode(sdkFor({}, RMVA_NAME_INPUT_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_NAME_INPUT_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Name Input');

    const container = document.createElement('div');
    const params = { actorId: 1, maxChars: 8 };
    RmvaNameInputNode(sdkFor(params, RMVA_NAME_INPUT_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_NAME_INPUT_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(2);
  });

  it('editing max chars clamps to 1-16 and marks dirty', () => {
    const params: Record<string, unknown> = { actorId: 1, maxChars: 8 };
    const container = document.createElement('div');
    RmvaNameInputNode(sdkFor(params, RMVA_NAME_INPUT_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_NAME_INPUT_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[1], '99');
    expect(params.maxChars).toBe(16);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips actorId + maxChars', () => {
    const result = RmvaNameInputNode(sdkFor({}, RMVA_NAME_INPUT_NODE_TYPE)).serialize({ actorId: 2, maxChars: 6 });
    expect(result.params).toEqual({ actorId: 2, maxChars: 6 });
  });
});
