import type { JsonGraph } from '../eventCommands';
import { resolveCommandReferences } from './commandEditing/graphReferences';

export function pageGraph(value: unknown, root: unknown = value): JsonGraph | null {
  const resolved = resolveCommandReferences(value,root);
  return resolved && typeof resolved === 'object' && !Array.isArray(resolved) && 'ivars' in resolved ? Object.fromEntries(Object.entries(resolved)) : null;
}

export function newEventPage(): JsonGraph {
  return { __class: 'RPG::Event::Page', ivars: {
    '@condition': { __class: 'RPG::Event::Page::Condition', ivars: { '@switch1_valid': false, '@switch2_valid': false, '@variable_valid': false, '@self_switch_valid': false, '@item_valid': false, '@actor_valid': false, '@switch1_id': 1, '@switch2_id': 1, '@variable_id': 1, '@variable_value': 0, '@self_switch_ch': 'A', '@item_id': 1, '@actor_id': 1 } },
    '@graphic': { __class: 'RPG::Event::Page::Graphic', ivars: { '@tile_id': 0, '@character_name': '', '@character_index': 0, '@direction': 2, '@pattern': 1 } },
    '@move_type': 0, '@move_speed': 3, '@move_frequency': 3,
    '@move_route': { __class: 'RPG::MoveRoute', ivars: { '@repeat': true, '@skippable': false, '@wait': false, '@list': { __class: 'Array', items: [{ __class: 'RPG::MoveCommand', ivars: { '@code': 0, '@parameters': { __class: 'Array', items: [] } } }] } } },
    '@walk_anime': true, '@step_anime': false, '@direction_fix': false, '@through': false, '@priority_type': 1, '@trigger': 0,
    '@list': { __class: 'Array', items: [{ __class: 'RPG::EventCommand', ivars: { '@code': 0, '@indent': 0, '@parameters': { __class: 'Array', items: [] } } }] }
  } };
}

export function pageHasConditions(page: JsonGraph): boolean {
  const condition = pageGraph(page.ivars?.['@condition'],page);
  return ['switch1','switch2','variable','self_switch','item','actor'].some(key => condition?.ivars?.[`@${key}_valid`] === true);
}
