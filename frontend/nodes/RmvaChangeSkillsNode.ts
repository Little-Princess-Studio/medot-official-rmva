/**
 * RMVA rich node: Change Skills (RGSS 318). See {@link createAddRemoveNode}.
 */

import { createAddRemoveNode } from './addRemoveNode';
import { RMVA_CHANGE_SKILLS_NODE_TYPE } from '../database/eventCoalesce';

export default createAddRemoveNode({
  type: RMVA_CHANGE_SKILLS_NODE_TYPE,
  name: 'Change Skills',
  icon: '📖',
  description: 'RPG Maker "Change Skills" (learn or forget a skill for an actor).',
  operationLabels: ['Learn', 'Forget'],
  dataIdLabel: 'Skill ID:',
  dataTableId: 'skills'
});
