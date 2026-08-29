import { RMVA_CHANGE_ENEMY_MP_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_CHANGE_ENEMY_MP_NODE_TYPE,
  name: 'Change Enemy MP',
  description: 'RPG Maker "Change Enemy MP" for one troop member or all enemies.',
  fields: [
    { kind: 'number', key: 'enemyIndex', label: 'Enemy index (-1 = all):', fallback: -1 },
    { kind: 'select', key: 'operation', label: 'Operation:', fallback: 0, options: [{ label: 'Increase', value: 0 }, { label: 'Decrease', value: 1 }] },
    { kind: 'number', key: 'constantValue', label: 'Amount:', fallback: 0 }
  ]
});
