import { describe, expect, it, vi } from 'vitest';
import { configureRtpSeed } from './rtpSeed';
import { mapRmvaTable } from './mapper';

const mocks = vi.hoisted(() => ({ readDir: vi.fn() }));
vi.mock('@tauri-apps/plugin-fs', () => ({ readDir: mocks.readDir }));

describe('new game RTP tileset references', () => {
  it('uses installed sheets in their native slots and exposes them in editor data', async () => {
    mocks.readDir.mockResolvedValue(['World_A1.png', 'Outside_A1.png', 'Outside_A2.png', 'Outside_B.png', 'Outside_A2.txt'].map((name) => ({ name, isFile: true })));
    const seed = { 'Tilesets.rvdata2': { __class: 'Array', items: [null, { __class: 'RPG::Tileset', ivars: { '@id': 1 } }] } };
    await configureRtpSeed(seed, '/rtp');
    const table = mapRmvaTable('tilesets', seed['Tilesets.rvdata2']);
    expect(table.rows['1'].tilesetNames).toEqual(['Outside_A1', 'Outside_A2', '', '', '', 'Outside_B', '', '', '']);
  });
});
