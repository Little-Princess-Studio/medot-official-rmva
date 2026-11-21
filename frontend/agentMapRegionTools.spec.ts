import { projectPath, setup } from './agentNativeMapFixture';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMapOwnerTools } from '@core/agent/mapOwnerTools';
import { contentRevision } from '@core/agent/editOperations';
import { prepareToolCall, executeToolCall } from '@core/agent/capabilities/execution';
import { createRmvaMapTools } from './agentMapTools';
import { importRmvaMapGraph } from './importer';
import { parseRvdata2 } from './templateBridge';

it('fills matching region IDs across differing packed bits and saves only changes to the region mask', async () => {
  const { store, sharedHistory, save } = await setup(true);
  const tools = createRmvaMapTools(projectPath);
  const read = tools.find(tool => tool.name === 'rmva-support.map.regions.read');
  const fill = tools.find(tool => tool.name === 'rmva-support.map.regions.fill');
  if (!read || !fill) throw new Error('Missing region tools');
  const mapId = '1', start = { x: 0, y: 0 }, end = { x: 1, y: 1 };
  const snapshot = await read.invoke({ mapId, start, end });
  expect(snapshot).toMatchObject({ cells: [{ ...start, regionId: 3 }, { x: 1, y: 0, regionId: 3 }, { x: 0, y: 1, regionId: 4 }, { ...end, regionId: 3 }] });
  if (!snapshot || typeof snapshot !== 'object' || !('revision' in snapshot)) throw new Error('Missing region revision');

  await executeToolCall(prepareToolCall(fill, { mapId, expectedRevision: snapshot.revision, start: end, regionId: 12 }));
  await save();

  const graph = await parseRvdata2<Record<string, unknown>>(join(projectPath, 'RMProject', 'Data', 'Map001.rvdata2'));
  expect(importRmvaMapGraph('Map001.rvdata2', graph).imported.layers[3].data.map(row => row.map(value => value & 0xffff))).toEqual([[0xcc03, 0x4c10], [0x0412, 0x8c08]]);
  expect(await sharedHistory.undo()).toBe(true);
  expect(store.project.maps[mapId].layers[3].data.map(row => row.map(value => value & 0xffff))).toEqual([[0xc303, 0x4310], [0x0412, 0x8308]]);
}, 120_000);

it('permits the masked rectangle while public tile gestures cannot write the packed plane', async () => {
  const { store } = await setup();
  const tools = createRmvaMapTools(projectPath);
  const read = tools.find(tool => tool.name === 'rmva-support.map.regions.read');
  const rectangle = tools.find(tool => tool.name === 'rmva-support.map.regions.rectangle');
  const raw = createMapOwnerTools(projectPath).find(tool => tool.name === 'map.tiles.rectangle');
  if (!read || !rectangle || !raw) throw new Error('Missing rectangle tools');
  const mapId = '1', start = { x: 1, y: 1 }, end = { x: 0, y: 1 };
  const snapshot = await read.invoke({ mapId, start, end });
  if (!snapshot || typeof snapshot !== 'object' || !('revision' in snapshot)) throw new Error('Missing region revision');
  const request = { mapId, expectedRevision: snapshot.revision, start, end };

  await expect(executeToolCall(prepareToolCall(raw, { ...request, brush: 0, layer: 3 }))).rejects.toThrow('protected');
  await executeToolCall(prepareToolCall(rectangle, { ...request, regionId: 0 }));

  expect(store.project.maps[mapId].layers[3].data).toEqual([[0xc303, 0x4310], [0x0012, 0x8008]]);
});

it('reads and edits regions on the packed fourth plane after a layer rename', async () => {
  const { store } = await setup();
  const mapId = '1';
  const map = store.project.maps[mapId];
  const layers = createMapOwnerTools(projectPath).find(tool => tool.name === 'map.layers.apply');
  const tools = createRmvaMapTools(projectPath);
  const read = tools.find(tool => tool.name === 'rmva-support.map.regions.read');
  const apply = tools.find(tool => tool.name === 'rmva-support.map.regions.apply');
  if (!layers || !read || !apply) throw new Error('Missing layer or region tools');
  await executeToolCall(prepareToolCall(layers, { mapId, expectedRevision: await contentRevision(map), commands: [
    { op: 'rename', index: 0, name: 'shadow' }, { op: 'rename', index: 3, name: 'Overlay' }
  ] }));
  const point = { x: 0, y: 0 };

  const snapshot = await read.invoke({ mapId, start: point, end: point });
  expect(snapshot).toMatchObject({ cells: [{ ...point, regionId: 3 }] });
  if (!snapshot || typeof snapshot !== 'object' || !('revision' in snapshot)) throw new Error('Missing region revision');
  await executeToolCall(prepareToolCall(apply, { mapId, expectedRevision: snapshot.revision, cells: [{ ...point, regionId: 5 }] }));

  expect(map.layers[0]).toMatchObject({ name: 'shadow', data: [[11, 12], [13, 14]] });
  expect(map.layers[3]).toMatchObject({ name: 'Overlay', data: [[0xc503, 0x4310], [0x0412, 0x8308]] });
});
