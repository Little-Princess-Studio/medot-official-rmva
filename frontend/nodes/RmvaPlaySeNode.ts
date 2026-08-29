/**
 * RMVA rich node: Play SE (RGSS 250). See {@link createAudioPlayNode}.
 */

import { createAudioPlayNode } from './audioPlayNode';
import { RMVA_PLAY_SE_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioPlayNode({
  type: RMVA_PLAY_SE_NODE_TYPE,
  name: 'Play SE',
  icon: '🔔',
  description: 'RPG Maker "Play SE" (play a sound effect once with volume and pitch).'
});
