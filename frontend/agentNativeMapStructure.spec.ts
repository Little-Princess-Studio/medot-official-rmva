import { firstPage, projectPath, secondPage, setup } from './agentNativeMapFixture';
import { promises as fs } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it, vi } from 'vitest';
import * as tauri from '@tauri-apps/api/core';
import { contentRevision, markOperationsPersisted, runEditOperation } from '@core/agent/editOperations';
import { executeToolCall, prepareToolCall } from '@core/agent/capabilities/execution';
import { createMapOwnerTools } from '@core/agent/mapOwnerTools';
import type { ProjectSaveContext } from '@core/plugins/core/projectHooks';
import { createRmvaMapTools } from './agentMapTools';
import { importRmvaMapGraph } from './importer';
import { exportRmvaMap } from './mapExport';
import { collectRmvaSaveFiles, prepareRmvaProject } from './projectWorkflow';
import { parseRvdata2, serializeRvdata2Bytes } from './templateBridge';
import { pageGraph } from './database/eventPage';

const nativeFile = (name: string) => join(projectPath, 'RMProject', 'Data', `${name}.rvdata2`);
const start = (startMapId: number, startX: number, startY: number) => ({ startMapId, startX, startY });

it('preserves native bytes on rename and all four plane positions after resize, save, export, and reopen', async () => {
  const { apply, captureSave, save, store } = await setup(true);
  const mapId = '1';
  const fileName = 'Map001.rvdata2';
  const original = await fs.readFile(nativeFile('Map001'));
  const rename = createMapOwnerTools(projectPath).find(tool => tool.name === 'map.layers.apply');
  if (!rename) throw new Error('Missing map layer authoring tool');
  const names = ['Ground', 'Objects', 'Above', 'Overlay'];
  await executeToolCall(prepareToolCall(rename, {
    mapId, expectedRevision: await contentRevision(store.project.maps[mapId]),
    commands: names.map((name, index) => ({ op: 'rename', index, name }))
  }));
  const renamed = captureSave();
  const renamePlan = await collectRmvaSaveFiles({ ...renamed, eventEntries: await renamed.eventEntries });
  expect(renamePlan.some(file => file.path.split(/[\\/]/).pop() === fileName)).toBe(false);
  await save(renamed);
  expect(await fs.readFile(nativeFile('Map001'))).toEqual(original);

  await apply([{ op: 'map.resize', mapId, width: 3, height: 2 }]);
  const resized = captureSave();
  const context: ProjectSaveContext = { ...resized, eventEntries: await resized.eventEntries };
  const prepared = await prepareRmvaProject(context);
  const [map] = prepared.maps;
  const exported = join(projectPath, 'export', 'Data', fileName);
  const invoke = tauri.invoke;
  const batch = vi.spyOn(tauri, 'invoke').mockImplementation(async (command, args) => {
    if (command !== 'template_export_batch') return invoke(command, args);
    if (!args || typeof args !== 'object' || !('files' in args) || !Array.isArray(args.files)) throw new Error('Missing export files');
    const [file] = args.files;
    if (args.files.length !== 1 || !file || typeof file !== 'object' || !('path' in file) || file.path !== exported
      || !('payload' in file) || !file.payload || typeof file.payload !== 'object' || !('jsonGraph' in file.payload)) {
      throw new Error('Invalid native map export');
    }
    await fs.mkdir(dirname(file.path), { recursive: true });
    await fs.writeFile(file.path, await serializeRvdata2Bytes(file.payload.jsonGraph));
    return invoke('template_invoke', { method: 'parse_rvdata2', params: { path: exported } });
  });
  try {
    await exportRmvaMap(map.imported, mapId, exported, join(projectPath, 'export'));
  } finally {
    batch.mockRestore();
  }
  await save(resized);
  const persistence = await vi.importActual<typeof import('@core/services/persistence')>('@core/services/persistence');
  vi.doMock('@core/services/persistence', () => persistence);
  const { buildProjectSavePlan } = await import('@core/services/projectSave');
  vi.doUnmock('@core/services/persistence');
  const editorPlan = buildProjectSavePlan({ ...context, currentMapId: mapId,
    conditionEntry: { path: join(projectPath, 'data', 'conditions.json'), contents: '{}' } });
  const editorMapPath = join(store.project.assetConfig.dataDir, `${mapId}.map.json`);
  const editorMap = editorPlan.getFiles().find(file => file.path.replace(/\\/g, '/') === editorMapPath.replace(/\\/g, '/'));
  if (!editorMap) throw new Error('Missing editor map in save plan');
  await fs.writeFile(editorMap.path, editorMap.contents);

  const expectedPlanes = [[[11, 12, 0], [13, 14, 0]], [[21, 22, 0], [23, 24, 0]], [[31, 32, 0], [33, 34, 0]],
    [[0xc303, 0x4310, 0], [0x0412, 0x8308, 0]]];
  for (const path of [nativeFile('Map001'), exported]) {
    const reopened = importRmvaMapGraph(fileName, await parseRvdata2<Record<string, unknown>>(path)).imported;
    expect(reopened).toMatchObject({ width: 3, height: 2, _rmvaOpaque: { '@unknown_map': 'keep' } });
    expect(reopened.layers.map(layer => layer.data.map(row => row.map(value => value & 0xffff)))).toEqual(expectedPlanes);
  }
  expect(JSON.parse(await fs.readFile(editorMap.path, 'utf8'))).toMatchObject({ width: 3, height: 2,
    layers: names.map(name => ({ name })) });
}, 120_000);

it('rejects a crop that would hide an event or current player start without publishing earlier commands', async () => {
  const { owner, history } = await setup();
  const before = await owner.read();
  const resize = { op: 'map.resize', mapId: '1', width: 1, height: 1 } as const;

  await expect(owner.prepare(before.revision, [{ op: 'event.move', mapId: '1', eventId: '1', x: 0, y: 1 }, resize])).rejects.toThrow('hide a native map event');
  await expect(owner.prepare(before.revision, [resize])).rejects.toThrow('hide the player start');
  expect(await owner.read()).toEqual(before);
  expect(history).toHaveLength(0);
});

it('rejects a prepared mixed edit when the live System location changes before apply', async () => {
  const { owner, database, store, history } = await setup();
  const before = await owner.read();
  const prepared = await owner.prepare(before.revision, [
    { op: 'map.resize', mapId: '1', width: 3, height: 3 }, { op: 'map.playerStart', mapId: '1', x: 2, y: 2 }
  ]);

  database.setRow('system', '1', { ...database.getRow('system', '1'), ...start(1, 0, 0) });
  await expect(prepared.apply()).rejects.toThrow('revision changed');

  expect(store.project.maps['1']).toMatchObject({ width: 2, height: 2 });
  expect(history).toHaveLength(0);
});

it('does not publish a structural edit into an open map gesture', async () => {
  const { owner, sharedHistory, store } = await setup();
  const prepared = await owner.prepare((await owner.read()).revision, [{ op: 'map.resize', mapId: '1', width: 3, height: 3 }]);
  sharedHistory.beginGesture();

  await expect(prepared.apply()).rejects.toThrow('Map history is busy');

  expect(store.project.maps['1']).toMatchObject({ width: 2, height: 2 });
});

it('saves a resized map and native player start as one reversible edit with opaque data intact', async () => {
  const { apply, database, history, sharedHistory, save, store } = await setup(true, true);
  const systemBytes = await fs.readFile(nativeFile('System'));
  const siblingBytes = await fs.readFile(nativeFile('Map007'));
  const properties = { tilesetId: 2, parallaxName: 'Fog', parallaxLoopX: true, parallaxLoopY: true, parallaxSx: -5, parallaxSy: 6,
    parallaxShow: true, encounters: [{ troopId: 2, weight: 7, regionSet: [3, 6] }], autoplayBgm: true, bgm: { name: 'Rain', volume: 70, pitch: 90 } } as const;

  // The editor key is deliberately not the native numeric map ID.
  const second = store.project.maps['7'];
  delete store.project.maps['7'];
  store.project.maps.camp = second;
  const edit = await apply([
    { op: 'map.playerStart', mapId: 'camp', x: 0, y: 1 },
    { op: 'map.resize', mapId: '1', width: 3, height: 1 },
    { op: 'map.properties', mapId: '1', properties }
  ]);
  expect(history).toHaveLength(1);
  expect((await edit.read()).fields).toEqual(edit.after.fields);
  expect(await sharedHistory.undo()).toBe(true);
  expect(database.getRow('system', '1')).toMatchObject(start(1, 1, 1));
  expect(store.project.maps['1']).toMatchObject({ width: 2, height: 2, tilesetId: 1 });
  expect(await sharedHistory.redo()).toBe(true);
  await save();

  const map = importRmvaMapGraph('Map001.rvdata2', await parseRvdata2(nativeFile('Map001'))).imported;
  expect(map.layers.map(layer => layer.data.map(row => row.map(value => value & 0xffff)))).toEqual([[[11, 12, 0]], [[21, 22, 0]], [[31, 32, 0]], [[0xc303, 0x4310, 0]]]);
  expect(map).toMatchObject({ width: 3, height: 1, tilesetId: 2, events: [{ x: 0, y: 0 }], _rmvaOpaque: {
    '@unknown_map': 'keep', '@parallax_name': 'Fog', '@parallax_loop_x': true, '@parallax_loop_y': true,
    '@parallax_sx': -5, '@parallax_sy': 6, '@parallax_show': true,
    '@encounter_list': { items: [{ ivars: { '@troop_id': 2, '@weight': 7, '@region_set': { items: [3, 6] } } }] },
    '@autoplay_bgm': true, '@bgm': { ivars: { '@name': 'Rain', '@volume': 70, '@pitch': 90 } }
  } });
  expect(await parseRvdata2(nativeFile('System'))).toMatchObject({ ivars: {
    '@start_map_id': 7, '@start_x': 0, '@start_y': 1, '@system_opaque': { items: ['preserve'] }, '@game_title': 'Test title'
  } });
  expect(await fs.readFile(nativeFile('Map007'))).toEqual(siblingBytes);

  expect(await sharedHistory.undo()).toBe(true);
  await save();
  expect(await fs.readFile(nativeFile('System'))).toEqual(systemBytes);
  // Marshal can reorder ivars after an edit and undo; assert stable bytes on an unchanged save.
  const undoneMap = await fs.readFile(nativeFile('Map001'));
  const restored = importRmvaMapGraph('Map001.rvdata2', await parseRvdata2(nativeFile('Map001'))).imported;
  expect(restored.layers.map(layer => layer.data.map(row => row.map(value => value & 0xffff)))).toEqual([[[11, 12], [13, 14]], [[21, 22], [23, 24]], [[31, 32], [33, 34]], [[0xc303, 0x4310], [0x0412, 0x8308]]]);
  expect(restored._rmvaOpaque['@parallax_name'] ?? '').toBe('');
  await save();
  expect(await fs.readFile(nativeFile('Map001'))).toEqual(undoneMap);
}, 120_000);

it('acknowledges only the start tuple written by the captured native save, even when a newer edit is live', async () => {
  const { owner, save, captureSave } = await setup(true, true);
  const edit = async (mapId: string, x: number) => {
    const expectedRevision = (await owner.read()).revision;
    const command = { op: 'map.playerStart', mapId, x, y: 0 } as const;
    return runEditOperation(projectPath, { tool: 'rmva-support.map.authoring.apply', request: { expectedRevision, commands: [command] },
      prepare: () => owner.prepare(expectedRevision, [command]) });
  };
  const first = await edit('7', 0);
  const snapshot = captureSave();
  const newer = await edit('1', 1);
  const matchers: Parameters<NonNullable<ProjectSaveContext['acknowledgeOperation']>>[0][] = [];

  await save(snapshot, matcher => matchers.push(matcher));

  expect(await matchers[0](first)).toBe(true);
  expect(await matchers[0](newer)).toBe(false);
  expect(await parseRvdata2(nativeFile('System'))).toMatchObject({ ivars: { '@start_map_id': 7, '@start_x': 0, '@start_y': 0 } });
  await markOperationsPersisted(projectPath, matchers[0]);
  const receipts = await Promise.all([first, newer].map(({ operationId }) => fs.readFile(join(projectPath, '.medot', 'agent', 'operations', `${operationId}.receipt.json`), 'utf8')));
  expect(receipts.map(text => JSON.parse(text).persistence)).toEqual(['persisted', 'memory']);
}, 120_000);

it('returns per-page event graphics in map.authoring.read', async () => {
  const { owner, service } = await setup();
  const graphics = [
    { documentId: firstPage, name: '$claude-4dir-walk', index: 2, direction: 4, pattern: 1 },
    { documentId: secondPage, name: 'Actor1', index: 5, direction: 6, pattern: 0 }
  ];
  for (const entry of graphics) {
    const document = await service.loadEventData(entry.documentId);
    if (!document) throw new Error(`Missing fixture event document ${entry.documentId}`);
    const page = pageGraph(document.templateData?.page);
    const graphic = pageGraph(page?.ivars?.['@graphic'], page);
    if (!page || !graphic?.ivars) throw new Error(`Missing fixture page graphic ${entry.documentId}`);
    page.ivars = { ...page.ivars, '@graphic': { ...graphic, ivars: {
      ...graphic.ivars, '@character_name': entry.name, '@character_index': entry.index,
      '@direction': entry.direction, '@pattern': entry.pattern
    } } };
    document.templateData = { ...document.templateData, page };
    await service.saveEventData(entry.documentId, document);
  }
  const snapshot = await owner.read();
  const event = snapshot.maps.find(map => map.mapId === '1')?.events.find(entry => entry.eventId === '1');
  expect(event?.pages).toEqual([
    { pageIndex: 0, documentId: firstPage,
      graphic: { characterName: '$claude-4dir-walk', characterIndex: 2, direction: 4, pattern: 1, tileId: 0 } },
    { pageIndex: 1, documentId: secondPage,
      graphic: { characterName: 'Actor1', characterIndex: 5, direction: 6, pattern: 0, tileId: 0 } }
  ]);
});

it('rejects an out-of-range or non-UI property at the authoring boundary', async () => {
  const { owner } = await setup();
  const tools = createRmvaMapTools(projectPath);
  const apply = tools.find(tool => tool.name === 'rmva-support.map.authoring.apply');
  if (!apply) throw new Error('Missing native authoring tool');
  const expectedRevision = (await owner.read()).revision;

  for (const properties of [{ parallaxSx: 33 }, { rawIvars: { '@script': 'value' } }, { encounters: [{ troopId: 1, weight: 1, regionSet: [64] }] }]) {
    expect(() => prepareToolCall(apply, { expectedRevision, commands: [{ op: 'map.properties', mapId: '1', properties }] })).toThrow();
  }
  expect((await owner.read()).revision).toBe(expectedRevision);
});
