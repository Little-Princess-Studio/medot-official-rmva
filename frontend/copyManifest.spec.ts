import { describe, expect, it, vi } from 'vitest';

const coreMocks = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({ invoke: coreMocks.invokeMock }));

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
  it('returns the path configured in medot.config.json', async () => {
    coreMocks.invokeMock.mockResolvedValueOnce('/opt/RGSS-Godot');
    await expect(resolveRmvaSourceRoot()).resolves.toBe('/opt/RGSS-Godot');
  });

  it.each([
    ['unset', null],
    ['blank', '   ']
  ])('throws an actionable error when %s', async (_label, configured) => {
    coreMocks.invokeMock.mockResolvedValueOnce(configured);
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/rmvaSourceRoot/);
  });

  it('surfaces a failing backend command instead of silently defaulting', async () => {
    coreMocks.invokeMock.mockRejectedValueOnce(new Error('no such command'));
    await expect(resolveRmvaSourceRoot()).rejects.toThrow(/no such command/);
  });
});
