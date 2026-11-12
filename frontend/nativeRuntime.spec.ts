import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameProject } from '@core/store/useProjectStore';

const mocks = vi.hoisted(() => ({
  disk: new Map<string, Uint8Array>(),
  writes: [] as { path: string; contents: string | Uint8Array }[]
}));
const key = (path: string): string => path.replace(/\\/g, '/');
const text = (value: string): Uint8Array => new TextEncoder().encode(value);

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: vi.fn(async (path: string) => mocks.disk.has(key(path))),
  readFile: vi.fn(async (path: string) => {
    const bytes = mocks.disk.get(key(path));
    if (!bytes) throw new Error(`Missing ${path}`);
    return bytes;
  }),
  mkdir: vi.fn()
}));
vi.mock('@core/services/persistence', () => ({
  safeWriteFile: vi.fn(async (path: string, contents: string | Uint8Array) => {
    mocks.writes.push({ path, contents });
    mocks.disk.set(key(path), typeof contents === 'string' ? text(contents) : contents);
  })
}));

import { readRmvaGameIniLibrary, resolveRmvaNativeRuntime, stageRmvaNativeRuntime } from './nativeRuntime';

const project = (runtimeExecutable?: string): GameProject => ({
  templateId: 'rmva',
  projectPath: '/project',
  assetConfig: { dataDir: '/project/data/maps', tilesetsDir: '/project/RMProject/Graphics', pluginsDir: '/project/Plugins', globalTileSize: 32 },
  maps: {},
  ...(runtimeExecutable === undefined ? {} : { settings: { runtimeExecutables: { 'rmva-native': runtimeExecutable } } })
});

const nativeRoot = '/project/RMProject';
const gameIni = (library?: string): Uint8Array =>
  text(`[Game]\nRTP=RPGVXAce\n${library === undefined ? '' : `Library=${library}\n`}Scripts=Data\\Scripts.rvdata2\nTitle=Current\n`);

const put = (path: string, bytes: Uint8Array): void => { mocks.disk.set(key(path), bytes); };

beforeEach(() => {
  mocks.disk.clear();
  mocks.writes.length = 0;
});

describe('RMVA native runtime resolution', () => {
  it('runs the project-local Game.exe when nothing is configured', async () => {
    put('/project/RMProject/Game.exe', new Uint8Array([0x4d, 0x5a]));
    await expect(resolveRmvaNativeRuntime(project(), nativeRoot)).resolves.toEqual({
      executable: '/project/RMProject/Game.exe',
      sourceExecutable: null,
      dllSource: null,
      dllTarget: null
    });
  });

  it('reports a missing project runtime instead of inventing one', async () => {
    const runtime = await resolveRmvaNativeRuntime(project(), nativeRoot);
    expect(runtime.executable).toBe('');
    expect(runtime.unavailableReason).toContain('Game.exe is missing from RMProject');
  });

  it('stages an external executable and preserves the declared library path', async () => {
    put('/project/RMProject/Game.ini', gameIni('System\\RGSS300.dll'));
    put('/licensed/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));
    put('/licensed/System/RGSS300.dll', new Uint8Array([0x4d, 0x5a, 2]));

    await expect(resolveRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot)).resolves.toEqual({
      executable: '/project/RMProject/Game.exe',
      sourceExecutable: '/licensed/Game.exe',
      dllSource: '/licensed/System/RGSS300.dll',
      dllTarget: '/project/RMProject/System/RGSS300.dll'
    });
  });

  it('accepts a legitimate original Game.exe that keeps the DLL beside it', async () => {
    put('/project/RMProject/Game.ini', gameIni('System\\RGSS300.dll'));
    put('/licensed/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));
    put('/licensed/RGSS300.dll', new Uint8Array([0x4d, 0x5a, 2]));

    const runtime = await resolveRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot);
    expect(runtime.dllSource).toBe('/licensed/RGSS300.dll');
    expect(runtime.dllTarget).toBe('/project/RMProject/System/RGSS300.dll');
  });

  it('blocks staging when the declared library is absent from the source', async () => {
    put('/project/RMProject/Game.ini', gameIni('System\\RGSS300.dll'));
    put('/licensed/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));

    const runtime = await resolveRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot);
    expect(runtime.executable).toBe('');
    expect(runtime.unavailableReason).toContain('System\\RGSS300.dll');
    expect(runtime.unavailableReason).toContain('/licensed/System/RGSS300.dll');
    expect(runtime.unavailableReason).toContain('/licensed/RGSS300.dll');
    await expect(stageRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot)).rejects.toThrow('RGSS library');
    expect(mocks.writes).toEqual([]);
  });

  it('rejects an absolute library instead of writing outside the project', async () => {
    put('/project/RMProject/Game.ini', gameIni('C:\\Windows\\System32\\RGSS300.dll'));
    put('/licensed/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));
    put('/licensed/System/RGSS300.dll', new Uint8Array([0x4d, 0x5a, 2]));

    const runtime = await resolveRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot);
    expect(runtime.executable).toBe('');
    expect(runtime.unavailableReason).toContain('outside the project');
    await expect(stageRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot)).rejects.toThrow('outside the project');
    expect(mocks.writes).toEqual([]);
  });

  it('rejects traversal in the library declaration', async () => {
    put('/project/RMProject/Game.ini', gameIni('..\\..\\RGSS300.dll'));
    put('/licensed/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));
    put('/licensed/RGSS300.dll', new Uint8Array([0x4d, 0x5a, 2]));

    const runtime = await resolveRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot);
    expect(runtime.executable).toBe('');
    expect(runtime.unavailableReason).toContain('outside the project');
    expect(mocks.writes).toEqual([]);
  });

  it('fails when Game.ini declares no library instead of copying only the executable', async () => {
    put('/project/RMProject/Game.ini', gameIni());
    put('/licensed/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));

    const runtime = await resolveRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot);
    expect(runtime.executable).toBe('');
    expect(runtime.unavailableReason).toContain('does not declare a Library=');
    await expect(stageRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot)).rejects.toThrow('Library=');
    expect(mocks.writes).toEqual([]);
  });

  it('uses an executable directly in RMProject as is', async () => {
    put('/project/RMProject/Game.exe', new Uint8Array([0x4d, 0x5a]));
    await expect(resolveRmvaNativeRuntime(project('/project/RMProject/Game.exe'), nativeRoot)).resolves.toEqual({
      executable: '/project/RMProject/Game.exe',
      sourceExecutable: null,
      dllSource: null,
      dllTarget: null
    });
  });

  it('stages a nested executable inside the project because its module directory is wrong', async () => {
    put('/project/RMProject/Game.ini', gameIni('System\\RGSS300.dll'));
    put('/project/RMProject/custom/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));
    put('/project/RMProject/custom/System/RGSS300.dll', new Uint8Array([0x4d, 0x5a, 2]));

    await expect(resolveRmvaNativeRuntime(project('/project/RMProject/custom/Game.exe'), nativeRoot)).resolves.toEqual({
      executable: '/project/RMProject/Game.exe',
      sourceExecutable: '/project/RMProject/custom/Game.exe',
      dllSource: '/project/RMProject/custom/System/RGSS300.dll',
      dllTarget: '/project/RMProject/System/RGSS300.dll'
    });
  });

  it('reports a configured executable that no longer exists', async () => {
    const runtime = await resolveRmvaNativeRuntime(project('/licensed/Gone.exe'), nativeRoot);
    expect(runtime.executable).toBe('');
    expect(runtime.unavailableReason).toContain('/licensed/Gone.exe');
  });

  it('reads the current project library declaration and ignores other sections', async () => {
    put('/project/RMProject/Game.ini', text('[Game]\nTitle=Library=Wrong.dll\n  Library = System\\RGSS301.dll  \n'));
    await expect(readRmvaGameIniLibrary(nativeRoot)).resolves.toBe('System\\RGSS301.dll');
    put('/project/RMProject/Game.ini', text('[Game]\nLibrary=\n'));
    await expect(readRmvaGameIniLibrary(nativeRoot)).resolves.toBeNull();
    mocks.disk.delete('/project/RMProject/Game.ini');
    await expect(readRmvaGameIniLibrary(nativeRoot)).resolves.toBeNull();
  });
});

describe('RMVA native runtime staging', () => {
  it('copies meaningful bytes into the project without touching Data, Game.ini or assets', async () => {
    const executable = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]);
    const library = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x07]);
    const ini = gameIni('System\\RGSS300.dll');
    const map = new Uint8Array([4, 8, 0, 1, 2, 3]);
    put('/project/RMProject/Game.ini', ini);
    put('/project/RMProject/Data/Map001.rvdata2', map);
    put('/licensed/Game.exe', executable);
    put('/licensed/System/RGSS300.dll', library);

    await expect(stageRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot)).resolves.toBe('/project/RMProject/Game.exe');

    expect(mocks.disk.get('/project/RMProject/Game.exe')).toEqual(executable);
    expect(mocks.disk.get('/project/RMProject/System/RGSS300.dll')).toEqual(library);
    expect(mocks.disk.get('/project/RMProject/Game.ini')).toEqual(ini);
    expect(mocks.disk.get('/project/RMProject/Data/Map001.rvdata2')).toEqual(map);
    expect(mocks.writes.map((write) => key(write.path))).toEqual([
      '/project/RMProject/Game.exe',
      '/project/RMProject/System/RGSS300.dll'
    ]);
    expect(mocks.writes.some((write) => key(write.path).includes('/Data/'))).toBe(false);
  });

  it('leaves an already staged runtime untouched on the next launch', async () => {
    put('/project/RMProject/Game.ini', gameIni('System\\RGSS300.dll'));
    put('/licensed/Game.exe', new Uint8Array([0x4d, 0x5a, 1]));
    put('/licensed/System/RGSS300.dll', new Uint8Array([0x4d, 0x5a, 2]));
    await stageRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot);
    const writes = mocks.writes.length;

    await stageRmvaNativeRuntime(project('/licensed/Game.exe'), nativeRoot);
    expect(mocks.writes).toHaveLength(writes);
  });

  it('writes nothing when the source executable is missing', async () => {
    put('/project/RMProject/Game.ini', gameIni('System\\RGSS300.dll'));
    await expect(stageRmvaNativeRuntime(project('/licensed/Gone.exe'), nativeRoot)).rejects.toThrow('does not exist');
    expect(mocks.writes).toEqual([]);
  });
});
