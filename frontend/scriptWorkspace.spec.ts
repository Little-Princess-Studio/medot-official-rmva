import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameProject } from '@core/store/useProjectStore';
import { createHash } from 'node:crypto';
import { packRmvaScriptDirectory, prepareRmvaScriptDirectory, rmvaScriptDirectory, loadRmvaScriptOrder, loadExistingRmvaScriptOrder, listUnregisteredRmvaScripts, saveRmvaScriptOrder, insertRmvaScript, includeRmvaScript } from './scriptWorkspace';

const state = vi.hoisted(() => ({ files: new Map<string, string>(), dump: vi.fn(), pack: vi.fn(), export: vi.fn(), beforeWrite: vi.fn() }));
vi.mock('@tauri-apps/plugin-fs', () => ({
  exists: async (path: string) => state.files.has(path),
  lstat: async (path: string) => ({ isFile: state.files.has(path), isSymlink: false }),
  readFile: async (path: string) => {
    const value = state.files.get(path);
    if (value === undefined) throw new Error(`Missing ${path}`);
    return new TextEncoder().encode(value);
  },
  mkdir: async () => undefined,
  readDir: async (path: string) => [...state.files.keys()].filter(file => file.startsWith(path + '/') && !file.slice(path.length + 1).includes('/')).map(file => ({ name: file.slice(path.length + 1), isFile: true, isSymlink: false })),
  remove: async (path: string) => { state.files.delete(path); },
  readTextFile: async (path: string) => { const value = state.files.get(path); if (value === undefined) throw new Error(`Missing ${path}`); return value; }
}));
vi.mock('@core/services/persistence', () => ({ safeWriteFile: async (path: string, text: string | Uint8Array, root: string, _authority?: unknown, expectedHash?: string) => {
  state.beforeWrite(path);
  const live = state.files.get(path);
  if (expectedHash !== undefined && expectedHash !== (live === undefined ? 'missing' : createHash('sha256').update(live).digest('hex'))) {
    throw new Error('Persistence conflict');
  }
  if (typeof text === 'string') state.files.set(path, text); else state.dump(path, text, root);
} }));
vi.mock('./rmvaProjectRoot', () => ({ resolveRmvaProjectRoot: async () => '/game/RMProject' }));
vi.mock('./templateBridge', () => ({ exportRmvaScripts: state.export, packRmvaScripts: state.pack, dumpRvdata2: state.dump }));
const project: GameProject = { projectPath: '/game', templateId: 'rmva', maps: {}, assetConfig: { dataDir: '', tilesetsDir: '', pluginsDir: '', globalTileSize: 32 } };
const archivePath = '/game/RMProject/Data/Scripts.rvdata2';
const baseline = '\u0004\b[\u0000';
beforeEach(() => { state.files.clear(); state.files.set(archivePath, baseline); vi.clearAllMocks(); state.export.mockResolvedValue([{ id: 7, name: 'Main', file: '0001.rb', source: 'puts 1' }]); state.pack.mockResolvedValue(new Uint8Array([4, 8])); });

describe('external game scripts', () => {
  it('checks for unregistered files without exporting or modifying native scripts', async () => {
    expect(await listUnregisteredRmvaScripts(project)).toEqual([]);
    expect(state.export).not.toHaveBeenCalled();
    expect([...state.files.keys()]).toEqual([archivePath]);

    state.files.set('/game/GameScripts/scripts.config.json', JSON.stringify({ version: 1, scripts: [{ id: 7, name: 'Main', file: 'Main.rb' }] }));
    state.files.set('/game/GameScripts/Main.rb', 'puts 1');
    state.files.set('/game/GameScripts/External.rb', 'puts 2');
    expect(await listUnregisteredRmvaScripts(project)).toEqual(['External.rb']);
    expect(state.dump).not.toHaveBeenCalled();
  });
  it('discovers external Ruby files without executing them until included at a chosen position', async () => {
    await prepareRmvaScriptDirectory(project);
    state.files.set('/game/GameScripts/External.rb', 'puts "external edit"');
    state.files.set('/game/GameScripts/notes.txt', 'notes');
    state.files.set('/game/GameScripts/nested/Hidden.rb', 'nested');
    const document = await loadRmvaScriptOrder(project);
    expect(document.unregistered).toEqual(['External.rb']);
    await packRmvaScriptDirectory(project);
    expect(state.pack.mock.calls[0][1].map((entry: { file: string }) => entry.file)).toEqual(['Main.rb']);
    const included = await includeRmvaScript(project, document, 0, 'External.rb');
    expect(included.entries.map(entry => entry.file)).toEqual(['External.rb', 'Main.rb']);
    expect(included.unregistered).toEqual([]);
    expect(state.files.get('/game/GameScripts/External.rb')).toBe('puts "external edit"');
    await packRmvaScriptDirectory(project);
    expect(state.pack.mock.calls[1][1][0].source).toBe('puts "external edit"');
  });
  it('refuses to include a file removed since discovery without changing config', async () => {
    await prepareRmvaScriptDirectory(project);
    state.files.set('/game/GameScripts/External.rb', 'source');
    const document = await loadRmvaScriptOrder(project);
    state.files.delete('/game/GameScripts/External.rb');
    await expect(includeRmvaScript(project, document, 0, 'External.rb')).rejects.toThrow('no longer available');
    expect(state.files.get('/game/GameScripts/scripts.config.json')).toBe(document.revision);
  });
  it('saves reordered config without changing source and packs in the saved order', async () => {
    state.files.set('/game/GameScripts/scripts.config.json', JSON.stringify({ version: 1, scripts: [{ id: 1, name: 'A', file: 'A.rb' }, { id: 2, name: 'B', file: 'B.rb' }] }));
    state.files.set('/game/GameScripts/A.rb', 'source A'); state.files.set('/game/GameScripts/B.rb', 'source B');
    const document = await loadRmvaScriptOrder(project);
    await saveRmvaScriptOrder(project, { ...document, entries: [...document.entries].reverse() });
    await packRmvaScriptDirectory(project);
    expect(state.pack.mock.calls[0][1].map((entry: { name: string }) => entry.name)).toEqual(['B', 'A']);
    expect(state.files.get('/game/GameScripts/A.rb')).toBe('source A');
  });
  it('creates a named file at the chosen position with an unused id', async () => {
    await prepareRmvaScriptDirectory(project);
    const document = await loadRmvaScriptOrder(project);
    const next = await insertRmvaScript(project, document, 0, 'NewScript');
    expect(next.entries.map(entry => entry.name)).toEqual(['NewScript', 'Main']);
    expect(next.entries[0].id).not.toBe(7);
    expect(state.files.get('/game/GameScripts/NewScript.rb')).toBe('');
    expect(state.files.get('/game/GameScripts/Main.rb')).toBe('puts 1');
  });
  it('reserves removed native IDs so new files cannot inherit their archive metadata', async () => {
    const path = '/game/GameScripts/scripts.config.json';
    state.files.set(path, JSON.stringify({ version: 1, scripts: [{ id: 1, name: 'Old', file: 'Old.rb' }] }));
    state.files.set('/game/GameScripts/Old.rb', 'old source');
    const document = await loadRmvaScriptOrder(project);
    const removed = await saveRmvaScriptOrder(project, { ...document, entries: [] });

    const inserted = await insertRmvaScript(project, removed, 0, 'New');

    expect(inserted.entries.map(entry => entry.id)).toEqual([2]);
    expect(state.files.get('/game/GameScripts/Old.rb')).toBe('old source');
  });
  it('does not overwrite configuration changed outside Medot', async () => {
    await prepareRmvaScriptDirectory(project);
    const document = await loadRmvaScriptOrder(project);
    const external = JSON.stringify({ version: 1, scripts: [] });
    state.files.set('/game/GameScripts/scripts.config.json', external);
    await expect(saveRmvaScriptOrder(project, document)).rejects.toThrow('changed outside');
    await expect(insertRmvaScript(project, document, 0, 'New')).rejects.toThrow('changed outside');
    expect(state.files.get('/game/GameScripts/scripts.config.json')).toBe(external);
    expect(state.files.has('/game/GameScripts/New.rb')).toBe(false);
  });
  it('preserves opaque configuration metadata and empty sections by native ID on reorder', async () => {
    const path = '/game/GameScripts/scripts.config.json';
    const alpha = { id: 17, name: 'Alpha', file: 'Alpha.rb', metadata: { origin: 'archive' } };
    const separator = { id: -42, name: 'Separator', file: null, marker: 'separator' };
    const original = { version: 1, extension: { opaque: true }, scripts: [alpha, separator] };
    state.files.set(path, `\uFEFF${JSON.stringify(original)}`);
    state.files.set('/game/GameScripts/Alpha.rb', 'source');
    const document = await loadRmvaScriptOrder(project);

    await saveRmvaScriptOrder(project, { ...document, entries: [...document.entries].reverse() });

    expect(JSON.parse(state.files.get(path) ?? '')).toEqual({ ...original, scripts: [separator, alpha] });
  });
  it('rejects an external byte-only write at the native commit boundary', async () => {
    const path = '/game/GameScripts/scripts.config.json';
    await prepareRmvaScriptDirectory(project);
    const document = await loadExistingRmvaScriptOrder(project);
    if (!document) throw new Error('Expected initialized workspace');
    const external = `\uFEFF${document.revision}`;
    state.beforeWrite.mockImplementationOnce(() => state.files.set(path, external));

    await expect(saveRmvaScriptOrder(project, document)).rejects.toThrow('Persistence conflict');
    expect(state.files.get(path)).toBe(external);
  });
  it('names files independently of order and keeps empty sections only in config', async () => {
    state.export.mockResolvedValue([{ id: 1, name: 'Main', source: 'puts 1' }, { id: 2, name: 'Main', source: 'puts 2' }, { id: 3, name: '', source: 'puts 3' }, { id: 4, name: 'Modules', source: '' }, { id: 5, name: 'Bad/Name', source: 'puts 5' }]);
    await prepareRmvaScriptDirectory(project);
    expect(JSON.parse(state.files.get('/game/GameScripts/scripts.config.json') ?? '').scripts.map((entry: { file: string | null }) => entry.file)).toEqual(['Main_1.rb', 'Main_2.rb', 'Unnamed_3.rb', null, 'Bad_Name.rb']);
    await packRmvaScriptDirectory(project);
    expect(state.pack.mock.calls[0][1][3]).toEqual({ id: 4, name: 'Modules', file: '', source: '' });
  });
  it('migrates numbered files using current edited source and retains custom filenames', async () => {
    state.files.set('/game/GameScripts/scripts.config.json', JSON.stringify({ version: 1, scripts: [{ id: 7, name: 'Main', file: '0001.rb' }, { id: 8, name: '', file: '0002.rb' }, { id: 9, name: 'User', file: 'my-script.rb' }] }));
    state.files.set('/game/GameScripts/0001.rb', 'edited externally');
    state.files.set('/game/GameScripts/0002.rb', '');
    state.files.set('/game/GameScripts/my-script.rb', 'custom source');
    await prepareRmvaScriptDirectory(project);
    expect(state.files.get('/game/GameScripts/Main.rb')).toBe('edited externally');
    expect(state.files.has('/game/GameScripts/0001.rb')).toBe(false);
    expect(state.files.has('/game/GameScripts/0002.rb')).toBe(false);
    expect(state.files.get('/game/GameScripts/my-script.rb')).toBe('custom source');
    expect(JSON.parse(state.files.get('/game/GameScripts/scripts.config.json') ?? '').scripts.map((entry: { file: string | null }) => entry.file)).toEqual(['Main.rb', null, 'my-script.rb']);
    expect(state.export).not.toHaveBeenCalled();
  });
  it('keeps original config and source when a migration destination contains other edits', async () => {
    const config = JSON.stringify({ version: 1, scripts: [{ id: 7, name: 'Main', file: '0001.rb' }] });
    state.files.set('/game/GameScripts/scripts.config.json', config);
    state.files.set('/game/GameScripts/0001.rb', 'original edit');
    state.files.set('/game/GameScripts/Main.rb', 'other edit');
    await expect(prepareRmvaScriptDirectory(project)).rejects.toThrow('different content');
    expect(state.files.get('/game/GameScripts/scripts.config.json')).toBe(config);
    expect(state.files.get('/game/GameScripts/0001.rb')).toBe('original edit');
  });
  it('exports ordered config once and preserves external edits on reopening', async () => {
    await prepareRmvaScriptDirectory(project);
    state.files.set('/game/GameScripts/Main.rb', 'puts 2');
    await prepareRmvaScriptDirectory(project);
    expect(state.files.get('/game/GameScripts/Main.rb')).toBe('puts 2');
    expect(JSON.parse(state.files.get('/game/GameScripts/scripts.config.json') ?? '').scripts).toEqual([{ id: 7, name: 'Main', file: 'Main.rb' }]);
    expect(state.export).toHaveBeenCalledTimes(1);
  });
  it('packs edited source in config order and selects the Godot-owned directory', async () => {
    const game = { ...project, settings: { backendEngineId: 'godot-rmva' } };
    expect(rmvaScriptDirectory(game)).toBe('/game/RGSS/GameScripts');
    state.files.set('/game/RGSS/GameScripts/scripts.config.json', JSON.stringify({ version: 1, scripts: [{ id: 2, name: 'Second', file: 'b.rb' }, { id: 1, name: 'First', file: 'a.rb' }] }));
    state.files.set('/game/RGSS/GameScripts/a.rb', 'puts 1'); state.files.set('/game/RGSS/GameScripts/b.rb', 'puts 2');
    await packRmvaScriptDirectory(game);
    expect(state.pack).toHaveBeenCalledWith(new TextEncoder().encode(baseline), [{ id: 2, name: 'Second', file: 'b.rb', source: 'puts 2' }, { id: 1, name: 'First', file: 'a.rb', source: 'puts 1' }]);
    expect(state.dump).toHaveBeenCalledWith('/game/RMProject/Data/Scripts.rvdata2', new Uint8Array([4, 8]), '/game');
  });
  it('does not commit packed bytes over an externally replaced baseline archive', async () => {
    await prepareRmvaScriptDirectory(project);
    const external = '\u0004\b[\u0006i\u0001';
    state.pack.mockImplementationOnce(async () => {
      state.files.set(archivePath, external);
      return new Uint8Array([4, 8]);
    });

    await expect(packRmvaScriptDirectory(project)).rejects.toThrow('Persistence conflict');
    expect(state.files.get(archivePath)).toBe(external);
    expect(state.dump).not.toHaveBeenCalled();
  });
  it.each(['missing.rb', '../outside.rb'])('does not replace native scripts when the configured source %s is unavailable', async file => {
    state.files.set('/game/GameScripts/scripts.config.json', JSON.stringify({ version: 1, scripts: [{ id: 1, name: 'Main', file }] }));
    await expect(packRmvaScriptDirectory(project)).rejects.toThrow();
    expect(state.dump).not.toHaveBeenCalled();
  });
});
