import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
// `fileURLToPath` takes the URL string directly: under jsdom the global `URL`
// is jsdom's class, which Node's helper rejects.
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const bridgeMocks = vi.hoisted(() => ({ getSourceRootMock: vi.fn() }));
const fsMocks = vi.hoisted(() => ({ existsMock: vi.fn() }));

// Mocks the BRIDGE, not `@tauri-apps/api/core`: the source root now comes from
// the template's own config over RPC, so a test that stubbed `invoke` would
// pass no matter which command the code called.
vi.mock('./templateBridge', () => ({ getSourceRoot: bridgeMocks.getSourceRootMock }));
vi.mock('@tauri-apps/plugin-fs', () => ({ exists: fsMocks.existsMock }));

import {
  assertRmvaManagedAssemblies,
  RMVA_COPY_MANIFEST,
  RMVA_GODOT_RUN_ASSEMBLY_DIR,
  RMVA_MANAGED_ASSEMBLIES,
  RMVA_MANAGED_DIR,
  resolveRmvaSourceRoot,
  rmvaManagedAssemblyManifest
} from './copyManifest';

describe('RMVA_COPY_MANIFEST', () => {
  it('includes the runtime-essential Windows DLL glob', () => {
    expect(RMVA_COPY_MANIFEST.includeGlobs).toContain('Plugins/windows/*.dll');
  });

  it('excludes template cache and game content paths', () => {
    expect(RMVA_COPY_MANIFEST.excludeGlobs).toContain('mruby-ext/**');
    expect(RMVA_COPY_MANIFEST.excludeGlobs).toContain('.godot/**');
    expect(RMVA_COPY_MANIFEST.excludeGlobs).toContain('**/*.rvdata2');
    expect(RMVA_COPY_MANIFEST.excludeGlobs).toContain('RMProject/**');
  });

  it('carries no hardcoded machine-specific source root', () => {
    expect(RMVA_COPY_MANIFEST).not.toHaveProperty('sourceRoot');
  });

  it('never copies the managed snapshot to the project root', () => {
    // The assemblies belong in Godot's run directory, not beside project.godot.
    expect(RMVA_COPY_MANIFEST.excludeGlobs).toContain(`${RMVA_MANAGED_DIR}/**`);
    expect(RMVA_COPY_MANIFEST.includeGlobs).not.toContain(`${RMVA_MANAGED_DIR}/**`);
  });
});

describe('managed runtime snapshot', () => {
  it('stages the assemblies Godot needs to instantiate GameManager', () => {
    expect(RMVA_MANAGED_ASSEMBLIES).toEqual(expect.arrayContaining([
      'RGSS-Godot.dll',
      'RGSS-Godot.deps.json',
      'RGSS-Godot.runtimeconfig.json',
      'GodotSharp.dll',
      'MRuby.Library.dll',
      'ICSharpCode.SharpZipLib.dll'
    ]));
    // Debug symbols and XML docs are build by-products, not run-time inputs.
    expect(RMVA_MANAGED_ASSEMBLIES.some((name) => name.endsWith('.pdb') || name.endsWith('.xml'))).toBe(false);
    expect(RMVA_GODOT_RUN_ASSEMBLY_DIR).toBe('.godot/mono/temp/bin/Debug');
  });

  it('keeps the build script manifest in sync with the staged assembly list', () => {
    // Two consumers read this set: the scaffold preflight (TypeScript) and the
    // build script (JSON, because it runs outside the bundler). Drift would
    // stage an assembly the preflight does not check, or vice versa.
    const manifestPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'runtime', 'managed-assemblies.json');
    const fromDisk: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
    expect(fromDisk).toEqual([...RMVA_MANAGED_ASSEMBLIES]);
  });

  it('reads the flat managed directory rather than the runtime root', () => {
    const manifest = rmvaManagedAssemblyManifest('/opt/RGSS-Godot');
    expect(manifest.sourceRoot).toBe('/opt/RGSS-Godot/managed');
    expect(manifest.includeGlobs).toEqual([...RMVA_MANAGED_ASSEMBLIES]);
    expect(manifest.excludeGlobs).toEqual([]);
  });

  it('accepts a complete snapshot', async () => {
    fsMocks.existsMock.mockResolvedValue(true);
    await expect(assertRmvaManagedAssemblies('/opt/RGSS-Godot')).resolves.toBeUndefined();
    expect(fsMocks.existsMock).toHaveBeenCalledWith('/opt/RGSS-Godot/managed/RGSS-Godot.dll');
  });

  it('names every missing assembly instead of launching a black screen', async () => {
    fsMocks.existsMock.mockImplementation(async (path: string) => !path.endsWith('RGSS-Godot.dll'));
    await expect(assertRmvaManagedAssemblies('/opt/RGSS-Godot')).rejects.toThrow(/RGSS-Godot\.dll/);
    await expect(assertRmvaManagedAssemblies('/opt/RGSS-Godot')).rejects.toThrow(/compiled RGSS-Godot runtime assemblies/);
  });
});

describe('resolveRmvaSourceRoot', () => {
  beforeEach(() => {
    bridgeMocks.getSourceRootMock.mockReset();
  });

  it('returns the template-provided bundled runtime path', async () => {
    bridgeMocks.getSourceRootMock.mockResolvedValueOnce('/opt/RGSS-Godot');
    await expect(resolveRmvaSourceRoot()).resolves.toBe('/opt/RGSS-Godot');
  });

  it.each([
    ['unset', null],
    ['blank', '   ']
  ])('reports an incomplete template package when %s', async (_label, configured) => {
    // `mockResolvedValue`, not `...Once`: the assertion below calls the
    // function twice, and a one-shot mock would leave the second call
    // resolving `undefined` and passing for the wrong reason.
    bridgeMocks.getSourceRootMock.mockResolvedValue(configured);
    // Names both the file and the key: an error that only says "not configured"
    // leaves the user hunting for where to set it.
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/bundled RGSS-Godot runtime/);
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/Reinstall/);
  });

  it('surfaces a failing template call instead of silently defaulting', async () => {
    bridgeMocks.getSourceRootMock.mockRejectedValue(new Error('template not running'));
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/template not running/);
  });
});
