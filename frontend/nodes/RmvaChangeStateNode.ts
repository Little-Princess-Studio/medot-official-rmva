/**
 * RMVA rich node: Change State (RGSS 313). See {@link createAddRemoveNode}.
 */

import { createAddRemoveNode } from './addRemoveNode';
import { RMVA_CHANGE_STATE_NODE_TYPE } from '../database/eventCoalesce';

export default createAddRemoveNode({
  type: RMVA_CHANGE_STATE_NODE_TYPE,
  name: 'Change State',
  icon: '🌀',
  description: 'RPG Maker "Change State" (add or remove a state on an actor).',
  operationLabels: ['Add', 'Remove'],
  dataIdLabel: 'State ID:',
  dataTableId: 'states'
});
