import type { NodeDefinition } from '@core/plugins/types';
import type { RmvaEventCommand } from '../../eventCommands';
import { flowToCommandList } from '../eventConvert';

/** Use the same node defaults and command expansion as the graph palette. */
export function commandRunForNode(node: NodeDefinition): RmvaEventCommand[] {
  const params = Object.fromEntries(node.params.map(parameter => [parameter.name, parameter.default]));
  if (node.type === 'rmva.moveRoute') return [{ code: 205, indent: 0, parameters: [0, { __class: 'RPG::MoveRoute', ivars: { '@repeat': false, '@skippable': false, '@wait': true, '@list': { __class: 'Array', items: [{ __class: 'RPG::MoveCommand', ivars: { '@code': 0, '@parameters': { __class: 'Array', items: [] } } }] } } }] }];
  if (node.type === 'rmva.battle') return [{ code: 301, indent: 0, parameters: [0,1,false,false] }, { code: 601, indent: 0, parameters: [] }, { code: 604, indent: 0, parameters: [] }];
  if (node.type === 'rmva.choices') {
    return [{ code: 102, indent: 0, parameters: [['Yes', 'No'], 0] },
      { code: 402, indent: 0, parameters: [0, 'Yes'] },
      { code: 402, indent: 0, parameters: [1, 'No'] },
      { code: 404, indent: 0, parameters: [] }];
  }
  return flowToCommandList({
    nodes: [{ id: 'start_node', type: 'start', position: { x: 0, y: 0 }, data: { type: 'start', params: {} } },
      { id: 'new-command', type: node.type, position: { x: 0, y: 90 }, data: { type: node.type, params } }],
    edges: [{ id: 'entry', source: 'start_node', sourceHandle: 'out', target: 'new-command', targetHandle: 'in' }]
  }).filter(command => command.code !== 0 || command.indent !== 0);
}
