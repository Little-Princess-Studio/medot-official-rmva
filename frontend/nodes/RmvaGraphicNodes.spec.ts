import { describe, expect, it } from 'vitest';
import RmvaActorGraphicNode from './RmvaActorGraphicNode';
import RmvaVehicleGraphicNode from './RmvaVehicleGraphicNode';
import {
  RMVA_ACTOR_GRAPHIC_NODE_TYPE,
  RMVA_VEHICLE_GRAPHIC_NODE_TYPE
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

describe('RmvaActorGraphicNode (Change Actor Graphic 322)', () => {
  it('declares metadata and renders actor/character/face fields', () => {
    const plugin = RmvaActorGraphicNode(sdkFor({}, RMVA_ACTOR_GRAPHIC_NODE_TYPE));
    expect(plugin.metadata.type).toBe(RMVA_ACTOR_GRAPHIC_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Change Actor Graphic');

    const container = document.createElement('div');
    const params = { actorId: 1, characterName: 'Actor1', characterIndex: 3, faceName: 'Face1', faceIndex: 5 };
    RmvaActorGraphicNode(sdkFor(params, RMVA_ACTOR_GRAPHIC_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_ACTOR_GRAPHIC_NODE_TYPE,
      params
    });
    // actorId, characterName, characterIndex, faceName, faceIndex = 5 inputs.
    expect(container.querySelectorAll('input')).toHaveLength(5);
  });

  it('editing the character sheet name marks dirty', () => {
    const params: Record<string, unknown> = { actorId: 1, characterName: 'Actor1', characterIndex: 0, faceName: 'Face1', faceIndex: 0 };
    const container = document.createElement('div');
    RmvaActorGraphicNode(sdkFor(params, RMVA_ACTOR_GRAPHIC_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_ACTOR_GRAPHIC_NODE_TYPE,
      params
    });
    fireInput(container.querySelectorAll('input')[1], 'Hero');
    expect(params.characterName).toBe('Hero');
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips all five fields', () => {
    const result = RmvaActorGraphicNode(sdkFor({}, RMVA_ACTOR_GRAPHIC_NODE_TYPE)).serialize({
      actorId: 2, characterName: 'Actor2', characterIndex: 1, faceName: 'Face2', faceIndex: 4
    });
    expect(result.params).toEqual({ actorId: 2, characterName: 'Actor2', characterIndex: 1, faceName: 'Face2', faceIndex: 4 });
  });
});

describe('RmvaVehicleGraphicNode (Change Vehicle Graphic 323)', () => {
  it('renders a vehicle select + character fields', () => {
    const plugin = RmvaVehicleGraphicNode(sdkFor({}, RMVA_VEHICLE_GRAPHIC_NODE_TYPE));
    expect(plugin.metadata.name).toBe('Change Vehicle Graphic');

    const container = document.createElement('div');
    const params = { vehicleType: 1, characterName: 'Ship', characterIndex: 0 };
    RmvaVehicleGraphicNode(sdkFor(params, RMVA_VEHICLE_GRAPHIC_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_VEHICLE_GRAPHIC_NODE_TYPE,
      params
    });
    expect(container.querySelectorAll('select')).toHaveLength(1); // vehicle type
    expect(container.querySelectorAll('input')).toHaveLength(2); // name + index
  });

  it('editing the vehicle type marks dirty', () => {
    const params: Record<string, unknown> = { vehicleType: 0, characterName: 'Boat', characterIndex: 0 };
    const container = document.createElement('div');
    RmvaVehicleGraphicNode(sdkFor(params, RMVA_VEHICLE_GRAPHIC_NODE_TYPE)).render(container, {
      id: 'n1',
      type: RMVA_VEHICLE_GRAPHIC_NODE_TYPE,
      params
    });
    fireChange(container.querySelector('select'), 2); // Airship
    expect(params.vehicleType).toBe(2);
    expect(params.__rmvaDirty).toBe(true);
  });

  it('serialize round-trips type/name/index', () => {
    const result = RmvaVehicleGraphicNode(sdkFor({}, RMVA_VEHICLE_GRAPHIC_NODE_TYPE)).serialize({
      vehicleType: 2, characterName: 'Airship', characterIndex: 3
    });
    expect(result.params).toEqual({ vehicleType: 2, characterName: 'Airship', characterIndex: 3 });
  });
});
