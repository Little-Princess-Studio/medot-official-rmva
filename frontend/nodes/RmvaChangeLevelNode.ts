/**
 * RMVA rich node: Change Level (RGSS 316). See {@link createStatNode}.
 */

import { createStatNode } from './statNode';
import { RMVA_CHANGE_LEVEL_NODE_TYPE } from '../database/eventCoalesce';

export default createStatNode({
  type: RMVA_CHANGE_LEVEL_NODE_TYPE,
  name: 'Change Level',
  icon: '🆙',
  description: 'RPG Maker "Change Level" (increase or decrease an actor\'s level).',
  flag: { key: 'showLevelUp', label: 'Show Level Up' }
});
