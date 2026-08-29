/**
 * RMVA rich node: Play BGM (RGSS 241). See {@link createAudioPlayNode}.
 */

import { createAudioPlayNode } from './audioPlayNode';
import { RMVA_PLAY_BGM_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioPlayNode({
  type: RMVA_PLAY_BGM_NODE_TYPE,
  name: 'Play BGM',
  icon: '🎼',
  description: 'RPG Maker "Play BGM" (start a background-music track with volume and pitch).'
});
