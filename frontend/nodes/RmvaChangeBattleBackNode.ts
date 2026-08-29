import { RMVA_CHANGE_BATTLE_BACK_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_CHANGE_BATTLE_BACK_NODE_TYPE,
  name: 'Change Battle Back',
  description: 'RPG Maker "Change Battle Back" floor and wall filenames.',
  fields: [
    { kind: 'asset', key: 'battleback1Name', label: 'Floor background:', fallback: '', subfolder: 'Battlebacks1' },
    { kind: 'asset', key: 'battleback2Name', label: 'Wall background:', fallback: '', subfolder: 'Battlebacks2' }
  ]
});
