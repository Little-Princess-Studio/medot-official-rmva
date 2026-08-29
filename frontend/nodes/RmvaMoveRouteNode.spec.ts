import { describe, expect, it } from 'vitest';
import RmvaMoveRouteNode from './RmvaMoveRouteNode';
import { RMVA_MOVE_ROUTE_NODE_TYPE } from '../database/eventCoalesce';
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

const routeObject = {
  __class: 'RPG::MoveRoute',
  __id: 88,
  ivars: {
    '@repeat': false,
    '@skippable': true,
    '@wait': true,
    '@list': { __class: 'Array', __id: 89, items: [
      { __class: 'RPG::MoveCommand', __id: 90, ivars: { '@code': 1 } },
      { __class: 'RPG::MoveCommand', __id: 91, ivars: { '@code': 0 } }
    ] }
  }
};

describe('RmvaMoveRouteNode (Set Move Route 205)', () => {
  it('declares metadata and renders charId + three flag selects (no list editor)', () => {
    const plugin = RmvaMoveRouteNode(sdkFor({}, RMVA_MOVE_ROUTE_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_MOVE_ROUTE_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Set Move Route');

    const container = document.createElement('div');
    const params = { __rmvaRouteObject: routeObject, charId: 3, repeat: false, skippable: true, wait: true };
    RmvaMoveRouteNode(sdkFor(params, RMVA_MOVE_ROUTE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_MOVE_ROUTE_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('input')).toHaveLength(1); // charId only
    expect(container.querySelectorAll('select')).toHaveLength(3); // repeat, skippable, wait
    // The preserved move-command count is surfaced.
    expect(container.textContent).toContain('Move commands (preserved): 2');
  });

  it('editing charId marks dirty without touching the route object', () => {
    const params: Record<string, unknown> = { __rmvaRouteObject: routeObject, charId: 3, repeat: false, skippable: true, wait: true };
    const container = document.createElement('div');
    RmvaMoveRouteNode(sdkFor(params, RMVA_MOVE_ROUTE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_MOVE_ROUTE_NODE_TYPE,
      params
    });
    fireInput(container.querySelector('input'), '-1');
    expect(params.charId).toBe(-1);
    expect(params.__rmvaRouteObject).toBe(routeObject);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('editing the repeat flag marks dirty', () => {
    const params: Record<string, unknown> = { __rmvaRouteObject: routeObject, charId: 3, repeat: false, skippable: true, wait: true };
    const container = document.createElement('div');
    RmvaMoveRouteNode(sdkFor(params, RMVA_MOVE_ROUTE_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_MOVE_ROUTE_NODE_TYPE,
      params
    });
    fireChange(container.querySelectorAll('select')[0], 1); // repeat -> Yes
    expect(params.repeat).toBe(true);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize exposes only charId + the three flags (list stays in coalescer)', () => {
    const result = RmvaMoveRouteNode(sdkFor({}, RMVA_MOVE_ROUTE_NODE_TYPE)).serialize({
      charId: 2,
      repeat: true,
      skippable: false,
      wait: true
    });
    expect(result.params).toEqual({ charId: 2, repeat: true, skippable: false, wait: true });
  });
});
