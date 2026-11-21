import { firstPage, native, projectPath, secondPage, setup } from './agentNativeMapFixture';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { mount } from '@vue/test-utils';
import { h } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toolRegistry } from '@core/agent/ToolRegistry';
import { i18n } from '@core/i18n';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { clearEventService, getProjectEventService } from '@core/services/EventFileService';
import { registerPluginProjectTemplate, unregisterPluginProjectTemplate } from '@core/services/projectTemplate';
import { useProjectStore } from '@core/store/useProjectStore';
import { createRmvaEventPageTools } from './agentEventPageTools';
import { createRmvaMapTools } from './agentMapTools';
import RmvaMapEventEditor from './components/RmvaMapEventEditor.vue';
import { importRmvaMapGraph } from './importer';

const pagesTool = 'rmva-support.event.pages';
const authoringTool = 'rmva-support.map.authoring';
const target = { mapId: '1', eventId: '1' };
const copiedPage = 'map1-ev1-p2';
let closeEditor: (() => void) | undefined;

beforeEach(() => {
  i18n.global.locale.value = 'en';
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => {
  closeEditor?.();
  closeEditor = undefined;
  toolRegistry.clear();
  pluginRegistry.clear();
  unregisterPluginProjectTemplate('rmva');
  vi.unstubAllGlobals();
});

function registerTools() {
  const store = useProjectStore();
  registerPluginProjectTemplate({ id: 'rmva', name: 'VX Ace', description: 'Fixture', capabilities: { transactionalSave: true }, scaffold: async () => store.project });
  store.project.templateId = 'rmva';
  const service = getProjectEventService(projectPath, 'rmva');
  expect(pluginRegistry.register({ id: 'rmva-support', name: 'RMVA', version: '1.0.0', description: '', author: 'Test', category: 'custom', executionOnly: true }, new Map(), new Map())).toBe(true);
  for (const tool of [...createRmvaEventPageTools(projectPath), ...createRmvaMapTools(projectPath)]) toolRegistry.register(tool);
  return service;
}

async function open(initial: string) {
  const store = useProjectStore();
  store.currentMapId = '1';
  store.activeEventId = initial;
  const wrapper = mount({ setup: () => () => store.activeEventId ? h(RmvaMapEventEditor, { eventId: store.activeEventId }) : null }, {
    attachTo: document.body, global: { plugins: [i18n], stubs: { RmvaEventCharacterPicker: true } }
  });
  closeEditor = () => wrapper.unmount();
  await vi.waitFor(async () => { expect(await readEditor()).toMatchObject({ documentId: initial }); });
  return wrapper;
}

async function readEditor() {
  const result = await toolRegistry.callTool(`${pagesTool}.read`, target);
  if (!result || typeof result !== 'object' || !('editor' in result)) throw new Error('Invalid page inventory');
  return result.editor;
}

async function basis() {
  const editor = await readEditor();
  if (!editor || typeof editor !== 'object' || !('documentId' in editor) || !('revision' in editor) || !('viewRevision' in editor))
    throw new Error('Expected the exact mounted page revision');
  return { ...target, documentId: editor.documentId, expectedRevision: editor.revision, expectedViewRevision: editor.viewRevision };
}

it('rejects stale selection with zero effects, then saves the exact dirty page before selecting its sibling', async () => {
  const { store, sharedHistory } = await setup();
  const service = registerTools();
  const wrapper = await open(firstPage);
  const stale = await basis();
  const trigger = wrapper.findAll('.event-page-settings label').find(label => label.text().startsWith('Trigger'))?.get('select');
  if (!trigger) throw new Error('Missing native trigger setting');
  await trigger.setValue('4');
  const before = service.getPendingRevision();
  const history = sharedHistory.readHeads();

  await expect(toolRegistry.callTool(`${pagesTool}.select`, { ...stale, targetDocumentId: secondPage })).rejects.toThrow();

  expect(store.activeEventId).toBe(firstPage);
  expect(service.getPendingRevision()).toBe(before);
  expect(sharedHistory.readHeads()).toEqual(history);
  await expect(toolRegistry.callTool(`${pagesTool}.select`, { ...await basis(), targetDocumentId: secondPage })).resolves.toMatchObject({
    documentId: secondPage, savedDocumentId: firstPage, persistence: 'draftApplied'
  });
  await vi.waitFor(() => expect(wrapper.get('[data-page-index="1"]').attributes('aria-pressed')).toBe('true'));
  expect((await service.loadEventData(firstPage))?.templateData?.page).toMatchObject({ ivars: { '@trigger': 4 } });
  expect(store.project.maps['1'].events['1'].triggerType).toBe('Auto');
});

it('switches graph and legacy display without staging or changing the native command bytes', async () => {
  const { store, sharedHistory } = await setup();
  const service = registerTools();
  const wrapper = await open(secondPage);
  const commandList = await service.loadEventData(secondPage);
  const nativeMap = join(projectPath, 'RMProject', 'Data', 'Map001.rvdata2');
  const bytes = await fs.readFile(nativeMap);
  const pending = service.getPendingRevision();
  const history = sharedHistory.readHeads();
  const trigger = wrapper.findAll('.event-page-settings label').find(label => label.text().startsWith('Trigger'))?.get('select');
  if (!trigger) throw new Error('Missing native trigger setting');
  await trigger.setValue('1');

  await expect(toolRegistry.callTool(`${pagesTool}.switchView`, { ...await basis(), mode: 'legacy' })).resolves.toMatchObject({
    documentId: secondPage, mode: 'legacy', persistence: 'none'
  });

  expect(wrapper.get('[role="tab"][aria-selected="true"]').text()).toBe('Legacy view');
  expect(await service.loadEventData(secondPage)).toEqual(commandList);
  expect(await fs.readFile(nativeMap)).toEqual(bytes);
  expect(service.getPendingRevision()).toBe(pending);
  expect(sharedHistory.readHeads()).toEqual(history);
  expect(store.activeEventId).toBe(secondPage);
  expect(await readEditor()).toMatchObject({ dirty: true });
  expect(trigger.element.value).toBe('1');
});

it('uses map transaction history for manual page creation, copy, and exact survivor selection', async () => {
  const { store, sharedHistory } = await setup();
  const service = registerTools();
  const wrapper = await open(secondPage);
  const source = await service.loadEventData(secondPage);
  const click = async (name: string, opens: string) => {
    const button = wrapper.findAll('button').find(button => button.text() === name);
    if (!button) throw new Error(`Missing ${name} button`);
    await button.trigger('click');
    await vi.waitFor(async () => expect(await readEditor()).toMatchObject({ documentId: opens }));
  };

  await click('Copy page', copiedPage);
  expect(await service.loadEventData(copiedPage)).toMatchObject({ metadata: { id: copiedPage, version: 1 }, logic: source?.logic, templateData: source?.templateData });
  await click('New page', 'map1-ev1-p3');
  await click('Delete page', copiedPage);
  expect(await service.loadEventData('map1-ev1-p3')).toBeNull();
  await wrapper.get('[data-page-index="0"]').trigger('click');
  await vi.waitFor(async () => expect(await readEditor()).toMatchObject({ documentId: firstPage }));
  await click('Delete page', secondPage);
  expect(store.project.maps['1'].events['1'].pages?.map(page => page.documentId)).toEqual([secondPage, copiedPage]);
  expect(await sharedHistory.undo()).toBe(true);
  expect(store.project.maps['1'].events['1'].pages?.map(page => page.documentId)).toEqual([firstPage, secondPage, copiedPage]);
});

it('writes the implicit first page through the editor when adding a page to a freshly placed event', async () => {
  const { store, sharedHistory } = await setup();
  const service = registerTools();
  const implicit = 'rmva_event_002';
  const appended = 'map1-evrmva_event_002-p1';
  store.project.maps['1'].events[implicit] = { eventId: implicit, x: 1, y: 1, triggerType: 'Action' };
  store.currentMapId = '1';
  store.activeEventId = implicit;
  const wrapper = mount({ setup: () => () => store.activeEventId ? h(RmvaMapEventEditor, { eventId: store.activeEventId }) : null }, {
    attachTo: document.body, global: { plugins: [i18n], stubs: { RmvaEventCharacterPicker: true } }
  });
  closeEditor = () => wrapper.unmount();
  const add = await vi.waitFor(() => {
    const button = wrapper.findAll('button').find(button => button.text() === 'New page');
    if (!button || button.element.disabled) throw new Error('Waiting for native page settings');
    return button;
  });

  await add.trigger('click');

  await vi.waitFor(() => expect(store.activeEventId, wrapper.find('[role="alert"]').exists() ? wrapper.get('[role="alert"]').text() : undefined).toBe(appended));
  expect(await service.loadEventData(implicit)).toMatchObject({ metadata: { id: implicit }, templateData: { page: { __class: 'RPG::Event::Page' } } });
  expect(await service.loadEventData(appended)).toMatchObject({ metadata: { id: appended } });
  expect(await sharedHistory.undo()).toBe(true);
  expect(store.project.maps['1'].events[implicit].pages?.map(page => page.documentId)).toEqual([implicit]);
});

it('duplicates through the audited batch and restores opaque native pages through undo, save, and Marshal reopen', async () => {
  const { store, sharedHistory, save, database } = await setup(true);
  const service = registerTools();
  const original = await service.loadEventData(secondPage);
  const read = await toolRegistry.callTool(`${authoringTool}.read`, {});
  if (!read || typeof read !== 'object' || !('revision' in read)) throw new Error('Expected native authoring revision');
  const nativeMap = join(projectPath, 'RMProject', 'Data', 'Map001.rvdata2');
  const committed = async () => {
    await save({ project: JSON.parse(JSON.stringify(store.project)), databaseEntries: database.collectDatabaseEntries(projectPath), eventEntries: service.collectSerializedEntries() });
    const graph = await native.invoke?.('parse-json', nativeMap);
    if (!graph || typeof graph !== 'object') throw new Error('Expected native Marshal graph');
    return importRmvaMapGraph('Map001.rvdata2', Object.fromEntries(Object.entries(graph)));
  };

  await expect(toolRegistry.callTool(`${authoringTool}.apply`, { expectedRevision: read.revision, operationId: 'duplicate-page',
    commands: [{ ...target, op: 'page.duplicate', documentId: secondPage }] })).resolves.toMatchObject({ state: 'confirmed', objectRef: { documentIds: [copiedPage] } });

  expect(await service.loadEventData(copiedPage)).toMatchObject({ metadata: { id: copiedPage }, logic: original?.logic });
  const duplicated = await committed();
  expect(duplicated.imported.events[0]).toMatchObject({ pageCount: 3, _rmvaEvent: { ivars: { '@foreign_event': 42,
    '@pages': { items: [expect.any(Object), expect.any(Object), { ivars: { '@custom_page': { items: ['retained'] }, '@trigger': 4 } }] } } } });
  expect(duplicated.eventPages[2].map(({ code, indent, parameters }) => ({ code, indent, parameters }))).toEqual([
    { code: 999, indent: 0, parameters: ['opaque'] }, { code: 0, indent: 0, parameters: [] }
  ]);
  expect(duplicated.eventPages[2][0]).toMatchObject({ code: 999, __rmvaGraph: { ivars: { '@native_tag': 97 } } });
  expect(await sharedHistory.undo()).toBe(true);
  expect((await committed()).imported.events[0].pageCount).toBe(2);
  expect(await sharedHistory.redo()).toBe(true);
  expect((await committed()).imported.events[0].pageCount).toBe(3);
  clearEventService();
  expect(await getProjectEventService(projectPath, 'rmva').loadEventData(copiedPage)).toMatchObject({ metadata: { id: copiedPage }, logic: original?.logic, templateData: original?.templateData });
}, 120_000);
