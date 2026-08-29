import { RMVA_CHANGE_MAP_NAME_DISPLAY_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_CHANGE_MAP_NAME_DISPLAY_NODE_TYPE,
  name: 'Change Map Name Display',
  description: 'RPG Maker "Change Map Name Display" visibility setting.',
  fields: [{ kind: 'select', key: 'displayFlag', label: 'Display:', fallback: 0, options: [{ label: 'Show', value: 0 }, { label: 'Hide', value: 1 }] }]
});
