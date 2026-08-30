import { beforeEach, describe, expect, it, vi } from 'vitest';

const bridgeMocks = vi.hoisted(() => ({ getSourceRootMock: vi.fn() }));

// Mocks the BRIDGE, not `@tauri-apps/api/core`: the source root now comes from
// the template's own config over RPC, so a test that stubbed `invoke` would
// pass no matter which command the code called.
vi.mock('./templateBridge', () => ({ getSourceRoot: bridgeMocks.getSourceRootMock }));

import { RMVA_COPY_MANIFEST, resolveRmvaSourceRoot } from './copyManifest';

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
});

describe('resolveRmvaSourceRoot', () => {
  beforeEach(() => {
    bridgeMocks.getSourceRootMock.mockReset();
  });

  it('returns the path configured in medot.rmva.config.json', async () => {
    bridgeMocks.getSourceRootMock.mockResolvedValueOnce('/opt/RGSS-Godot');
    await expect(resolveRmvaSourceRoot()).resolves.toBe('/opt/RGSS-Godot');
  });

  it.each([
    ['unset', null],
    ['blank', '   ']
  ])('throws an error naming the file to edit when %s', async (_label, configured) => {
    // `mockResolvedValue`, not `...Once`: the assertion below calls the
    // function twice, and a one-shot mock would leave the second call
    // resolving `undefined` and passing for the wrong reason.
    bridgeMocks.getSourceRootMock.mockResolvedValue(configured);
    // Names both the file and the key: an error that only says "not configured"
    // leaves the user hunting for where to set it.
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/medot\.rmva\.config\.json/);
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/sourceRoot/);
  });

  it('surfaces a failing template call instead of silently defaulting', async () => {
    bridgeMocks.getSourceRootMock.mockRejectedValue(new Error('template not running'));
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/template not running/);
  });
});
