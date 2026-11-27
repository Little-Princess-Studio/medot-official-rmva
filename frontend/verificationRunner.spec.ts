import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pluginRegistry as registry } from '@core/plugins/core/PluginRegistry';
import { listVerificationRunners, unregisterVerificationRunners } from '@core/plugins/core/verificationRunners';
import { useDatabaseStore } from '@core/store/useDatabaseStore';
import { useProjectStore } from '@core/store/useProjectStore';
import { registerRmvaVerificationRunners } from './verificationRunner';
import { rmvaSchemas } from './schemas/schemas';
const pluginId = 'rmva-support';
const templateId = 'rmva';
const projectPath = '/game';
const runners = () => listVerificationRunners(templateId, 'unit');

beforeEach(() => {
  setActivePinia(createPinia());
  Object.assign(useProjectStore().project, { projectPath, templateId });
  registerRmvaVerificationRunners();
});

afterEach(() => {
  registry.unregister(pluginId);
  unregisterVerificationRunners(pluginId);
  vi.restoreAllMocks();
});

function run(signal?: AbortSignal, args?: Record<string, unknown>, onCleanup = vi.fn()) {
  const runner = runners()[0];
  if (!runner) throw new Error('Verification runner was not registered');
  return runner.run({ project: useProjectStore().project, projectPath, timeoutMs: 1000, signal, args, onCleanup });
}

it('discovers the unit runner and removes it on plugin cleanup', async () => {
  expect(runners()).toMatchObject([{ pluginId, templateId, kind: 'unit' }]);
  expect(await registry.register({ id: pluginId, name: 'Rmva', version: '1.0.0', author: 'Medot',
    category: 'built-in', executionOnly: true }, new Map(), new Map())).toBe(true);
  expect(registry.unregister(pluginId)).toBe(true);
  expect(runners()).toEqual([]);
  registerRmvaVerificationRunners();
  unregisterVerificationRunners(pluginId);
  expect(runners()).toEqual([]);
});

it('rejects a canceled request before reading project data', async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(run(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
});

function setProject(invalid = false) {
  const database = useDatabaseStore();
  database.database = {
    ...Object.fromEntries(rmvaSchemas.map(schema => [schema.id, {}])),
    actors: { '1': { id: invalid ? '2' : '1', name: 'Hero', classId: invalid ? 99 : 1, note: '', nickname: '',
      initialLevel: 1, maxLevel: 99, characterName: '', faceIndex: 0 } },
    classes: { '1': { id: '1', name: 'Squire', note: '', expParams: [], learnings: [] } },
    tilesets: { '1': { id: '1', name: 'Town', note: '', mode: 0 } },
    system: { '1': { id: '1', gameTitle: 'Game', versionId: 1, startMapId: invalid ? 99 : 1, partyMembers: [invalid ? 99 : 1] } }
  };
  const map = {
    width: 2, height: 1, tileSize: 32, tilesetId: 1, formatData: { rmvaMapId: 1 },
    layers: ['z0', 'z1', 'z2', 'shadow'].map(name => ({ name, data: [[0, 0]] })),
    events: { '1': { x: 1, y: 0, triggerType: 'Action' as const, eventId: '1' } }
  };
  const project = useProjectStore().project;
  project.maps = { town: map };
  return { database, project, map };
}

it('passes valid map and database data without editing the project', async () => {
  const { database, project } = setProject();
  const before = JSON.stringify([project, database.database]);
  const outcome = await run();
  expect(outcome).toMatchObject({ status: 'passed', evidence: { channel: 'unit', targetRef: 'rmva:project', passed: true } });
  expect(outcome.evidence.limitations).toContain('Native runtime playtest is not executed by the unit runner.');
  expect(JSON.stringify([project, database.database])).toBe(before);
});

it('reports malformed records, broken references, bad dimensions and out-of-bounds events', async () => {
  const { map } = setProject(true);
  map.width = 0;
  map.events['1'].x = -1;
  const outcome = await run();
  expect(outcome.status).toBe('failed');
  expect(outcome.evidence.assertions).toEqual([
    expect.objectContaining({ id: 'database', passed: false, detail: expect.stringContaining('invalid native row id') }),
    expect.objectContaining({ id: 'references', passed: false, detail: expect.stringMatching(/missing classes row 99.*missing actors row 99.*missing map 99/) }),
    expect.objectContaining({ id: 'maps', passed: false, detail: expect.stringMatching(/invalid map dimensions.*invalid layer name, dimensions, or tile data/) }),
    expect.objectContaining({ id: 'placements', passed: false, detail: expect.stringContaining('out of map bounds') })
  ]);
});
