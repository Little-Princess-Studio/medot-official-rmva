import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  readDirMock: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: fsMocks.readDirMock
}));

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (p: string) => `asset://localhost/${p}`
}));

import { buildTilesetImageIndex, resolveTilesetSheetUrls } from './tilesetResolver';

interface VEntry {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
}

const file = (name: string): VEntry => ({ name, isFile: true, isDirectory: false });

describe('tilesetResolver', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('indexes RTP Graphics/Tilesets and resolves the 9 slots by name', async () => {
    fsMocks.readDirMock.mockImplementation(async (path: string) => {
      if (path === 'F:/RTP/Graphics/Tilesets') {
        return [file('World_A1.png'), file('World_A2.png'), file('World_B.png'), file('notes.txt')];
      }
      throw new Error('nodir');
    });

    const index = await buildTilesetImageIndex('E:/proj/Graphics', 'F:/RTP');
    const names = ['World_A1', 'World_A2', '', '', '', 'World_B', '', '', ''];
    const urls = resolveTilesetSheetUrls(names, index);

    expect(urls[0]).toBe('asset://localhost/F:/RTP/Graphics/Tilesets/World_A1.png');
    expect(urls[1]).toBe('asset://localhost/F:/RTP/Graphics/Tilesets/World_A2.png');
    expect(urls[5]).toBe('asset://localhost/F:/RTP/Graphics/Tilesets/World_B.png');
    // Empty slots stay undefined.
    expect(urls[2]).toBeUndefined();
    expect(urls[8]).toBeUndefined();
  });

  it('matches names case-insensitively and ignores extension', async () => {
    fsMocks.readDirMock.mockImplementation(async (path: string) => {
      if (path === 'F:/RTP/Graphics/Tilesets') return [file('Outside_A5.PNG')];
      throw new Error('nodir');
    });

    const index = await buildTilesetImageIndex('E:/proj/Graphics', 'F:/RTP');
    const urls = resolveTilesetSheetUrls(['', '', '', '', 'outside_a5', '', '', '', ''], index);
    expect(urls[4]).toContain('Outside_A5.PNG');
  });

  it('project Graphics overrides RTP for the same basename', async () => {
    fsMocks.readDirMock.mockImplementation(async (path: string) => {
      if (path === 'E:/proj/Graphics') return [file('World_A1.png')];
      if (path === 'F:/RTP/Graphics/Tilesets') return [file('World_A1.png')];
      throw new Error('nodir');
    });

    const index = await buildTilesetImageIndex('E:/proj/Graphics', 'F:/RTP');
    const urls = resolveTilesetSheetUrls(['World_A1', '', '', '', '', '', '', '', ''], index);
    // Project path indexed first wins.
    expect(urls[0]).toBe('asset://localhost/E:/proj/Graphics/World_A1.png');
  });

  it('returns all-undefined when no RTP and no project images', async () => {
    fsMocks.readDirMock.mockRejectedValue(new Error('nodir'));
    const index = await buildTilesetImageIndex('E:/empty/Graphics', undefined);
    const urls = resolveTilesetSheetUrls(['World_A1', 'World_A2'], index);
    expect(urls.every((u) => u === undefined)).toBe(true);
  });
});
