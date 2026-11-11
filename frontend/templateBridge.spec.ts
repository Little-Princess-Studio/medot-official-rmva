import { beforeEach, describe, expect, it, vi } from 'vitest';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn()
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: tauriMocks.invoke
}));

import {
  detectRtpPath,
  dumpRvdata2,
  dumpRvdata2Batch,
  getSourceRoot,
  parseRvdata2
} from './templateBridge';

describe('templateBridge transport', () => {
  beforeEach(() => {
    tauriMocks.invoke.mockReset();
    tauriMocks.invoke.mockResolvedValue(undefined);
  });

  it('routes a single graph through the generic template export batch', async () => {
    const graph = { __class: 'RPG::Map', ivars: {} };

    await dumpRvdata2('Data/Map001.rvdata2', graph, 'Data');

    expect(tauriMocks.invoke).toHaveBeenCalledTimes(1);
    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_export_batch', {
      templateId: 'rmva',
      method: 'dump_rvdata2_serialize',
      files: [{ path: 'Data/Map001.rvdata2', payload: { jsonGraph: graph } }],
      allowedRoot: 'Data'
    });
  });

  it('maps every batch file payload without altering order', async () => {
    const first = { __class: 'RPG::Map', ivars: { '@width': 4 } };
    const second = { __class: 'RPG::System', ivars: {} };

    await dumpRvdata2Batch([
      { path: 'Data/Map001.rvdata2', jsonGraph: first },
      { path: 'Data/System.rvdata2', jsonGraph: second }
    ], '/project');

    expect(tauriMocks.invoke).toHaveBeenCalledTimes(1);
    expect(tauriMocks.invoke).toHaveBeenCalledWith('template_export_batch', {
      templateId: 'rmva',
      method: 'dump_rvdata2_serialize',
      files: [
        { path: 'Data/Map001.rvdata2', payload: { jsonGraph: first } },
        { path: 'Data/System.rvdata2', payload: { jsonGraph: second } }
      ],
      allowedRoot: '/project'
    });
  });

  it('routes template methods through the template_invoke envelope', async () => {
    tauriMocks.invoke
      .mockResolvedValueOnce('/rtp/Graphics')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ __class: 'RPG::Map' });

    await detectRtpPath('RPGVXAce');
    await getSourceRoot();
    await parseRvdata2('Data/Map001.rvdata2');

    expect(tauriMocks.invoke).toHaveBeenNthCalledWith(1, 'template_invoke', {
      templateId: 'rmva',
      method: 'detect_rtp_path',
      params: { rtpName: 'RPGVXAce' }
    });
    expect(tauriMocks.invoke).toHaveBeenNthCalledWith(2, 'template_invoke', {
      templateId: 'rmva',
      method: 'get_source_root',
      params: {}
    });
    expect(tauriMocks.invoke).toHaveBeenNthCalledWith(3, 'template_invoke', {
      templateId: 'rmva',
      method: 'parse_rvdata2',
      params: { path: 'Data/Map001.rvdata2' }
    });
  });
});
