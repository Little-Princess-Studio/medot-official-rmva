/**
 * RMVA rich node: Label (RGSS 118). See {@link createLabelNode}.
 */

import { createLabelNode } from './labelNode';
import { RMVA_LABEL_NODE_TYPE } from '../database/eventCoalesce';

export default createLabelNode({
  type: RMVA_LABEL_NODE_TYPE,
  name: 'Label',
  icon: '🏷️',
  description: 'RPG Maker "Label" (a named jump target).',
  fieldLabel: 'Label Name:'
});
