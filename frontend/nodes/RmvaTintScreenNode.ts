/**
 * RMVA rich node: Tint Screen (RGSS 223). See {@link createScreenColorNode}.
 */

import { createScreenColorNode } from './screenColorNode';
import { RMVA_TINT_SCREEN_NODE_TYPE } from '../database/eventCoalesce';

export default createScreenColorNode({
  type: RMVA_TINT_SCREEN_NODE_TYPE,
  name: 'Tint Screen',
  icon: '🎨',
  description: 'RPG Maker "Tint Screen" (shift the screen tone over N frames).',
  colorLabel: 'Tone'
});
