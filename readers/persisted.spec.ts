// @vitest-environment node
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { parseOfflineReaderInput, parseOfflineReaderOutput } from '../../../src/workspace/offlineReaderContract';
import { read } from './persisted';

type Input = Parameters<typeof read>[0];
const file = (relativePath: string, value: unknown): Input['files'][number] => {
  const content = JSON.stringify(value);
  return { relativePath, content, sha256: createHash('sha256').update(content).digest('hex') };
};
const project = { workspaceId: '00000000-0000-4000-8000-000000000001', projectInstanceId: '00000000-0000-4000-8000-000000000002' };
const input = (kind: string, ...files: Input['files']) => parseOfflineReaderInput({ readerContractMajor: 1,
  project, providerId: 'rmva-support', kind, dataFormatVersion: 'medot-json.v1', files });
async function readValidated(request: Input) {
  const parsed = parseOfflineReaderInput(request);
  return parseOfflineReaderOutput(await read(parsed), parsed);
}

const page = file('data/events/map2-ev7-p0.event.json', {
  metadata: { id: 'map2-ev7-p0', name: 'Bridge keeper', version: 1, createdAt: '2025-01-02T00:00:00Z', updatedAt: '2025-01-02T00:00:00Z' },
  logic: { nodes: [{ id: 'if-1', type: 'rmva.if', data: { type: 'rmva.if', params: {} }, children: { nodes: [{ id: 'text-2', type: 'rmva.text',
    data: { type: 'rmva.text', params: { text: 'Pass, friend.', __rmvaRun: [{ code: 101, indent: 1, parameters: ['', 0, 0, 2] }, { code: 401, indent: 1, parameters: ['Pass, friend.'] }] } } }], edges: [] } }], edges: [] },
  templateData: { page: { __class: 'RPG::Event::Page', ivars: { '@trigger': 0 } } }
});

describe('RMVA saved projections', () => {
  it('keeps map editor key separate from native map ID and preserves the per-page identity', async () => {
    const map = file('data/maps/folder/bridge.map.json', { name: 'Bridge', width: 1, height: 1, tileSize: 32, tilesetId: 3,
      layers: [{ name: 'z0', data: [[0]] }], events: { '7': { x: 0, y: 0, triggerType: 'Action', eventId: '7', pageCount: 1,
        pages: [{ pageIndex: 0, documentId: 'map2-ev7-p0', triggerType: 'Action', hasCondition: false }] } }, formatData: { rmvaMapId: 2 } });
    expect((await readValidated(input('map', map))).summaries).toMatchObject([{ locator: { objectKey: 'folder/bridge', hints: { nativeMapId: 2 } }, title: 'Bridge' }]);
    expect((await readValidated(input('event', page))).summaries).toMatchObject([{ locator: { objectKey: 'map2-ev7-p0', hints: {
      nativeMapId: '2', nativeEventId: '7', pageIndex: '0'
    } }, title: 'Bridge keeper' }]);
    expect((await readValidated(input('text', page))).summaries).toMatchObject([{
      locator: { objectKey: '["map2-ev7-p0","text-2","text"]' }, summary: 'Pass, friend.'
    }]);
  });

  it('reads mapped actor records without claiming native data was parsed', async () => {
    const actors = file('data/database/actors.json', { '9': { id: 9, name: 'Deleted Actor', __deleted: true }, '17': { id: 17, name: 'Ralph', nickname: '', note: '', classId: 1, initialLevel: 1,
      maxLevel: 99, characterName: 'Actor1', faceIndex: 0, equips: [1, 0, 0, 0, 0] } });
    // Deliberately JSON-shaped to prove dispatch is based on the saved path/format,
    // not on the raw file content looking parseable to JSON.parse.
    const raw = file('RMProject/Data/Actors.rvdata2', { '5': { id: 5, name: 'Not a projection' } });
    const result = await readValidated(input('database', raw, actors));
    expect(result.summaries).toMatchObject([{ locator: { objectKey: '["actors","17"]', hints: { nativeId: 17 } }, title: 'Ralph' }]);
    expect(result.summaries).toHaveLength(1);
    expect(result.partialReasons).toEqual(['rmvaNativeUnsupported']);
    expect((await readValidated(input('database', raw))).summaries).toEqual([]);
    await expect(read({ ...input('database', raw), dataFormatVersion: 'rvdata2.v1' })).rejects.toMatchObject({ code: 'unsupportedInput' });
  });
});
