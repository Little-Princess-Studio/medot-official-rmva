/**
 * RMVA rich node: Fadeout BGM (RGSS 242). See {@link createAudioFadeNode}.
 */

import { createAudioFadeNode } from './audioFadeNode';
import { RMVA_FADEOUT_BGM_NODE_TYPE } from '../database/eventCoalesce';

export default createAudioFadeNode({
  type: RMVA_FADEOUT_BGM_NODE_TYPE,
  name: 'Fadeout BGM',
  icon: '🎵',
  description: 'RPG Maker "Fadeout BGM" (fade out the background music over N seconds).'
});
