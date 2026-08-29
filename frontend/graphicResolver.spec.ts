import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildGraphicIndex,
  iconSetCandidatePaths,
  listGraphicNames,
  resolveGraphicUrl
} from './graphicResolver';

const fsMocks = vi.hoisted(() => ({
  readDir: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: fsMocks.readDir
}));

vi.mock('../../services/fsSystem', () => ({
  // Deterministic, inspectable URL bridge for assertions.
  getFileUrl: (absPath: string) => `asset://localhost/${absPath}`
}));

beforeEach(() => {
  fsMocks.readDir.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('buildGraphicIndex', () => {
  it('indexes the project Graphics subfolder first, then the RTP subfolder (project wins)', async () => {
    fsMocks.readDir.mockImplementation(async (dir: string) => {
      if (dir.includes('proj') && dir.includes('Animations')) {
        return [{ name: 'Custom.png', isFile: true }, { name: 'Shared.png', isFile: true }];
      }
      if (dir.includes('rtp') && dir.includes('Animations')) {
        return [{ name: 'Shared.png', isFile: true }, { name: 'RtpOnly.png', isFile: true }];
      }
      return [];
    });

    const index = await buildGraphicIndex('Animations', '/proj/Graphics', '/rtp');

    // Project's Shared.png must win over RTP's.
    expect(index.get('shared')).toContain('/proj/Graphics/Animations/Shared.png');
    expect(index.get('custom')).toContain('/proj/Graphics/Animations/Custom.png');
    expect(index.get('rtponly')).toContain('/rtp/Graphics/Animations/RtpOnly.png');
  });

  it('still resolves from RTP when the project subfolder is missing/unreadable', async () => {
    fsMocks.readDir.mockImplementation(async (dir: string) => {
      if (dir.includes('rtp')) return [{ name: 'Explosion1.png', isFile: true }];
      throw new Error('ENOENT'); // project dir missing
    });

    const index = await buildGraphicIndex('Animations', '/proj/Graphics', '/rtp');
    expect(index.get('explosion1')).toContain('/rtp/Graphics/Animations/Explosion1.png');
  });

  it('works with no RTP path (project-only)', async () => {
    fsMocks.readDir.mockImplementation(async (dir: string) =>
      dir.includes('proj') ? [{ name: 'A.png', isFile: true }] : []
    );
    const index = await buildGraphicIndex('System', '/proj/Graphics', undefined);
    expect(index.get('a')).toBeDefined();
  });
});

describe('resolveGraphicUrl', () => {
  it('returns an asset URL for a known basename (case-insensitive, no extension)', async () => {
    // Only the RTP dir has the file; project dir is empty -> resolves from RTP.
    fsMocks.readDir.mockImplementation(async (dir: string) =>
      dir.includes('rtp') ? [{ name: 'Explosion1.png', isFile: true }] : []
    );
    const url = await resolveGraphicUrl('explosion1', 'Animations', '/proj/Graphics', '/rtp');
    expect(url).toBe('asset://localhost//rtp/Graphics/Animations/Explosion1.png');
  });

  it('returns undefined for an empty name', async () => {
    expect(await resolveGraphicUrl('', 'Animations', '/proj/Graphics', '/rtp')).toBeUndefined();
  });

  it('returns undefined when the file is not found in project or RTP', async () => {
    fsMocks.readDir.mockResolvedValue([]);
    expect(await resolveGraphicUrl('Missing', 'Animations', '/proj/Graphics', '/rtp')).toBeUndefined();
  });
});

describe('listGraphicNames', () => {
  it('returns sorted unique basenames (no extension) across project + RTP', async () => {
    fsMocks.readDir.mockImplementation(async (dir: string) => {
      if (dir.includes('proj')) return [{ name: 'Zeta.png', isFile: true }, { name: 'Shared.png', isFile: true }];
      if (dir.includes('rtp')) return [{ name: 'Shared.png', isFile: true }, { name: 'Alpha.png', isFile: true }];
      return [];
    });

    const names = await listGraphicNames('Animations', '/proj/Graphics', '/rtp');
    expect(names).toEqual(['Alpha', 'Shared', 'Zeta']);
  });

  it('returns an empty list when nothing is found', async () => {
    fsMocks.readDir.mockResolvedValue([]);
    expect(await listGraphicNames('Animations', '/proj/Graphics', '/rtp')).toEqual([]);
  });
});

describe('iconSetCandidatePaths', () => {
  it('yields project then RTP IconSet.png paths', () => {
    const paths = iconSetCandidatePaths('/proj/Graphics', '/rtp');
    expect(paths[0]).toContain('/proj/Graphics/System/IconSet.png');
    expect(paths[1]).toContain('/rtp/Graphics/System/IconSet.png');
  });

  it('omits the RTP path when no RTP is configured', () => {
    const paths = iconSetCandidatePaths('/proj/Graphics', undefined);
    expect(paths).toHaveLength(1);
    expect(paths[0]).toContain('/proj/Graphics/System/IconSet.png');
  });
});
