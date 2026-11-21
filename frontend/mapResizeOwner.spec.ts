import { beforeEach, expect, it, vi } from 'vitest';
import { setup, projectPath } from './agentNativeMapFixture';
import { contentRevision } from '@core/agent/editOperations';
import { prepareMapResize } from '@core/services/mapCommands';
import { projectMapHistory } from '@core/services/mapHistoryOwner';
import { registerRmvaMapResizeOwner } from './mapResizeOwner';

const registered = vi.hoisted(() => ({ active: true, plugin: { id: 'rmva-support', contributes: { projectTemplates: [{ id: 'native-authoring-test' }] } } }));
vi.mock('@core/plugins/core/PluginRegistry', () => ({ pluginRegistry: { getAllPlugins: () => registered.active ? [registered.plugin] : [], getPlugin: () => registered.active ? registered.plugin : undefined } }));
beforeEach(() => { registered.active = true; });

it('routes shared resize through native player-start protection and one undo transaction', async () => {
  const { store } = await setup();
  registerRmvaMapResizeOwner();
  const map = store.project.maps['1'];
  await expect(prepareMapResize({ id: '1', width: 1, height: 1, expectedRevision: await contentRevision(map) })).rejects.toThrow();
  const edit = await prepareMapResize({ id: '1', width: 3, height: 2, expectedRevision: await contentRevision(map) });
  await edit.apply();
  expect(store.project.maps['1'].width).toBe(3);
  await projectMapHistory().undo();
  expect(store.project.maps['1'].width).toBe(2);
  expect(store.project.projectPath).toBe(projectPath);
});

it('rejects a prepared native resize after its contributing plugin is removed', async () => {
  const { store } = await setup();
  registerRmvaMapResizeOwner();
  const map = store.project.maps['1'];
  const edit = await prepareMapResize({ id: '1', width: 3, height: 2, expectedRevision: await contentRevision(map) });
  registered.active = false;
  await expect(edit.apply()).rejects.toThrow('Template map owner changed');
  expect(store.project.maps['1'].width).toBe(2);
});
