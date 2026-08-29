import { beforeEach, describe, expect, it, vi } from 'vitest';

const fsMocks = vi.hoisted(() => ({
  mkdirMock: vi.fn(),
  writeTextFileMock: vi.fn()
}));

const coreMocks = vi.hoisted(() => ({
  invokeMock: vi.fn()
}));

vi.mock('@tauri-apps/plugin-fs', () => ({
  mkdir: fsMocks.mkdirMock,
  writeTextFile: fsMocks.writeTextFileMock
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: coreMocks.invokeMock
}));

import { writeRmConf } from './rmConf';

describe('writeRmConf', () => {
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

  it('writes the parameterized rm_conf.json and scaffolds RMProject directories', async () => {
    fsMocks.mkdirMock.mockResolvedValue(undefined);
    coreMocks.invokeMock.mockResolvedValue(undefined);

    await writeRmConf('/tmp/medot-project', { rtpPath: 'D:/RTP' });

    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-project/RMProject/Data', { recursive: true });
    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-project/RMProject/Graphics', { recursive: true });
    expect(fsMocks.mkdirMock).toHaveBeenCalledWith('/tmp/medot-project/RMProject/Audio', { recursive: true });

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

  it('defaults rtp_path to an empty string', async () => {
    fsMocks.mkdirMock.mockResolvedValue(undefined);
    coreMocks.invokeMock.mockResolvedValue(undefined);

    await writeRmConf('/tmp/medot-project');

    const [, args] = coreMocks.invokeMock.mock.calls[0];
    expect(JSON.parse(new TextDecoder().decode(new Uint8Array(args.contents))).rtp_path).toBe('');
  });
});
