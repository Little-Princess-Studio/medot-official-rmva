import { RMVA_CHANGE_TILESET_NODE_TYPE } from '../database/eventCoalesce';
import { createWaveGNode } from './waveGNodeBuilder';

export default createWaveGNode({
  type: RMVA_CHANGE_TILESET_NODE_TYPE,
  name: 'Change Tileset',
  description: 'RPG Maker "Change Tileset" for the current map.',
  fields: [{ kind: 'db-reference', key: 'tilesetId', label: 'Tileset:', fallback: 1, tableId: 'tilesets' }]
});
