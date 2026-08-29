import { describe, expect, it } from 'vitest';
import type { GameProject } from '../../store/useProjectStore';
import { isRmvaProject, RMVA_TEMPLATE_ID } from './projectGate';

function project(overrides: Partial<GameProject>): GameProject {
  return {
    projectPath: '/tmp/project',
    assetConfig: {
      tilesetsDir: '',
      dataDir: '',
      pluginsDir: '',
      globalTileSize: 32
    },
    maps: {},
    ...overrides
  };
}

describe('isRmvaProject', () => {
  it('returns true only for projects carrying the rmva template marker', () => {
    expect(isRmvaProject(project({ templateId: RMVA_TEMPLATE_ID }))).toBe(true);
  });

  it('returns false for standard/legacy projects without the marker', () => {
    expect(isRmvaProject(project({}))).toBe(false);
    expect(isRmvaProject(project({ templateId: 'standard' }))).toBe(false);
  });

  it('returns false for null or undefined projects', () => {
    expect(isRmvaProject(null)).toBe(false);
    expect(isRmvaProject(undefined)).toBe(false);
  });
});
