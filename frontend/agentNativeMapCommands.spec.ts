import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { executeToolCall, prepareToolCall } from '@core/agent/capabilities/execution';
import { firstPage, native, projectPath, secondPage, setup } from './agentNativeMapFixture';
import { createRmvaMapTools } from './agentMapTools';
import { applyRmvaMapOrganization, prepareRmvaProject, collectRmvaSaveFiles, readRmvaState } from './projectWorkflow';
import { importMapInfosGraph } from './mapInfos';
import { importRmvaMapGraph } from './importer';
import { marshalEqual } from './marshalEqual';

describe('RMVA native map authoring', () => {
  it('rejects incomplete, duplicate, foreign, and stale sibling orders without publishing a draft', async () => {
    const { apply, owner, store, history } = await setup(false, true);
    await apply([{ op: 'map.create', mapId: 'child', parentId: '1', name: 'Child', width: 1, height: 1 }]);
    const before = await owner.read();

    for (const orderedMapIds of [['7'], ['7', '7'], ['7', 'child'], ['7', 'missing']]) {
      await expect(owner.prepare(before.revision, [{ op: 'map.reorder', parentId: '', orderedMapIds }]))
        .rejects.toThrow('requires every direct child exactly once');
    }
    await expect(owner.prepare(before.revision, [{ op: 'map.reorder', parentId: 'missing', orderedMapIds: ['7'] }]))
      .rejects.toThrow('Map parent is missing');
    expect(await owner.read()).toEqual(before);

    const commands = [{ op: 'map.reorder', parentId: '', orderedMapIds: ['7', '1'] }] as const;
    const prepared = await owner.prepare(before.revision, commands);
    store.project.maps.child.parentId = '';
    await expect(prepared.apply()).rejects.toThrow('revision changed');
    await expect(owner.prepare(before.revision, commands)).rejects.toThrow('revision changed');
    expect([store.project.maps['1'].order, store.project.maps['7'].order]).toEqual([1, 2]);
    expect(history).toHaveLength(1);
  });

  it('reorders root and nested siblings with one shared undo and reopens their native MapInfos order', async () => {
    const { apply, owner, store, sharedHistory, save } = await setup(true, true);
    await apply([
      { op: 'map.create', mapId: 'left', parentId: '1', name: 'Left', order: 8, width: 1, height: 1 },
      { op: 'map.create', mapId: 'right', parentId: '1', name: 'Right', order: 12, width: 1, height: 1 }
    ]);
    await save();
    sharedHistory.clear();
    const before = await owner.read();
    const tool = createRmvaMapTools(projectPath).find(tool => tool.name === 'rmva-support.map.authoring.apply');
    if (!tool) throw new Error('Missing native authoring tool');

    const receipt = await executeToolCall(prepareToolCall(tool, { expectedRevision: before.revision, commands: [
      { op: 'map.reorder', parentId: '', orderedMapIds: ['7', '1'] },
      { op: 'map.reorder', parentId: '1', orderedMapIds: ['right', 'left'] }
    ] }));
    expect(receipt).toMatchObject({ state: 'confirmed', persistence: 'memory' });
    expect(await sharedHistory.undo()).toBe(true);
    expect(sharedHistory.canUndo.value).toBe(false);
    expect(await owner.read()).toEqual(before);
    expect(await sharedHistory.redo()).toBe(true);
    await save();

    const { state } = await readRmvaState(projectPath);
    const left = state.mapIds.left;
    const right = state.mapIds.right;
    expect(state.mapIds).toEqual({ '1': 1, '7': 7, left: 2, right: 3 });
    const file = join(projectPath, 'RMProject', 'Data', 'MapInfos.rvdata2');
    const infos = importMapInfosGraph(await native.invoke?.('parse-json', file) as Record<string, unknown>);
    expect(infos.entries).toMatchObject({
      '1': { parentId: 0, order: 2, _rmvaOpaque: { '@foreign_map_info': 'preserve' } },
      '7': { parentId: 0, order: 1 },
      [left]: { parentId: 1, order: 12 },
      [right]: { parentId: 1, order: 8 }
    });
    // Use the same MapInfos hydration as project open for maps without editor tree metadata.
    const reopened = { ...store.project, maps: Object.fromEntries(Object.entries(store.project.maps).map(([id, map]) => {
      const { name: _name, parentId: _parent, order: _order, ...content } = map;
      return [id, content];
    })) };
    applyRmvaMapOrganization(reopened, importMapInfosGraph(state.graphs['MapInfos.rvdata2']).entries, state.mapIds);
    expect(reopened.maps).toMatchObject({
      '1': { parentId: '', order: 2 }, '7': { parentId: '', order: 1 },
      left: { parentId: '1', order: 12 }, right: { parentId: '1', order: 8 }
    });
  }, 120_000);

  it('rejects invalid batches and intervening map or event document edits before staging', async () => {
    const { owner, service, store, history } = await setup();
    const original = await owner.read();
    await expect(owner.prepare(original.revision, [
      { op: 'event.create', mapId: '1', eventId: 'new', name: 'New', x: 1, y: 1 },
      { op: 'event.move', mapId: '1', eventId: '1', x: 1, y: 1 }
    ])).rejects.toThrow('occupied');
    expect(await owner.read()).toEqual(original);
    expect(service.getPendingSummary()).toEqual({ pendingEdits: 0, deletionMarkers: 0 });
    const prepared = await owner.prepare(original.revision, [{ op: 'page.remove', mapId: '1', eventId: '1', documentId: firstPage }]);
    const doc = await service.loadEventData(secondPage);
    if (!doc) throw new Error('Second fixture page missing');
    await service.saveEventData(secondPage, { ...doc, metadata: { ...doc.metadata, name: 'Concurrent edit' } });
    await expect(prepared.apply()).rejects.toThrow('revision changed');
    expect(store.project.maps['1'].events['1'].pageCount).toBe(2);
    expect(service.getPendingSummary()).toEqual({ pendingEdits: 1, deletionMarkers: 0 });
    expect(history).toHaveLength(0);
  });

  it('undoes and redoes map, placement, and page changes in one history entry', async () => {
    const { apply, service, store, history } = await setup();
    const before = await service.loadEventData(firstPage);
    const placed = await apply([
      { op: 'map.create', mapId: 'dungeon', name: 'Dungeon', width: 3, height: 2, parentId: '1' },
      { op: 'event.create', mapId: 'dungeon', eventId: 'gate', name: 'Gate', x: 1, y: 1 },
      { op: 'page.add', mapId: 'dungeon', eventId: 'gate' },
      { op: 'page.move', mapId: 'dungeon', eventId: 'gate', documentId: 'mapdungeon-evgate-p1', to: 0 },
      { op: 'page.remove', mapId: '1', eventId: '1', documentId: firstPage }
    ]);
    expect(history).toHaveLength(1);
    expect(store.project.maps.dungeon.events.gate.pages?.map(page => page.documentId)).toEqual(['mapdungeon-evgate-p1', 'mapdungeon-evgate-p0']);
    expect(await service.loadEventData(firstPage)).toBeNull();
    expect((await placed.read()).fields).toEqual(placed.after.fields);
    await history[0].undo();
    expect(store.project.maps.dungeon).toBeUndefined();
    expect(await service.loadEventData(firstPage)).toEqual(before);
    expect(await service.loadEventData('mapdungeon-evgate-p0')).toBeNull();
    await history[0].redo();
    expect(await service.loadEventData(firstPage)).toBeNull();
    expect(store.project.maps.dungeon.events.gate).toMatchObject({ nativeEventId: 1, nativeEventName: 'Gate' });
    await apply([{ op: 'event.delete', mapId: 'dungeon', eventId: 'gate' }, { op: 'map.delete', mapId: 'dungeon' }]);
    expect(store.project.maps.dungeon).toBeUndefined();
    await apply([{ op: 'map.create', mapId: 'next', name: 'Next', width: 1, height: 1 }]);
    expect(store.project.maps.next.formatData?.rmvaMapId).toBe(3);
    await expect(apply([{ op: 'map.create', mapId: '7', name: 'Reserved orphan number', width: 1, height: 1 }])).resolves.toBeDefined();
    expect(store.project.maps['7'].formatData?.rmvaMapId).toBe(4);
  });

  it('round-trips reordered native pages and opaque origin through Marshal save and reopen', async () => {
    const { apply, service, store } = await setup(true);
    const original = await service.loadEventData(secondPage);
    await apply([
      { op: 'map.update', mapId: '1', name: 'Origin renamed', properties: { displayName: 'Cellar', scrollType: 2 } },
      { op: 'map.create', mapId: 'annex', name: 'Annex', width: 3, height: 2 },
      { op: 'event.move', mapId: '1', eventId: '1', x: 1, y: 1 },
      { op: 'event.create', mapId: 'annex', eventId: 'chest', name: 'Chest', x: 2, y: 1 },
      { op: 'page.move', mapId: '1', eventId: '1', documentId: secondPage, to: 0 },
      { op: 'page.add', mapId: '1', eventId: '1' },
      { op: 'page.remove', mapId: '1', eventId: '1', documentId: firstPage }
    ]);
    const context = { project: JSON.parse(JSON.stringify(store.project)), eventEntries: await service.collectSerializedEntries(), databaseEntries: [] };
    const plan = await collectRmvaSaveFiles(context);
    for (const file of plan) await fs.writeFile(file.path, file.contents);
    const nativeData = join(projectPath, 'RMProject', 'Data');
    const graph = await native.invoke?.('parse-json', join(nativeData, 'Map001.rvdata2')) as Record<string, unknown>;
    const reopened = importRmvaMapGraph('Map001.rvdata2', graph);
    expect(reopened.imported._rmvaOpaque).toMatchObject({ '@unknown_map': 'keep', '@display_name': 'Cellar', '@scroll_type': 2 });
    expect(reopened.imported.events[0]).toMatchObject({ x: 1, y: 1, triggerType: 'Auto', pageCount: 2, _rmvaEvent: { ivars: { '@foreign_event': 42 } } });
    expect(reopened.eventPages[0][0]).toMatchObject({ code: 999, parameters: ['opaque'], __rmvaGraph: { ivars: { '@native_tag': 97 } } });
    const retained = (await prepareRmvaProject(context)).maps.find(map => map.mapId === '1')?.imported.events[0]._rmvaEvent;
    expect(retained?.ivars).toMatchObject({ '@pages': { items: [{ ivars: { '@custom_page': { items: ['retained'] }, '@trigger': 4 } }, expect.any(Object)] } });
    expect(marshalEqual(original?.templateData?.page, (await service.loadEventData(secondPage))?.templateData?.page)).toBe(true);
    const infos = importMapInfosGraph(await native.invoke?.('parse-json', join(nativeData, 'MapInfos.rvdata2')) as Record<string, unknown>);
    expect(infos.entries['1']).toMatchObject({ name: 'Origin renamed', _rmvaOpaque: { '@foreign_map_info': 'preserve' } });
    const annex = importRmvaMapGraph('Map002.rvdata2', await native.invoke?.('parse-json', join(nativeData, 'Map002.rvdata2')) as Record<string, unknown>);
    expect(annex.imported).toMatchObject({ width: 3, height: 2 });
    expect(annex.imported.layers).toHaveLength(4);
    expect(annex.imported.events[0]).toMatchObject({ eventId: '1', x: 2, y: 1, _rmvaEvent: { ivars: { '@seed_event': 123 } } });
  }, 120_000);

  it('restores deleted event and MapInfo origins after intervening Marshal saves', async () => {
    const { apply, service, sharedHistory, save } = await setup(true, true);
    const readGraph = async (name: string) => await native.invoke?.('parse-json', join(projectPath, 'RMProject', 'Data', name)) as Record<string, unknown>;
    const beforeMap = await readGraph('Map001.rvdata2');
    const beforeInfos = await readGraph('MapInfos.rvdata2');
    const beforeDocument = await service.loadEventData(secondPage);

    await apply([{ op: 'event.delete', mapId: '1', eventId: '1' }]);
    await save();
    expect(importRmvaMapGraph('Map001.rvdata2', await readGraph('Map001.rvdata2')).imported.events).toEqual([]);
    expect(await service.loadEventData(secondPage)).toBeNull();
    expect(await sharedHistory.undo()).toBe(true);
    await save();
    const restoredMap = await readGraph('Map001.rvdata2');
    expect(marshalEqual(beforeMap, restoredMap)).toBe(true);
    expect(await service.loadEventData(secondPage)).toEqual(beforeDocument);
    expect(await sharedHistory.redo()).toBe(true);
    await save();
    expect(importRmvaMapGraph('Map001.rvdata2', await readGraph('Map001.rvdata2')).imported.events).toEqual([]);
    expect(await sharedHistory.undo()).toBe(true);
    await save();

    await apply([{ op: 'map.delete', mapId: '1' }]);
    await save();
    expect(Object.keys(importMapInfosGraph(await readGraph('MapInfos.rvdata2')).entries)).toEqual(['7']);
    expect(await service.loadEventData(secondPage)).toBeNull();
    expect(await sharedHistory.undo()).toBe(true);
    await save();
    expect(marshalEqual(beforeInfos, await readGraph('MapInfos.rvdata2'))).toBe(true);
    expect(marshalEqual(beforeMap, await readGraph('Map001.rvdata2'))).toBe(true);
    expect(await service.loadEventData(secondPage)).toEqual(beforeDocument);
  }, 120_000);
});
