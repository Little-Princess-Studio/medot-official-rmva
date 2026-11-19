import { describe, expect, it } from 'vitest';
import { applyRmvaMapProperties, readRmvaMapPropertiesFromGraph } from './mapProperties';
const obj = (name: string, ivars: Record<string, unknown>) => ({ __class: name, ivars });
const arr = (items: unknown[]) => ({ __class: 'Array', items });
describe('RMVA map properties persistence', () => {
  it('keeps unedited native values and edits encounters, audio and scroll settings with unknown fields intact', () => {
    const graph = obj('RPG::Map', { '@note': 'unknown map', '@scroll_type': 0, '@encounter_step': 30, '@encounter_list': arr([obj('RPG::Map::Encounter', { '@troop_id': 1, '@weight': 10, '@region_set': arr([1]), '@custom': 'first' }), obj('RPG::Map::Encounter', { '@troop_id': 2, '@weight': 20, '@region_set': arr([2]), '@custom': 'second' })]), '@bgm': obj('RPG::BGM', { '@name': 'Town', '@volume': 80, '@pitch': 100, '@custom': 'audio' }) });
    const props = readRmvaMapPropertiesFromGraph(graph);
    expect(applyRmvaMapProperties(graph.ivars, props, graph)).toEqual(graph.ivars);
    props.scrollType = 3; props.disableDashing = true; props.parallaxName = 'Sky'; props.parallaxLoopX = true; props.parallaxSx = -2;
    props.bgm.volume = 60; props.encounters = [{ ...props.encounters[1], weight: 30, regionSet: [4, 9] }];
    const next = applyRmvaMapProperties(graph.ivars, props, graph);
    expect(next['@note']).toBe('unknown map');
    expect(next['@encounter_list']).toMatchObject({ items: [{ ivars: { '@troop_id': 2, '@weight': 30, '@custom': 'second', '@region_set': { items: [4, 9] } } }] });
    expect(next['@bgm']).toMatchObject({ ivars: { '@volume': 60, '@custom': 'audio' } });
    expect(readRmvaMapPropertiesFromGraph(obj('RPG::Map', next))).toMatchObject({ scrollType: 3, disableDashing: true, parallaxName: 'Sky', parallaxLoopX: true, parallaxSx: -2, bgm: { volume: 60 } });
  });
});
