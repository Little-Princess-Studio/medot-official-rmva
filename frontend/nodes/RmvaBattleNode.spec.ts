import { describe, expect, it } from 'vitest';
import RmvaBattleNode from './RmvaBattleNode';
import {
  RMVA_BATTLE_NODE_TYPE,
  BATTLE_WIN_HANDLE,
  BATTLE_ESCAPE_HANDLE,
  BATTLE_LOSE_HANDLE
} from '../database/eventStructural';
import { createPluginMetadataReader } from '@core/plugins/core/jsPluginManifest';

const editor = createPluginMetadataReader();

describe('RmvaBattleNode (Battle Processing 301)', () => {
  it('declares in + win/escape/lose + out ports', () => {
    const plugin = RmvaBattleNode(editor);
    expect(plugin.metadata.type).toBe(RMVA_BATTLE_NODE_TYPE);
    expect(plugin.metadata.name).toBe('Battle Processing');
    expect(plugin.metadata.inputs?.map((p) => p.id)).toEqual(['in']);
    expect(plugin.metadata.outputs?.map((p) => p.id)).toEqual([
      BATTLE_WIN_HANDLE,
      BATTLE_ESCAPE_HANDLE,
      BATTLE_LOSE_HANDLE,
      'out'
    ]);
  });

  it('renders the active result branches read-only', () => {
    const container = document.createElement('div');
    RmvaBattleNode(editor).render(container, {
      id: 'n1',
      type: RMVA_BATTLE_NODE_TYPE,
      params: { hasWin: true, hasEscape: false, hasLose: true }
    });
    expect(container.textContent).toContain('Win');
    expect(container.textContent).toContain('Lose');
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });

  it('serialize reflects which result branches exist', () => {
    const result = RmvaBattleNode(editor).serialize({ hasWin: true, hasEscape: true, hasLose: false });
    expect(result).toEqual({
      opcode: RMVA_BATTLE_NODE_TYPE,
      params: { hasWin: true, hasEscape: true, hasLose: false }
    });
  });
});
