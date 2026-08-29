/**
 * RMVA rich node: Play BGS (RGSS 245). See {@link createAudioPlayNode}.
 */

import { createAudioPlayNode } from './audioPlayNode';
import { RMVA_PLAY_BGS_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioPlayNode({
  type: RMVA_PLAY_BGS_NODE_TYPE,
  name: 'Play BGS',
  icon: '🌊',
  description: 'RPG Maker "Play BGS" (start a background-sound track with volume and pitch).'
});
