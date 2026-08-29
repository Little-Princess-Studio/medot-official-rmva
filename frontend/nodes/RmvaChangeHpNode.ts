/**
 * RMVA rich node: Change HP (RGSS 311). See {@link createStatNode}.
 */

import { createStatNode } from './statNode';
import { RMVA_CHANGE_HP_NODE_TYPE } from '../database/eventCoalesce';

export default createStatNode({
  type: RMVA_CHANGE_HP_NODE_TYPE,
  name: 'Change HP',
  icon: '❤️',
  description: 'RPG Maker "Change HP" (increase or decrease an actor\'s HP).',
  flag: { key: 'allowKnockout', label: 'Allow Knockout' }
});
