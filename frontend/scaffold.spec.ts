import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  mkdirMock: vi.fn(),
  existsMock: vi.fn(),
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
const workflowMocks = vi.hoisted(() => ({ initialize: vi.fn(), seed: vi.fn() }));
const rtpMocks = vi.hoisted(() => ({ setup: vi.fn(), configure: vi.fn(), validate: vi.fn(), selfContained: vi.fn() }));
vi.mock('./rtpResolver', () => ({ setupRmvaRtp: rtpMocks.setup, validateRmvaRtpPath: rtpMocks.validate, isSelfContainedRmvaProject: rtpMocks.selfContained }));
vi.mock('./rtpSeed', () => ({ configureRtpSeed: rtpMocks.configure }));
vi.mock('./projectWorkflow', () => ({ initializeRmvaProject: workflowMocks.initialize }));
vi.mock('./templateBridge', () => ({ readRmvaDefaultProject: workflowMocks.seed, getSourceRoot: vi.fn() }));

const copyManifestMocks = vi.hoisted(() => ({ resolveRmvaSourceRootMock: vi.fn() }));

// The scaffolder resolves its source root through the backend at call time.
const CONFIGURED_SOURCE_ROOT = '/opt/RGSS-Godot';

vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: fsMocks.existsMock,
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

vi.mock('./copyManifest', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./copyManifest')>();
  return {
    ...actual,
    resolveRmvaSourceRoot: copyManifestMocks.resolveRmvaSourceRootMock
  };
});

import { scaffoldRmva, scaffoldRmvaGodot, stageRmvaManagedAssemblies } from './scaffold';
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
    dir('managed'),
    file('project.godot'),
    file('icon.svg'),
    file('Game.csproj')
  ],
  // Prebuilt `dotnet build` output shipped by the template package. The PDB is
  // present on purpose: it must not be staged into the project.
  managed: [
    file('RGSS-Godot.dll'),
    file('RGSS-Godot.deps.json'),
    file('RGSS-Godot.runtimeconfig.json'),
    file('GodotSharp.dll'),
    file('GodotSharpEditor.dll'),
    file('MRuby.Library.dll'),
    file('ICSharpCode.SharpZipLib.dll'),
    file('MeltySynth.dll'),
    file('RGSS-Godot.pdb')
  ],
  Scripts: [file('Boot.cs'), file('legacy.rvdata2')],
  Plugins: [dir('windows'), dir('midi')],
  'Plugins/windows': [file('libmruby_marshal_c_ext_x64.dll'), dir('audio')],
  'Plugins/windows/audio': [file('ffmpeg.exe'), file('LICENSE.txt')],
  'Plugins/midi': [file('TimGM6mb.sf2'), file('GPL-2.0.txt')],
  Scenes: [file('Main.tscn')],
  'mruby-ext': [file('dump.c')],
  '.godot': [file('editor_cache.bin')],
  RMProject: [dir('Data')],
  'RMProject/Data': [file('Map001.rvdata2')]
};

const TARGET = '/tmp/medot-rmva';

function installVirtualFs(): string {
  const sourceRoot = normalizePath(CONFIGURED_SOURCE_ROOT);
  copyManifestMocks.resolveRmvaSourceRootMock.mockResolvedValue(CONFIGURED_SOURCE_ROOT);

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
  // Only the managed snapshot exists; the project target does not yet.
  fsMocks.existsMock.mockImplementation(async (path: string) => path.includes('/managed/'));
  persistenceMocks.safeWriteFileMock.mockResolvedValue(undefined);
  rmConfMocks.writeRmConfMock.mockResolvedValue('/tmp/medot-rmva/RMProject');
  workflowMocks.seed.mockResolvedValue({ installationPath: '/installed/VX Ace', files: {} });

  return sourceRoot;
}

const writtenPaths = (): string[] => persistenceMocks.safeWriteFileMock.mock.calls.map((call) => call[0] as string);
const readDirPaths = (): string[] => fsMocks.readDirMock.mock.calls.map((call) => call[0] as string);
const readFilePaths = (): string[] => fsMocks.readFileMock.mock.calls.map((call) => call[0] as string);

describe('scaffoldRmva (data-only base stage)', () => {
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
    fsMocks.mkdirMock.mockResolvedValue(undefined);
    fsMocks.existsMock.mockResolvedValue(false);
    persistenceMocks.safeWriteFileMock.mockResolvedValue(undefined);
    rmConfMocks.writeRmConfMock.mockResolvedValue('/tmp/medot-rmva/RMProject');
    workflowMocks.seed.mockResolvedValue({ installationPath: '/installed/VX Ace', files: { 'Scripts.rvdata2': [4, 8, 255], 'Map001.rvdata2': [4, 8, 17] } });
    rtpMocks.setup.mockResolvedValue(null);
    rtpMocks.validate.mockImplementation(async (candidate: string) => {
      const trimmed = candidate.trim();
      if (!trimmed) return { valid: false, reason: 'empty' as const };
      return { valid: true, rtpPath: trimmed };
    });
    rtpMocks.selfContained.mockResolvedValue(false);
  });

  it('writes rm_conf via the T4 writer and returns a valid rmva GameProject', async () => {
    const project = await scaffoldRmva(TARGET);

    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledTimes(1);
    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledWith('/tmp/medot-rmva');

    expect(project.projectPath).toBe('/tmp/medot-rmva');
    expect(project.assetConfig.pluginsDir).not.toBe('');
    expect(project.assetConfig.pluginsDir).toBe('/tmp/medot-rmva/Plugins');
    expect(project.assetConfig.dataDir).toBe('/tmp/medot-rmva/data/maps');
    expect(project.assetConfig.tilesetsDir).toBe('/tmp/medot-rmva/RMProject/Graphics');
    expect(project.assetConfig.globalTileSize).toBe(32);
    expect(project.maps).toEqual({});
    expect(workflowMocks.seed).toHaveBeenCalledOnce();
    expect(workflowMocks.initialize).toHaveBeenCalledWith(project);
    expect(persistenceMocks.safeWriteFileMock).toHaveBeenCalledWith(`${TARGET}/RMProject/Data/Scripts.rvdata2`, new Uint8Array([4, 8, 255]), TARGET);
    expect(persistenceMocks.safeWriteFileMock).toHaveBeenCalledWith(`${TARGET}/RMProject/Data/Map001.rvdata2`, new Uint8Array([4, 8, 17]), TARGET);
  });

  it('uses the same RMVA root returned by the configuration writer', async () => {
    rmConfMocks.writeRmConfMock.mockResolvedValue('/tmp/medot-rmva/custom/Game');

    const project = await scaffoldRmva(TARGET);

    expect(project.assetConfig.dataDir).toBe('/tmp/medot-rmva/data/maps');
    expect(project.assetConfig.tilesetsDir).toBe('/tmp/medot-rmva/custom/Game/Graphics');
  });

  it('persists detected RTP while retaining the complete default project tileset data', async () => {
    rtpMocks.setup.mockResolvedValue('/rtp');
    const project = await scaffoldRmva(TARGET);
    expect(project.rtpPath).toBe('/rtp');
    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledWith(TARGET, { rtpPath: '/rtp' });
    expect(rtpMocks.configure).not.toHaveBeenCalled();
  });

  it('refuses a missing complete default game before writing any destination', async () => {
    workflowMocks.seed.mockRejectedValue(new Error('Select a VX Ace installation with a complete default game'));
    await expect(scaffoldRmva(TARGET)).rejects.toThrow('complete default game');
    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();
    expect(persistenceMocks.safeWriteFileMock).not.toHaveBeenCalled();
  });

  it('creates from the displayed installation path without replacing its scripts with a preview', async () => {
    await scaffoldRmva(TARGET, { backendEngineId: null, source: { id: 'new', options: { installationPath: '/chosen/VX Ace' } } });
    expect(workflowMocks.seed).toHaveBeenCalledWith('/chosen/VX Ace');
    expect(persistenceMocks.safeWriteFileMock).toHaveBeenCalledWith(`${TARGET}/RMProject/Data/Scripts.rvdata2`, new Uint8Array([4, 8, 255]), TARGET);
  });

  it('uses the visibly selected RTP path instead of detecting another installation', async () => {
    rtpMocks.validate.mockResolvedValue({ valid: true, rtpPath: '/visible/RTP' });
    const project = await scaffoldRmva(TARGET, { backendEngineId: null, source: { id: 'new', options: { rtpPath: '/visible/RTP' } } });
    expect(rtpMocks.setup).not.toHaveBeenCalled();
    expect(project.rtpPath).toBe('/visible/RTP');
    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledWith(TARGET, { rtpPath: '/visible/RTP' });
  });

  it('rejects invalid displayed RTP before writing project files', async () => {
    rtpMocks.validate.mockResolvedValue({ valid: false, reason: 'invalid' });
    await expect(scaffoldRmva(TARGET, { backendEngineId: null, source: { id: 'new', options: { rtpPath: '/invalid' } } })).rejects.toThrow('不是有效');
    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();
    expect(rtpMocks.setup).not.toHaveBeenCalled();
  });

  it('does not write a destination when RTP selection is cancelled', async () => {
    rtpMocks.setup.mockRejectedValue(new Error('RTP selection was cancelled'));
    await expect(scaffoldRmva(TARGET)).rejects.toThrow('cancelled');
    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();
    expect(persistenceMocks.safeWriteFileMock).not.toHaveBeenCalled();
  });

  it.each([
    ['without options', undefined],
    ['with an explicit null engine', { backendEngineId: null }],
    ['even when the caller names the Godot engine', { backendEngineId: 'godot-rmva' }]
  ])('never resolves the source root or copies runtime files %s', async (_label, options) => {
    copyManifestMocks.resolveRmvaSourceRootMock.mockRejectedValue(
      new Error('the base stage must not touch the RGSS-Godot source root')
    );

    const project = await scaffoldRmva(TARGET, options);

    expect(project.templateId).toBe('rmva');
    expect(copyManifestMocks.resolveRmvaSourceRootMock).not.toHaveBeenCalled();
    expect(fsMocks.readDirMock).not.toHaveBeenCalled();
    expect(fsMocks.readFileMock).not.toHaveBeenCalled();
    expect(writtenPaths()).not.toContain('/tmp/medot-rmva/project.godot');
    expect(writtenPaths()).not.toContain('/tmp/medot-rmva/editor_project.json');
  });

  it('refuses nonempty targets before writing configuration or copying files', async () => {
    fsMocks.existsMock.mockResolvedValue(true);
    fsMocks.readDirMock.mockResolvedValue([file('important.txt')]);
    await expect(scaffoldRmva(TARGET)).rejects.toThrow('must be empty');
    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();
  });

  it.each(['/game', '/game/new-project', '/game/folder/../new-project'])('refuses importing into the source or its subtree %s', async (target) => {
    await expect(scaffoldRmva(target, { backendEngineId: null, source: { id: 'import', path: '/game' } })).rejects.toThrow('outside the source');
    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();
  });

  it('copies complete native assets and runtime bytes while excluding Medot metadata and caches', async () => {
    fsMocks.readDirMock.mockImplementation(async (path: string) => {
      if (path === '/game') return [file('Game.exe'), file('Game.ini'), file('Game.rvproj2'), dir('Data'), dir('Graphics'), dir('System'), dir('.medot'), dir('.godot'), file('editor_project.json')];
      if (path === '/game/Data') return [file('Actors.rvdata2'), file('Scripts.rvdata2')];
      if (path === '/game/Graphics') return [file('Iconset.png')];
      if (path === '/game/System') return [file('RGSS300.dll')];
      throw new Error(`Unexpected source traversal ${path}`);
    });
    fsMocks.readFileMock.mockResolvedValue(new Uint8Array([0, 255, 17]));
    await scaffoldRmva(TARGET, { backendEngineId: null, source: { id: 'import', path: '/game' } });
    expect(writtenPaths()).toEqual(expect.arrayContaining([
      `${TARGET}/RMProject/Game.exe`, `${TARGET}/RMProject/Game.ini`, `${TARGET}/RMProject/Game.rvproj2`,
      `${TARGET}/RMProject/Data/Actors.rvdata2`, `${TARGET}/RMProject/Data/Scripts.rvdata2`,
      `${TARGET}/RMProject/Graphics/Iconset.png`, `${TARGET}/RMProject/System/RGSS300.dll`
    ]));
    expect(writtenPaths().some((path) => path.includes('.medot') || path.includes('.godot') || path.endsWith('editor_project.json'))).toBe(false);
    expect(workflowMocks.initialize).toHaveBeenCalled();
    expect(workflowMocks.seed).not.toHaveBeenCalled();
  });

  it('refuses symbolic links instead of traversing a source alias into the target', async () => {
    fsMocks.readDirMock.mockResolvedValue([{ ...dir('linked'), isSymlink: true }]);
    await expect(scaffoldRmva(TARGET, { backendEngineId: null, source: { id: 'import', path: '/game' } })).rejects.toThrow('symbolic link');
  });

  it('honors explicit source.options.rtpPath without redetecting or overriding the displayed choice', async () => {
    rtpMocks.setup.mockResolvedValue('/auto-detected-rtp');
    rtpMocks.validate.mockResolvedValue({ valid: true, rtpPath: '/chosen/rtp' });

    const project = await scaffoldRmva(TARGET, {
      backendEngineId: null,
      source: { id: 'new', options: { rtpPath: '  /chosen/rtp  ' } }
    });

    expect(rtpMocks.setup).not.toHaveBeenCalled();
    expect(rtpMocks.validate).toHaveBeenCalledWith('  /chosen/rtp  ');
    expect(project.rtpPath).toBe('/chosen/rtp');
    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledWith(TARGET, { rtpPath: '/chosen/rtp' });
    expect(rtpMocks.configure).not.toHaveBeenCalled();
  });

  it('rejects invalid or empty explicit source.options.rtpPath before writing any project files', async () => {
    rtpMocks.validate.mockResolvedValueOnce({ valid: false, reason: 'invalid' });

    await expect(
      scaffoldRmva(TARGET, {
        backendEngineId: null,
        source: { id: 'new', options: { rtpPath: '/bad-rtp' } }
      })
    ).rejects.toThrow('Graphics/Tilesets');

    expect(rtpMocks.setup).not.toHaveBeenCalled();
    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();
    expect(persistenceMocks.safeWriteFileMock).not.toHaveBeenCalled();
  });

  it('allows new games without RTP and rejects disabling a declared import dependency', async () => {
    const created = await scaffoldRmva(TARGET, {
        backendEngineId: null,
        source: { id: 'new', options: { rtpPath: null } }
      });
    expect(created.rtpPath).toBeUndefined();
    expect(persistenceMocks.safeWriteFileMock).toHaveBeenCalledWith(expect.stringContaining('Game.ini'), expect.stringContaining('RTP=\n'), TARGET);
    expect(rtpMocks.setup).not.toHaveBeenCalled();
    vi.clearAllMocks();

    rtpMocks.selfContained.mockResolvedValueOnce(false);
    await expect(
      scaffoldRmva(TARGET, {
        backendEngineId: null,
        source: { id: 'import', path: '/game', options: { rtpPath: null } }
      })
    ).rejects.toThrow('external RPG Maker VX Ace RTP');
    expect(rtpMocks.setup).not.toHaveBeenCalled();
    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();

    rtpMocks.selfContained.mockResolvedValueOnce(true);
    fsMocks.readDirMock.mockResolvedValue([file('Game.ini')]);
    fsMocks.readFileMock.mockResolvedValue(new Uint8Array([1, 2, 3]));
    const imported = await scaffoldRmva(TARGET, {
      backendEngineId: null,
      source: { id: 'import', path: '/game', options: { rtpPath: null } }
    });
    expect(rtpMocks.setup).not.toHaveBeenCalled();
    expect(imported.rtpPath).toBeUndefined();
    expect(rmConfMocks.writeRmConfMock).toHaveBeenCalledWith(TARGET);
  });
});

describe('scaffoldRmvaGodot (engine stage)', () => {
  it('configures and selects the Godot executable resolved during creation', async () => {
    installVirtualFs();
    const project = await scaffoldRmva(TARGET);
    await scaffoldRmvaGodot(TARGET, project, { backendEngineId: 'godot-rmva', engineOptions: { executable: '/engine/Godot' } });
    expect(project.settings).toMatchObject({ lastRunTargetId: 'rmva-godot', runtimeExecutables: { 'rmva-godot': '/engine/Godot' } });
  });
  it('copies the template-provided runtime without a user sourceRoot option', async () => {
    installVirtualFs();
    const project = await scaffoldRmva(TARGET);
    await scaffoldRmvaGodot(TARGET, project);
    expect(copyManifestMocks.resolveRmvaSourceRootMock).toHaveBeenCalledOnce();
    expect(writtenPaths()).toContain('/tmp/medot-rmva/project.godot');
  });
  beforeEach(() => {
    vi.clearAllMocks();
    workflowMocks.seed.mockResolvedValue({ installationPath: '/installed/VX Ace', files: {} });
    fsMocks.existsMock.mockResolvedValue(false);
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
    const project = await scaffoldRmva(TARGET);
    persistenceMocks.safeWriteFileMock.mockClear();

    await scaffoldRmvaGodot(TARGET, project);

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
    const project = await scaffoldRmva(TARGET);
    persistenceMocks.safeWriteFileMock.mockClear();

    await scaffoldRmvaGodot(TARGET, project);

    const written = writtenPaths();
    expect(written).toContain('/tmp/medot-rmva/project.godot');
    expect(written).toContain('/tmp/medot-rmva/icon.svg');
    expect(written).toContain('/tmp/medot-rmva/Game.csproj');
    expect(written).toContain('/tmp/medot-rmva/Scripts/Boot.cs');
    expect(written).toContain('/tmp/medot-rmva/Scenes/Main.tscn');
  });

  it('excludes mruby-ext, .godot, RMProject, and rvdata2 content from the copy', async () => {
    installVirtualFs();
    const project = await scaffoldRmva(TARGET);
    persistenceMocks.safeWriteFileMock.mockClear();

    await scaffoldRmvaGodot(TARGET, project);

    const runAssemblyPrefix = '/tmp/medot-rmva/.godot/mono/temp/bin/Debug/';
    for (const writtenPath of writtenPaths()) {
      // The managed assemblies are staged into Godot's run directory by design;
      // every other write must stay outside `.godot`.
      if (writtenPath.startsWith(runAssemblyPrefix)) continue;
      // Excluded directories must never appear as a path segment. Note `project.godot`
      // is a legit included file whose name merely contains the substring `.godot`.
      const segments = writtenPath.slice('/tmp/medot-rmva/'.length).split('/');
      expect(segments).not.toContain('mruby-ext');
      expect(segments).not.toContain('.godot');
      expect(segments).not.toContain('RMProject');
      expect(segments).not.toContain('managed');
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

  it('stages the compiled managed runtime into Godot\'s run assembly directory', async () => {
    const sourceRoot = installVirtualFs();
    const project = await scaffoldRmva(TARGET);
    persistenceMocks.safeWriteFileMock.mockClear();

    await scaffoldRmvaGodot(TARGET, project);

    const runDir = '/tmp/medot-rmva/.godot/mono/temp/bin/Debug';
    const assemblyCall = persistenceMocks.safeWriteFileMock.mock.calls.find(
      (call) => call[0] === `${runDir}/RGSS-Godot.dll`
    );
    expect(assemblyCall).toBeTruthy();
    // Byte-preserving: the assembly must be identical to the snapshot, since a
    // truncated or text-decoded DLL makes Godot report a load failure.
    expect(ArrayBuffer.isView(assemblyCall?.[1])).toBe(true);
    expect(new TextDecoder().decode(assemblyCall?.[1])).toBe(
      'bytes:' + sourceRoot + '/managed/RGSS-Godot.dll'
    );
    expect(fsMocks.readFileMock).toHaveBeenCalledWith(sourceRoot + '/managed/RGSS-Godot.dll');
    expect(fsMocks.mkdirMock).toHaveBeenCalledWith(runDir, { recursive: true });

    const written = writtenPaths();
    for (const resource of ['Plugins/windows/audio/ffmpeg.exe', 'Plugins/windows/audio/LICENSE.txt', 'Plugins/midi/TimGM6mb.sf2', 'Plugins/midi/GPL-2.0.txt']) {
      expect(written).toContain(`${TARGET}/${resource}`);
    }
    for (const name of ['RGSS-Godot.deps.json', 'RGSS-Godot.runtimeconfig.json', 'GodotSharp.dll', 'GodotSharpEditor.dll', 'MRuby.Library.dll', 'ICSharpCode.SharpZipLib.dll', 'MeltySynth.dll']) {
      expect(written).toContain(`${runDir}/${name}`);
    }
    // Build by-products and the source-only managed tree stay out of the project.
    expect(written).not.toContain(`${runDir}/RGSS-Godot.pdb`);
    expect(written.some((path) => path === '/tmp/medot-rmva/managed' || path.startsWith('/tmp/medot-rmva/managed/'))).toBe(false);
  });

  it('restages the compiled runtime into an existing project without recreating it', async () => {
    // Existing source-created projects need the corrected package assemblies
    // without losing their own files, so staging must be callable on its own.
    const sourceRoot = installVirtualFs();
    persistenceMocks.safeWriteFileMock.mockClear();
    fsMocks.readDirMock.mockClear();

    await stageRmvaManagedAssemblies(TARGET, sourceRoot);

    const runDir = '/tmp/medot-rmva/.godot/mono/temp/bin/Debug';
    expect(writtenPaths()).toContain(`${runDir}/RGSS-Godot.dll`);
    expect(writtenPaths()).toContain(`${runDir}/RGSS-Godot.runtimeconfig.json`);
    // Only the managed snapshot is read; the runtime tree is not recopied.
    expect(readDirPaths()).toEqual([sourceRoot + '/managed']);
    expect(writtenPaths().some((path) => path === '/tmp/medot-rmva/project.godot')).toBe(false);
  });

  it('fails before any write when the package lacks a compiled runtime assembly', async () => {
    installVirtualFs();
    const project = await scaffoldRmva(TARGET);
    persistenceMocks.safeWriteFileMock.mockClear();
    fsMocks.readDirMock.mockClear();
    // Simulate a package built without the managed snapshot (or a partial one).
    fsMocks.existsMock.mockImplementation(async (path: string) =>
      path.includes('/managed/') && !path.endsWith('RGSS-Godot.dll')
    );

    await expect(scaffoldRmvaGodot(TARGET, project)).rejects.toThrow(/RGSS-Godot\.dll/);

    expect(persistenceMocks.safeWriteFileMock).not.toHaveBeenCalled();
    expect(fsMocks.readDirMock).not.toHaveBeenCalled();
  });

  it('does not rewrite rm_conf or the editor project config', async () => {
    installVirtualFs();
    const project = await scaffoldRmva(TARGET);
    rmConfMocks.writeRmConfMock.mockClear();
    persistenceMocks.safeWriteFileMock.mockClear();

    await scaffoldRmvaGodot(TARGET, project);

    expect(rmConfMocks.writeRmConfMock).not.toHaveBeenCalled();
    expect(writtenPaths()).not.toContain('/tmp/medot-rmva/editor_project.json');
  });
});
