/**
 * RMVA rich node: Play ME (RGSS 249). See {@link createAudioPlayNode}.
 */

import { createAudioPlayNode } from './audioPlayNode';
import { RMVA_PLAY_ME_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioPlayNode({
  type: RMVA_PLAY_ME_NODE_TYPE,
  name: 'Play ME',
  icon: '🎺',
  description: 'RPG Maker "Play ME" (play a music-effect track once with volume and pitch).'
});
