import { beforeEach, describe, expect, it, vi } from 'vitest';

const confMocks = vi.hoisted(() => ({ readRmConfMock: vi.fn() }));

vi.mock('./readRmConf', () => ({ readRmConf: confMocks.readRmConfMock }));

import { resolveRmvaProjectRoot } from './rmvaProjectRoot';

describe('resolveRmvaProjectRoot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(globalThis, 'window', {
      value: { navigator: { platform: 'Linux x86_64' } },
      configurable: true
    });
  });

  it.each([
    ['missing configuration', null],
    ['an empty project_path', { projectPath: '   ' }]
  ])('falls back to RMProject for %s', async (_case, conf) => {
    confMocks.readRmConfMock.mockResolvedValue(conf);

    await expect(resolveRmvaProjectRoot('/game')).resolves.toBe('/game/RMProject');
  });

  it('falls back to RMProject when configuration reading fails', async () => {
    confMocks.readRmConfMock.mockRejectedValue(new Error('unreadable'));

    await expect(resolveRmvaProjectRoot('/game')).resolves.toBe('/game/RMProject');
  });

  it('resolves a relative project_path from the outer project root', async () => {
    confMocks.readRmConfMock.mockResolvedValue({ projectPath: 'runtime/Game' });

    await expect(resolveRmvaProjectRoot('/game')).resolves.toBe('/game/runtime/Game');
  });

  it('keeps an absolute project_path inside the outer project root', async () => {
    confMocks.readRmConfMock.mockResolvedValue({ projectPath: '/game/custom/RMProject' });

    await expect(resolveRmvaProjectRoot('/game')).resolves.toBe('/game/custom/RMProject');
  });

  it('falls back safely when project_path escapes the outer project root', async () => {
    confMocks.readRmConfMock.mockResolvedValue({ projectPath: '../outside' });

    await expect(resolveRmvaProjectRoot('/game')).resolves.toBe('/game/RMProject');
  });

  it('handles Windows absolute project_path case-insensitively', async () => {
    Object.defineProperty(globalThis, 'window', {
      value: { navigator: { platform: 'Win32' } },
      configurable: true
    });
    confMocks.readRmConfMock.mockResolvedValue({ projectPath: 'c:/Games/demo/RMProject' });

    await expect(resolveRmvaProjectRoot('C:/Games/demo')).resolves.toBe('c:\\Games\\demo\\RMProject');
  });
});
