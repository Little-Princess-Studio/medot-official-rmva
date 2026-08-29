/**
 * RMVA rich node: Flash Screen (RGSS 224). See {@link createScreenColorNode}.
 */

import { createScreenColorNode } from './screenColorNode';
import { RMVA_FLASH_SCREEN_NODE_TYPE } from '../database/eventCoalesce';

export default createScreenColorNode({
  type: RMVA_FLASH_SCREEN_NODE_TYPE,
  name: 'Flash Screen',
  icon: '⚡',
  description: 'RPG Maker "Flash Screen" (flash the screen with a color over N frames).',
  colorLabel: 'Flash Color'
});
