import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  readDirMock: vi.fn(),
  readFileMock: vi.fn(),
  writeFileMock: vi.fn(),
  mkdirMock: vi.fn(),
  existsMock: vi.fn()
}));

const coreMocks = vi.hoisted(() => ({
  invokeMock: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  readDir: fsMocks.readDirMock,
  readFile: fsMocks.readFileMock,
  writeFile: fsMocks.writeFileMock,
  mkdir: fsMocks.mkdirMock,
  exists: fsMocks.existsMock
}));

import { copyRmvaTilesetImages } from './tilesetAssets';

vi.mock('@tauri-apps/api/core', () => ({
  invoke: coreMocks.invokeMock
}));

interface VEntry {
  name: string;
  isDirectory: boolean;
  isFile: boolean;
  isSymlink: boolean;
}

const dir = (name: string): VEntry => ({ name, isDirectory: true, isFile: false, isSymlink: false });
const file = (name: string): VEntry => ({ name, isDirectory: false, isFile: true, isSymlink: false });

const SOURCE = '/src/RMProject';
const TARGET = '/dst/RMProject/Graphics';

/**
 * Virtual Graphics tree keyed by forward-slash absolute path. Mirrors a real
 * RMVA project: Tilesets/ holds the tileset PNGs, plus a stray non-image and a
 * nested subfolder to exercise recursion.
 */
const TREE: Record<string, VEntry[]> = {
  '/src/RMProject/Graphics': [dir('Tilesets'), dir('Characters'), file('Title.png'), file('readme.txt')],
  '/src/RMProject/Graphics/Tilesets': [
    file('TileA1.png'),
    file('TileA2.png'),
    file('TileB.png'),
    file('Outside.PNG'),
    file('notes.md')
  ],
  '/src/RMProject/Graphics/Characters': [file('Actor1.png'), file('Title.png')]
};

function installFs(): void {
  fsMocks.existsMock.mockImplementation(async (path: string) => TREE[path] !== undefined);
  fsMocks.readDirMock.mockImplementation(async (path: string) => {
    const entries = TREE[path];
    if (!entries) throw new Error(`unexpected readDir: ${path}`);
    return entries;
  });
  fsMocks.readFileMock.mockImplementation(async (path: string) => new TextEncoder().encode(`bytes:${path}`));
  fsMocks.writeFileMock.mockResolvedValue(undefined);
  coreMocks.invokeMock.mockResolvedValue(undefined);
  fsMocks.mkdirMock.mockResolvedValue(undefined);
}

const writtenPaths = (): string[] => coreMocks.invokeMock.mock.calls.map((call) => call[1].path as string);

describe('copyRmvaTilesetImages', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    installFs();
  });

  it('copies every image under Graphics/ into the target dir, flat', async () => {
    const result = await copyRmvaTilesetImages(SOURCE, TARGET);

    const written = writtenPaths();
    // All images land directly in TARGET (flat), regardless of source depth.
    expect(written).toContain('/dst/RMProject/Graphics/TileA1.png');
    expect(written).toContain('/dst/RMProject/Graphics/TileA2.png');
    expect(written).toContain('/dst/RMProject/Graphics/TileB.png');
    expect(written).toContain('/dst/RMProject/Graphics/Outside.PNG');
    expect(written).toContain('/dst/RMProject/Graphics/Title.png');
    expect(written).toContain('/dst/RMProject/Graphics/Actor1.png');
    // No nested subdirectories in the target.
    for (const p of written) {
      expect(p.startsWith('/dst/RMProject/Graphics/')).toBe(true);
      expect(p.slice('/dst/RMProject/Graphics/'.length)).not.toContain('/');
    }
    expect(result.copied).toBeGreaterThan(0);
  });

  it('skips non-image files', async () => {
    await copyRmvaTilesetImages(SOURCE, TARGET);
    const written = writtenPaths();
    expect(written.some((p) => p.endsWith('readme.txt'))).toBe(false);
    expect(written.some((p) => p.endsWith('notes.md'))).toBe(false);
  });

  it('copies file bytes unchanged', async () => {
    await copyRmvaTilesetImages(SOURCE, TARGET);
    const tileCall = coreMocks.invokeMock.mock.calls.find(
      (call) => call[1].path === '/dst/RMProject/Graphics/TileA1.png'
    );
    expect(tileCall).toBeTruthy();
    expect(new TextDecoder().decode(new Uint8Array(tileCall?.[1].contents as number[]))).toBe(
      'bytes:/src/RMProject/Graphics/Tilesets/TileA1.png'
    );
  });

  it('deduplicates by basename (first match wins, later skipped)', async () => {
    // Title.png exists at Graphics/Title.png AND Graphics/Characters/Title.png.
    const result = await copyRmvaTilesetImages(SOURCE, TARGET);
    const titleWrites = writtenPaths().filter((p) => p.endsWith('/Title.png'));
    expect(titleWrites).toHaveLength(1);
    expect(result.skipped).toBeGreaterThanOrEqual(1);
  });

  it('returns zero counts when the source Graphics dir is missing', async () => {
    const result = await copyRmvaTilesetImages('/nope', TARGET);
    expect(result).toEqual({ copied: 0, skipped: 0 });
    expect(coreMocks.invokeMock).not.toHaveBeenCalled();
  });
});
