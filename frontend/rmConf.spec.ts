import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  mkdirMock: vi.fn(),
  writeTextFileMock: vi.fn()
}));

const coreMocks = vi.hoisted(() => ({
  invokeMock: vi.fn()
}));

const confMocks = vi.hoisted(() => ({
  readRmConfMock: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: fsMocks.mkdirMock,
  writeTextFile: fsMocks.writeTextFileMock
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: coreMocks.invokeMock
}));

vi.mock('./readRmConf', () => ({
  readRmConf: confMocks.readRmConfMock
}));

import { writeRmConf } from './rmConf';

const assetDirectories = [
  ['Graphics', 'Characters'],
  ['Graphics', 'Faces'],
  ['Graphics', 'Battlers'],
  ['Graphics', 'Pictures'],
  ['Graphics', 'Parallaxes'],
  ['Graphics', 'Battlebacks1'],
  ['Graphics', 'Battlebacks2'],
  ['Graphics', 'Animations'],
  ['Graphics', 'System'],
  ['Graphics', 'Titles1'],
  ['Graphics', 'Titles2'],
  ['Graphics', 'Tilesets'],
  ['Audio', 'BGM'],
  ['Audio', 'BGS'],
  ['Audio', 'ME'],
  ['Audio', 'SE']
] as const;

describe('writeRmConf', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    confMocks.readRmConfMock.mockResolvedValue(null);
    Object.defineProperty(globalThis, 'window', {
      value: {
        navigator: {
          platform: 'Linux x86_64'
        }
      },
      configurable: true
    });
  });

  it('writes the parameterized rm_conf.json and scaffolds every asset directory under the fallback root', async () => {
    fsMocks.mkdirMock.mockResolvedValue(undefined);
    coreMocks.invokeMock.mockResolvedValue(undefined);

    await writeRmConf('/tmp/medot-project', { rtpPath: 'D:/RTP' });

    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-project/RMProject/Data', { recursive: true });
    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-project/RMProject/Graphics', { recursive: true });
    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-project/RMProject/Audio', { recursive: true });
    for (const [root, subfolder] of assetDirectories) {
      expect(fsMocks.mkdirMock).toHaveBeenCalledWith(
        `/tmp/medot-project/RMProject/${root}/${subfolder}`,
        { recursive: true }
      );
    }

    expect(coreMocks.invokeMock).toHaveBeenCalledTimes(1);

    const [, args] = coreMocks.invokeMock.mock.calls[0];
    expect(args.path).toBe('/tmp/medot-project/rm_conf.json');
    expect(args.allowedRoot).toBe('/tmp/medot-project');
    const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(args.contents)));

    expect(Object.keys(parsed)).toEqual([
      'rtp_path',
      'legacy_mode',
      'legacy_mode_width',
      'legacy_mode_height',
      'project_path',
      'cn_ver_rmva'
    ]);
    expect(parsed).toEqual({
      rtp_path: 'D:/RTP',
      legacy_mode: false,
      legacy_mode_width: 640,
      legacy_mode_height: 480,
      project_path: '/tmp/medot-project/RMProject',
      cn_ver_rmva: false
    });
    expect(parsed.project_path.startsWith('E:\\Projects')).toBe(false);
    expect(parsed.project_path.startsWith('C:\\')).toBe(false);
  });

  it('scaffolds every asset directory under the configured RMVA root', async () => {
    fsMocks.mkdirMock.mockResolvedValue(undefined);
    coreMocks.invokeMock.mockResolvedValue(undefined);
    confMocks.readRmConfMock.mockResolvedValue({ projectPath: 'custom/Game', rtpPath: '' });

    await writeRmConf('/tmp/medot-project');

    for (const [root, subfolder] of assetDirectories) {
      expect(fsMocks.mkdirMock).toHaveBeenCalledWith(
        `/tmp/medot-project/custom/Game/${root}/${subfolder}`,
        { recursive: true }
      );
    }
  });

  it('can scaffold existing asset directories repeatedly without replacing their contents', async () => {
    fsMocks.mkdirMock.mockResolvedValue(undefined);
    coreMocks.invokeMock.mockResolvedValue(undefined);

    await writeRmConf('/tmp/medot-project');
    await writeRmConf('/tmp/medot-project');

    expect(fsMocks.mkdirMock).toHaveBeenCalledTimes((assetDirectories.length + 3) * 2);
    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-project/RMProject/Graphics/Characters', {
      recursive: true
    });
  });

  it('defaults rtp_path to an empty string', async () => {
    fsMocks.mkdirMock.mockResolvedValue(undefined);
    coreMocks.invokeMock.mockResolvedValue(undefined);

    await writeRmConf('/tmp/medot-project');

    const [, args] = coreMocks.invokeMock.mock.calls[0];
    expect(JSON.parse(new TextDecoder().decode(new Uint8Array(args.contents))).rtp_path).toBe('');
  });
});
