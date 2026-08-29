import { RMVA_CHANGE_ENEMY_STATE_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_CHANGE_ENEMY_STATE_NODE_TYPE,
  name: 'Change Enemy State',
  description: 'RPG Maker "Change Enemy State" for one troop member or all enemies.',
  fields: [
    { kind: 'number', key: 'enemyIndex', label: 'Enemy index (-1 = all):', fallback: -1 },
    { kind: 'select', key: 'operation', label: 'Operation:', fallback: 0, options: [{ label: 'Add state', value: 0 }, { label: 'Remove state', value: 1 }] },
    { kind: 'db-reference', key: 'stateId', label: 'State:', fallback: 1, tableId: 'states' }
  ]
});
