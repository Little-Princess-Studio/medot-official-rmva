import { RMVA_FORCE_ACTION_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_FORCE_ACTION_NODE_TYPE,
  name: 'Force Action',
  description: 'RPG Maker "Force Action" for a troop enemy or actor.',
  fields: [
    { kind: 'select', key: 'battlerType', label: 'Battler:', fallback: 0, options: [{ label: 'Enemy', value: 0 }, { label: 'Actor', value: 1 }] },
    { kind: 'number', key: 'battlerIndexOrId', label: 'Enemy index or actor id:', fallback: 0 },
    { kind: 'db-reference', key: 'skillId', label: 'Skill:', fallback: 1, tableId: 'skills' },
    { kind: 'select', key: 'priority', label: 'Priority:', fallback: 0, options: [{ label: 'After current action', value: 0 }, { label: 'Immediately', value: 1 }] }
  ]
});
