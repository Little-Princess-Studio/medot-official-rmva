/**
 * RMVA rich node: Change MP (RGSS 312). See {@link createStatNode}.
 */

import { createStatNode } from './statNode';
import { RMVA_CHANGE_MP_NODE_TYPE } from '../database/eventCoalesce';

export default createStatNode({
  type: RMVA_CHANGE_MP_NODE_TYPE,
  name: 'Change MP',
  icon: '💧',
  description: 'RPG Maker "Change MP" (increase or decrease an actor\'s MP).'
});
