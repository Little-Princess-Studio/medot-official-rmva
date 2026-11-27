import { createPinia, setActivePinia } from 'pinia';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { toolRegistry } from '@core/agent/ToolRegistry';
import { createOperationTools } from '@core/agent/editOperations';
import { pluginRegistry } from '@core/plugins/core/PluginRegistry';
import { clearEventService, EventFileService, getProjectEventService } from '@core/services/EventFileService';
import { projectMapHistory } from '@core/services/mapHistoryOwner';
import { registerPluginProjectTemplate, unregisterPluginProjectTemplate } from '@core/services/projectTemplate';
import { useProjectStore } from '@core/store/useProjectStore';
import { i18n } from '@core/i18n';
import { createRmvaEventGraphTools } from './agentEventGraphTools';
import { commandListToEventDefinition, flowToCommandList } from './database/eventConvert';
import { newEventPage } from './database/eventPage';
import RmvaMapEventEditor from './components/RmvaMapEventEditor.vue';
import RmvaEventPageSettings from './components/RmvaEventPageSettings.vue';

const disk = vi.hoisted(() => ({ files: new Map<string,string>(), beforeIntent: undefined as (() => void | Promise<void>) | undefined }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => disk.files.has(path),
  readTextFile: async (path: string) => disk.files.get(path),
  mkdir: async () => undefined
}));
vi.mock('@tauri-apps/api/core', async load => ({ ...await load<typeof import('@tauri-apps/api/core')>(),
  invoke: async (command: string, payload: { path: string; contents: number[] }) => {
    if (command !== 'safe_write_file') throw new Error(`Unexpected native call ${command}`);
    if (payload.path.endsWith('.intent.json')) await disk.beforeIntent?.();
    disk.files.set(payload.path, new TextDecoder().decode(Uint8Array.from(payload.contents)));
  }
}));

const root = '/rmva-graph-owner';
const documentId = 'map1-ev1-p0';
const namespace = 'rmva-support.event.graph';
const initial = { ...commandListToEventDefinition(documentId, 'Guard', [
  { code: 230, indent: 0, parameters: [8] }, { code: 0, indent: 0, parameters: [] }
]), templateData: { page: newEventPage() } };
const loadedEdge = initial.logic.edges[0];
const commands = [
  { kind: 'disconnect', edgeId: loadedEdge.id },
  { kind: 'createNode', nodeId: 'line', nodeType: 'rmva.text', position: { x: 0, y: 80 } },
  { kind: 'updateParams', nodeId: 'line', text: 'Guard ready' },
  { kind: 'connect', edgeId: 'entry', source: 'start_node', sourceHandle: 'out', target: 'line' },
  { kind: 'connect', edgeId: 'resume', source: 'line', sourceHandle: 'out', target: loadedEdge.target }
];
const expected = [
  { code: 101, indent: 0, parameters: ['',0,0,2] }, { code: 401, indent: 0, parameters: ['Guard ready'] },
  { code: 230, indent: 0, parameters: [8] }, { code: 0, indent: 0, parameters: [] }
];
let wrapper: VueWrapper | undefined;

async function mountPage() {
  useProjectStore().activeEventId = documentId;
  const open = mount(RmvaMapEventEditor, { props: { eventId: documentId }, attachTo: document.body, global: {
    plugins: [i18n], stubs: { RmvaEventCharacterPicker: true }
  } });
  wrapper = open;
  await flushPromises();
  await vi.waitFor(() => expect((open.get('.editor-layout').element as HTMLElement).inert).toBe(false));
  const button = (text: string) => {
    const target = open.findAll('button').find(candidate => candidate.text() === text);
    if (!target) throw new Error(`Missing ${text} button`);
    return target;
  };
  await button('Legacy view').trigger('click');
  return { open, button };
}

async function request(operationId: string) {
  const read = await toolRegistry.callTool(`${namespace}.read`, { documentId });
  if (!read || typeof read !== 'object' || !('revision' in read)) throw new Error('Expected graph inspection');
  return { documentId, expectedRevision: read.revision, operationId, commands };
}

async function editorBasis() {
  const read = await toolRegistry.callTool(`${namespace}.read`, { documentId });
  if (!read || typeof read !== 'object' || !('revision' in read) || !('editor' in read)) throw new Error('Expected an open editor');
  const editor = read.editor;
  if (!editor || typeof editor !== 'object' || !('viewRevision' in editor)) throw new Error('Expected a view revision');
  return { documentId, expectedRevision: read.revision, expectedViewRevision: editor.viewRevision };
}

beforeEach(async () => {
  setActivePinia(createPinia());
  i18n.global.locale.value = 'en';
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const store = useProjectStore();
  store.project.projectPath = root;
  store.project.templateId = 'rmva';
  store.project.maps['1'] = { width: 4, height: 4, tileSize: 32, layers: [], events: {
    '1': { eventId: '1', x: 0, y: 0, triggerType: 'Action', pages: [{ documentId, pageIndex: 0, triggerType: 'Action', hasCondition: false }] }
  } };
  expect(pluginRegistry.register({ id: 'rmva-support', name: 'RMVA', version: '1.0.0', description: '', author: 'Test', category: 'custom', executionOnly: true }, new Map(), new Map())).toBe(true);
  registerPluginProjectTemplate({ id: 'rmva', name: 'RMVA', description: 'fixture', capabilities: { transactionalSave: true }, scaffold: async () => store.project });
  const service = getProjectEventService(root, 'rmva');
  await service.saveEventData(documentId, initial);
  for (const tool of [...createRmvaEventGraphTools(root), ...createOperationTools(root)]) toolRegistry.register(tool);
});

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
  vi.unstubAllGlobals();
  toolRegistry.clear();
  pluginRegistry.clear();
  clearEventService();
  unregisterPluginProjectTemplate('rmva');
  disk.files.clear();
  disk.beforeIntent = undefined;
});

it('publishes typed commands, stages a single audited draft, and shares exact project undo and redo', async () => {
  const args = await request('insert-native-text');
  const catalog = await toolRegistry.callTool(`${namespace}.catalog`, {});
  expect(catalog).toMatchObject({ entries: expect.arrayContaining([expect.objectContaining({ type: 'rmva.text', code: 101, outputs: ['out'] })]) });
  const receipt = await toolRegistry.callTool(`${namespace}.apply`, args);
  expect(receipt).toMatchObject({ state: 'confirmed', persistence: 'memory', objectRef: { kind: 'page', documentId, mapId: '1', pageIndex: 0 } });
  expect(await toolRegistry.callTool(`${namespace}.apply`, args)).toEqual(receipt);
  expect(await toolRegistry.callTool('project.operations.get', { operationId: args.operationId })).toEqual(receipt);
  expect(await new EventFileService(root, 'rmva').loadEventData(documentId)).toBeNull();
  const service = getProjectEventService(root, 'rmva');
  const updated = await service.loadEventData(documentId);
  expect(updated?.templateData).toEqual(initial.templateData);
  expect(updated?.logic && flowToCommandList(updated.logic)).toEqual(expected);
  const history = projectMapHistory();
  expect(await history.undo()).toBe(true);
  expect(await history.undo()).toBe(false);
  expect(await service.loadEventData(documentId)).toEqual(initial);
  expect(await history.redo()).toBe(true);
  expect(await service.loadEventData(documentId)).toEqual(updated);
});

it('rejects invalid schema, stale cursors, stale revisions, and open editor conflicts without an intent', async () => {
  const args = await request('reject-native-edit');
  const store = useProjectStore();
  store.activeEventId = documentId;
  await expect(toolRegistry.callTool(`${namespace}.apply`, args)).rejects.toMatchObject({ cause: { message: expect.stringContaining('open VX Ace event editor') } });
  store.activeEventId = null;
  await expect(toolRegistry.callTool(`${namespace}.apply`, { ...args, expectedRevision: 'a'.repeat(64) })).rejects.toMatchObject({ cause: { message: expect.stringContaining('revision changed') } });
  await expect(toolRegistry.callTool(`${namespace}.read`, { documentId, offset: 32 })).rejects.toMatchObject({ cause: { message: expect.stringContaining('revision changed') } });
  await expect(toolRegistry.callTool(`${namespace}.apply`, { ...args, commands: [{ kind: 'updateParams', nodeId: loadedEdge.target, __rmvaDirty: true }] }))
    .rejects.toMatchObject({ cause: { code: 'invalid_tool_arguments' } });
  expect(disk.files.size).toBe(0);
  expect(await getProjectEventService(root, 'rmva').loadEventData(documentId)).toEqual(initial);
  expect(projectMapHistory().canUndo.value).toBe(false);
});

it('rechecks active editors, native page identity, and the EventFileService revision after journal admission', async () => {
  const store = useProjectStore();
  const service = getProjectEventService(root, 'rmva');
  const openArgs = await request('open-during-intent');
  disk.beforeIntent = () => { store.activeEventId = documentId; };
  await expect(toolRegistry.callTool(`${namespace}.apply`, openArgs)).rejects.toMatchObject({ cause: { state: 'failed', message: expect.stringContaining('open VX Ace event editor') } });
  store.activeEventId = null;
  const pageArgs = await request('move-page-during-intent');
  const pages = store.project.maps['1'].events['1'].pages ?? [];
  disk.beforeIntent = () => { store.project.maps['1'].events['1'].pages = [{ ...pages[0], documentId: 'map1-ev1-p1' }, ...pages]; };
  await expect(toolRegistry.callTool(`${namespace}.apply`, pageArgs)).rejects.toMatchObject({ cause: { state: 'failed', message: expect.stringContaining('revision or page changed') } });
  store.project.maps['1'].events['1'].pages = pages;
  const args = await request('manual-save-during-intent');
  const manual = { ...initial, metadata: { ...initial.metadata, name: 'Manual title' } };
  disk.beforeIntent = () => service.saveEventData(documentId, manual);
  await expect(toolRegistry.callTool(`${namespace}.apply`, args)).rejects.toMatchObject({ cause: { state: 'failed', message: expect.stringContaining('revision or page changed') } });
  expect(await service.loadEventData(documentId)).toEqual(manual);
  expect(projectMapHistory().canUndo.value).toBe(false);
});

it('installs into the actual open editor, uses local undo/redo, and saves a graph that reopens intact', async () => {
  const args = await request('live-editor');
  const service = getProjectEventService(root, 'rmva');
  const { open, button } = await mountPage();
  expect(open.text()).not.toContain('Guard ready');
  await expect(toolRegistry.callTool(`${namespace}.apply`, args)).resolves.toMatchObject({ state: 'confirmed', persistence: 'memory' });
  await flushPromises();
  expect(open.text()).toContain('Guard ready');
  expect(projectMapHistory().canUndo.value).toBe(false);

  await button('Undo').trigger('click');
  expect(open.text()).not.toContain('Guard ready');
  const whileUndone = await request('locally-undone');
  await expect(toolRegistry.callTool(`${namespace}.apply`, { ...whileUndone, commands: [{ kind: 'setPosition', nodeId: 'line', position: { x: 2, y: 3 } }] }))
    .rejects.toMatchObject({ cause: { message: expect.stringContaining('dirty') } });
  await button('Redo').trigger('click');
  expect(open.text()).toContain('Guard ready');
  await expect(toolRegistry.callTool(`${namespace}.save`, await editorBasis()))
    .resolves.toMatchObject({ changed: false, persistence: 'none' });

  const saved = (await service.collectSerializedEntries()).find(entry => entry.path.endsWith(`${documentId}.event.json`));
  if (typeof saved?.contents !== 'string') throw new Error('Missing event SavePlan entry');
  expect(flowToCommandList(JSON.parse(saved.contents).logic)).toEqual(expected);
  expect(JSON.parse(saved.contents).metadata.version).toBe(initial.metadata.version + 1);
  open.unmount();
  wrapper = undefined;
  disk.files.set(saved.path, saved.contents);
  clearEventService();
  getProjectEventService(root, 'rmva');
  const reopened = await mountPage();
  expect(reopened.open.text()).toContain('Guard ready');
});

it('uses the mounted page history and saves dirty native page settings through beforeSave', async () => {
  const { open } = await mountPage();
  const speed = open.findAll('label').find(label => label.text().startsWith('Speed'))?.get('select');
  if (!speed) throw new Error('Missing movement speed setting');
  const previous = await editorBasis();
  await speed.setValue('5');
  await expect(toolRegistry.callTool(`${namespace}.undo`, previous)).rejects.toThrow();
  expect(speed.element.value).toBe('5');
  await expect(toolRegistry.callTool(`${namespace}.undo`, await editorBasis())).resolves.toMatchObject({ changed: true, persistence: 'draftApplied' });
  expect(speed.element.value).toBe('3');
  await expect(toolRegistry.callTool(`${namespace}.redo`, await editorBasis())).resolves.toMatchObject({ changed: true, persistence: 'draftApplied' });
  await expect(toolRegistry.callTool(`${namespace}.save`, await editorBasis())).resolves.toMatchObject({ changed: true, persistence: 'draftApplied' });
  expect(await getProjectEventService(root, 'rmva').loadEventData(documentId)).toMatchObject({
    metadata: { version: initial.metadata.version + 1 }, templateData: { page: { ivars: { '@move_speed': 5 } } }
  });
});

it('edits the open native trigger as a page setting and rejects a token from its old page slot', async () => {
  const { open, button } = await mountPage();
  const placement = useProjectStore().project.maps['1'].events['1'];
  const pages = placement.pages ?? [];
  const original = await editorBasis();
  placement.pages = [{ ...pages[0], documentId: 'map1-ev1-p1' }, ...pages];
  await expect(toolRegistry.callTool(`${namespace}.setTrigger`, { ...original, trigger: 4 })).rejects.toThrow();
  placement.pages = pages;

  await expect(toolRegistry.callTool(`${namespace}.setTrigger`, { ...await editorBasis(), trigger: 4 })).resolves.toMatchObject({ changed: true });
  expect(open.getComponent(RmvaEventPageSettings).props('modelValue').ivars?.['@trigger']).toBe(4);
  await button('Undo').trigger('click');
  expect(open.getComponent(RmvaEventPageSettings).props('modelValue').ivars?.['@trigger']).toBe(0);
  await expect(toolRegistry.callTool(`${namespace}.redo`, await editorBasis())).resolves.toMatchObject({ changed: true });
  await expect(toolRegistry.callTool(`${namespace}.save`, await editorBasis())).resolves.toMatchObject({ changed: true });
  expect(placement.triggerType).toBe('Auto');
  expect(await getProjectEventService(root, 'rmva').loadEventData(documentId)).toMatchObject({ templateData: { page: { ivars: { '@trigger': 4 } } } });
});

it('rejects history from a previously mounted view after reopening the same stored page', async () => {
  const first = await mountPage();
  const previous = await editorBasis();
  first.open.unmount();
  const next = await mountPage();
  await expect(toolRegistry.callTool(`${namespace}.undo`, previous)).rejects.toThrow();
  expect(next.open.getComponent(RmvaEventPageSettings).props('modelValue').ivars?.['@move_speed']).toBe(3);
});

it('rejects an unsaved native sidebar edit with zero draft, audit, or map history effects', async () => {
  const args = await request('dirty-sidebar');
  const { open, button } = await mountPage();
  const speed = open.findAll('label').find(label => label.text().startsWith('Speed'))?.get('select');
  if (!speed) throw new Error('Missing native movement speed setting');
  await speed.setValue('5');
  expect(open.getComponent(RmvaEventPageSettings).props('modelValue').ivars?.['@move_speed']).toBe(5);
  const version = useProjectStore().resourceVersion;
  await expect(toolRegistry.callTool(`${namespace}.apply`, args)).rejects.toMatchObject({ cause: { message: expect.stringContaining('dirty') } });
  expect(disk.files.size).toBe(0);
  expect(useProjectStore().resourceVersion).toBe(version);
  expect(await getProjectEventService(root, 'rmva').loadEventData(documentId)).toEqual(initial);
  expect(projectMapHistory().canUndo.value).toBe(false);
  expect(speed.element.value).toBe('5');
  await button('Undo').trigger('click');
  expect(speed.element.value).toBe('3');
  await expect(toolRegistry.callTool(`${namespace}.apply`, args)).resolves.toMatchObject({ state: 'confirmed' });
});
