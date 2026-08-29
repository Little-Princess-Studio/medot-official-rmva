/**
 * RMVA rich node: Change EXP (RGSS 315). See {@link createStatNode}.
 */

import { createStatNode } from './statNode';
import { RMVA_CHANGE_EXP_NODE_TYPE } from '../database/eventCoalesce';

export default createStatNode({
  type: RMVA_CHANGE_EXP_NODE_TYPE,
  name: 'Change EXP',
  icon: '⭐',
  description: 'RPG Maker "Change EXP" (increase or decrease an actor\'s experience).',
  flag: { key: 'showLevelUp', label: 'Show Level Up' }
});
