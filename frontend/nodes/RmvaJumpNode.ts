/**
 * RMVA rich node: Jump to Label (RGSS 119). See {@link createLabelNode}.
 */

import { createLabelNode } from './labelNode';
import { RMVA_JUMP_NODE_TYPE } from '../database/eventCoalesce';

export default createLabelNode({
  type: RMVA_JUMP_NODE_TYPE,
  name: 'Jump to Label',
  icon: '↪️',
  description: 'RPG Maker "Jump to Label" (jump to a matching Label).',
  fieldLabel: 'Target Label:'
});
