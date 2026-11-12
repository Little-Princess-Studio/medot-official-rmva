import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setupRmvaRtp } from './rtpResolver';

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
});
