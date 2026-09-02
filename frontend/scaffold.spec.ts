import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  mkdirMock: vi.fn(),
  readDirMock: vi.fn(),
  readFileMock: vi.fn(),
  writeFileMock: vi.fn(),
  writeTextFileMock: vi.fn()
}));

const rmConfMocks = vi.hoisted(() => ({
  writeRmConfMock: vi.fn()
}));

const persistenceMocks = vi.hoisted(() => ({
  safeWriteFileMock: vi.fn()
}));

const coreMocks = vi.hoisted(() => ({ invokeMock: vi.fn() }));

// The scaffolder resolves its source root through the backend at call time.
const CONFIGURED_SOURCE_ROOT = '/opt/RGSS-Godot';

vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: fsMocks.mkdirMock,
  readDir: fsMocks.readDirMock,
  readFile: fsMocks.readFileMock,
  writeFile: fsMocks.writeFileMock,
  writeTextFile: fsMocks.writeTextFileMock
}));

vi.mock('./rmConf', () => ({
  writeRmConf: rmConfMocks.writeRmConfMock
}));

vi.mock('@core/services/persistence', () => ({
  safeWriteFile: persistenceMocks.safeWriteFileMock
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: coreMocks.invokeMock }));

import { scaffoldRmva } from './scaffold';
import { normalizePath } from '@core/utils/path';

interface VirtualEntry {
  name: string;
  isDirectory: boolean;
  isFile: boolean;
  isSymlink: boolean;
}

const dir = (name: string): VirtualEntry => ({ name, isDirectory: true, isFile: false, isSymlink: false });
const file = (name: string): VirtualEntry => ({ name, isDirectory: false, isFile: true, isSymlink: false });

/**
 * A miniature mirror of the RGSS-Godot source tree. Keys are forward-slash
 * relative paths under the manifest source root; `''` is the root itself. It
 * intentionally seeds both copyable runtime files and every excluded subtree
 * (mruby-ext, .godot, RMProject, *.rvdata2) so the walk's prune/skip logic is
 * exercised end-to-end.
 */
const VIRTUAL_TREE: Record<string, VirtualEntry[]> = {
  '': [
    dir('Scripts'),
    dir('Plugins'),
    dir('Scenes'),
    dir('mruby-ext'),
    dir('.godot'),
    dir('RMProject'),
    file('project.godot'),
    file('icon.svg'),
    file('Game.csproj')
  ],
  Scripts: [file('Boot.cs'), file('legacy.rvdata2')],
  Plugins: [dir('windows')],
  'Plugins/windows': [file('libmruby_marshal_c_ext_x64.dll')],
  Scenes: [file('Main.tscn')],
  'mruby-ext': [file('dump.c')],
  '.godot': [file('editor_cache.bin')],
  RMProject: [dir('Data')],
  'RMProject/Data': [file('Map001.rvdata2')]
};

const TARGET = '/tmp/medot-rmva';

function installVirtualFs(): string {
  const sourceRoot = normalizePath(CONFIGURED_SOURCE_ROOT);
  coreMocks.invokeMock.mockResolvedValue(CONFIGURED_SOURCE_ROOT);

  fsMocks.readDirMock.mockImplementation(async (absolutePath: string) => {
    const relativeKey = absolutePath === sourceRoot ? '' : absolutePath.slice(sourceRoot.length + 1);
    const entries = VIRTUAL_TREE[relativeKey];
    if (!entries) {
      throw new Error('readDir descended into an unexpected (likely un-pruned) directory: ' + absolutePath);
    }
    return entries;
  });
  fsMocks.readFileMock.mockImplementation(async (absolutePath: string) =>
    new TextEncoder().encode('bytes:' + absolutePath)
  );
  fsMocks.mkdirMock.mockResolvedValue(undefined);
  persistenceMocks.safeWriteFileMock.mockResolvedValue(undefined);
  rmConfMocks.writeRmConfMock.mockResolvedValue('/tmp/medot-rmva/RMProject');

  return sourceRoot;
}

const writtenPaths = (): string[] => persistenceMocks.safeWriteFileMock.mock.calls.map((call) => call[0] as string);
const readDirPaths = (): string[] => fsMocks.readDirMock.mock.calls.map((call) => call[0] as string);
const readFilePaths = (): string[] => fsMocks.readFileMock.mock.calls.map((call) => call[0] as string);

describe('scaffoldRmva', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(globalThis, 'window', {
      value: {
        navigator: {
          platform: 'Linux x86_64'
        }
      },
      configurable: true
    });
  });

  it('copies the runtime-essential marshal DLL as binary bytes', async () => {
    const sourceRoot = installVirtualFs();

    await scaffoldRmva(TARGET);

    const dllCall = persistenceMocks.safeWriteFileMock.mock.calls.find((call) =>
      (call[0] as string).endsWith('Plugins/windows/libmruby_marshal_c_ext_x64.dll')
    );

    expect(dllCall).toBeTruthy();
    expect(dllCall?.[0]).toBe('/tmp/medot-rmva/Plugins/windows/libmruby_marshal_c_ext_x64.dll');
    // Binary copy: a typed-array view (not a string) flows readFile -> writeFile unchanged.
    // ArrayBuffer.isView is used instead of instanceof to dodge jsdom's cross-realm Uint8Array.
    const dllData = dllCall?.[1];
    expect(typeof dllData).not.toBe('string');
    expect(ArrayBuffer.isView(dllData)).toBe(true);
    expect(new TextDecoder().decode(dllData)).toBe(
      'bytes:' + sourceRoot + '/Plugins/windows/libmruby_marshal_c_ext_x64.dll'
    );
    expect(fsMocks.readFileMock).toHaveBeenCalledWith(
      sourceRoot + '/Plugins/windows/libmruby_marshal_c_ext_x64.dll'
    );
    // Parent directory tree is materialized before the file is written.
    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-rmva/Plugins/windows', { recursive: true });
  });

  it('copies the manifest-included runtime files', async () => {
    installVirtualFs();

    await scaffoldRmva(TARGET);

    const written = writtenPaths();
    expect(written).toContain('/tmp/medot-rmva/project.godot');
    expect(written).toContain('/tmp/medot-rmva/icon.svg');
    expect(written).toContain('/tmp/medot-rmva/Game.csproj');
    expect(written).toContain('/tmp/medot-rmva/Scripts/Boot.cs');
    expect(written).toContain('/tmp/medot-rmva/Scenes/Main.tscn');
  });

  it('excludes mruby-ext, .godot, RMProject, and rvdata2 content from the copy', async () => {
    installVirtualFs();

    await scaffoldRmva(TARGET);

    for (const writtenPath of writtenPaths()) {
      // Excluded directories must never appear as a path segment. Note `project.godot`
      // is a legit included file whose name merely contains the substring `.godot`.
      const segments = writtenPath.slice('/tmp/medot-rmva/'.length).split('/');
      expect(segments).not.toContain('mruby-ext');
      expect(segments).not.toContain('.godot');
      expect(segments).not.toContain('RMProject');
      expect(writtenPath.endsWith('.rvdata2')).toBe(false);
    }

    // Excluded subtrees are pruned: the walk never even reads inside them.
    expect(readDirPaths().some((path) => path.includes('mruby-ext'))).toBe(false);
    expect(readDirPaths().some((path) => path.includes('.godot'))).toBe(false);
    expect(readDirPaths().some((path) => path.includes('RMProject'))).toBe(false);
    expect(readFilePaths().some((path) => path.includes('mruby-ext'))).toBe(false);

    // Exclusion wins over inclusion: Scripts/** pulls Boot.cs but drops the .rvdata2 sibling.
    expect(writtenPaths()).not.toContain('/tmp/medot-rmva/Scripts/legacy.rvdata2');
  });

  it('writes rm_conf via the T4 writer and returns a valid rmva GameProject', async () => {
    installVirtualFs();

    const project = await scaffoldRmva(TARGET);

    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledTimes(1);
    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledWith('/tmp/medot-rmva');

    expect(project.projectPath).toBe('/tmp/medot-rmva');
    expect(project.assetConfig.pluginsDir).not.toBe('');
    expect(project.assetConfig.pluginsDir).toBe('/tmp/medot-rmva/Plugins');
    expect(project.assetConfig.dataDir).toBe('/tmp/medot-rmva/RMProject/Data');
    expect(project.assetConfig.tilesetsDir).toBe('/tmp/medot-rmva/RMProject/Graphics');
    expect(project.assetConfig.globalTileSize).toBe(32);
    expect(project.maps).toEqual({});
  });

  it('uses the same RMVA root returned by the configuration writer', async () => {
    installVirtualFs();
    rmConfMocks.writeRmConfMock.mockResolvedValue('/tmp/medot-rmva/custom/Game');

    const project = await scaffoldRmva(TARGET);

    expect(project.assetConfig.dataDir).toBe('/tmp/medot-rmva/custom/Game/Data');
    expect(project.assetConfig.tilesetsDir).toBe('/tmp/medot-rmva/custom/Game/Graphics');
  });

  it('persists editor_project.json at the root with the templateId marker', async () => {
    installVirtualFs();

    const project = await scaffoldRmva(TARGET);

    const configCall = persistenceMocks.safeWriteFileMock.mock.calls.find(
      (call) => (call[0] as string) === '/tmp/medot-rmva/editor_project.json'
    );
    expect(configCall).toBeTruthy();

    // The persisted document must carry templateId:'rmva' so the RMVA menu gate
    // (isRmvaProject) still matches after a close/reopen.
    const persisted = JSON.parse(configCall?.[1] as string) as typeof project;
    expect(persisted.templateId).toBe('rmva');
    expect(persisted).toEqual(project);
  });
});
