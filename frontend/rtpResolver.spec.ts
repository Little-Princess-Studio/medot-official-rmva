import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  browseRmvaRtpDirectory,
  detectRmvaRtp,
  isSelfContainedRmvaProject,
  resolveProjectRtpPath,
  setupRmvaRtp,
  validateRmvaRtpPath
} from './rtpResolver';

const mocks = vi.hoisted(() => ({ detect: vi.fn(), choose: vi.fn(), exists: vi.fn(), readText: vi.fn(), readDir: vi.fn() }));
vi.mock('./templateBridge', () => ({ detectRtpPath: mocks.detect }));
vi.mock('@core/services/dialogSystem', () => ({ openDirectoryDialog: mocks.choose }));
vi.mock('@tauri-apps/plugin-fs', () => ({ exists: mocks.exists, readTextFile: mocks.readText, readDir: mocks.readDir }));

describe('creation RTP setup', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.exists.mockResolvedValue(false);
    mocks.readDir.mockResolvedValue([{ name: 'Outside_A1.png', isFile: true }]);
    mocks.detect.mockResolvedValue('/installed');
  });

  it('uses a validated installation without asking the user', async () => {
    expect(await setupRmvaRtp()).toBe('/installed');
    expect(mocks.choose).not.toHaveBeenCalled();
  });

  it('asks for a usable RTP when automatic detection fails', async () => {
    mocks.detect.mockRejectedValue(new Error('not installed'));
    mocks.choose.mockResolvedValue('/manual');
    expect(await setupRmvaRtp()).toBe('/manual');
  });

  it.each([null, '/invalid'])('rejects cancelled or invalid manual directory %s', async (selection) => {
    mocks.detect.mockRejectedValue(new Error('not installed'));
    mocks.choose.mockResolvedValue(selection);
    mocks.readDir.mockRejectedValue(new Error('missing'));
    await expect(setupRmvaRtp()).rejects.toThrow(selection === null ? 'cancelled' : 'not an RPG Maker');
  });

  it('does not misread the next ini line as an empty RTP name for a self-contained import', async () => {
    mocks.exists.mockResolvedValue(true);
    mocks.readText.mockResolvedValue('[Game]\nRTP=\nLibrary=System\\RGSS300.dll');
    expect(await setupRmvaRtp('/game')).toBeNull();
    expect(mocks.detect).not.toHaveBeenCalled();
    expect(mocks.choose).not.toHaveBeenCalled();
  });

  it('detects the imported game declared RTP and prompts when its registry path is unusable', async () => {
    mocks.exists.mockResolvedValue(true);
    mocks.readText.mockResolvedValue('[Game]\nRTP=CustomRtp\nLibrary=System\\RGSS300.dll');
    mocks.detect.mockResolvedValue('/missing');
    mocks.choose.mockResolvedValue('/manual');
    mocks.readDir.mockImplementation(async (path: string) => {
      if (path.includes('missing')) throw new Error('missing');
      return [{ name: 'Outside_A1.png', isFile: true }];
    });
    expect(await setupRmvaRtp('/game')).toBe('/manual');
    expect(mocks.detect).toHaveBeenCalledWith('CustomRtp');
  });

  it('detects installed, missing, and self-contained RTP states without opening the directory dialog', async () => {
    expect(await detectRmvaRtp()).toEqual({ kind: 'found', rtpPath: '/installed', rtpName: 'RPGVXAce' });
    expect(mocks.choose).not.toHaveBeenCalled();

    mocks.detect.mockResolvedValue('');
    expect(await detectRmvaRtp()).toEqual({ kind: 'missing', rtpName: 'RPGVXAce' });
    expect(mocks.choose).not.toHaveBeenCalled();

    mocks.exists.mockResolvedValue(true);
    mocks.readText.mockResolvedValue('[Game]\nRTP=\n');
    expect(await detectRmvaRtp('/self-contained')).toEqual({ kind: 'self-contained' });
    expect(await isSelfContainedRmvaProject('/self-contained')).toBe(true);
    expect(mocks.choose).not.toHaveBeenCalled();
  });

  it('does not enable RTP to compensate for missing local tilesets when RTP is empty', async () => {
    mocks.exists.mockResolvedValue(true);
    mocks.readText.mockResolvedValue('[Game]\nRTP=\n');
    mocks.readDir.mockResolvedValue([]);
    mocks.detect.mockResolvedValue('');

    expect(await isSelfContainedRmvaProject('/empty-tilesets')).toBe(true);
    expect(await detectRmvaRtp('/empty-tilesets')).toEqual({ kind: 'self-contained' });
    expect(await resolveProjectRtpPath('/empty-tilesets', '/installed')).toBe('');
    expect(mocks.detect).not.toHaveBeenCalled();
  });

  it('keeps the configured RTP for a game that declares an RTP dependency', async () => {
    mocks.exists.mockResolvedValue(true);
    mocks.readText.mockResolvedValue('[Game]\nRTP=RPGVXAce\n');
    expect(await resolveProjectRtpPath('/game', '/installed')).toBe('/installed');
  });

  it('imports a readable game without an RTP key without requesting an installation', async () => {
    mocks.exists.mockResolvedValue(true);
    mocks.readText.mockResolvedValue('[Game]\nScripts=Data\\Scripts.rvdata2\n');
    expect(await setupRmvaRtp('/game')).toBeNull();
    expect(mocks.detect).not.toHaveBeenCalled();
    expect(mocks.choose).not.toHaveBeenCalled();
  });

  it('validates candidate RTP paths without opening a dialog and normalizes Browse picks', async () => {
    expect(await validateRmvaRtpPath('   ')).toEqual({ valid: false, reason: 'empty' });
    expect(await validateRmvaRtpPath('  /valid-rtp  ')).toEqual({ valid: true, rtpPath: '/valid-rtp' });

    mocks.readDir.mockResolvedValueOnce([{ name: 'readme.txt', isFile: true }]);
    expect(await validateRmvaRtpPath('/no-images')).toEqual({ valid: false, reason: 'invalid' });
    expect(mocks.choose).not.toHaveBeenCalled();

    mocks.choose.mockResolvedValueOnce(null);
    expect(await browseRmvaRtpDirectory()).toBeNull();
    mocks.choose.mockResolvedValueOnce('  /picked-rtp  ');
    expect(await browseRmvaRtpDirectory()).toBe('/picked-rtp');
  });
});
