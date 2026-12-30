import { exists, lstat, mkdir, readDir, readFile, readTextFile, remove } from '@tauri-apps/plugin-fs';
import { safeWriteFile } from '@core/services/persistence';
import type { GameProject } from '@core/store/useProjectStore';
import type { ToolInvocationContext } from '@core/agent/ToolRegistry';
import type { ProjectScriptOrderDocument } from '@core/services/projectRun';
import { joinPaths } from '@core/utils/path';
import { exportRmvaScripts, packRmvaScripts, type RmvaScriptSection } from './templateBridge';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';

interface ScriptEntry {
  readonly id: number;
  readonly name: string;
  readonly file: string | null;
}
interface ScriptConfig {
  readonly version: 1;
  readonly scripts: readonly ScriptEntry[];
  readonly retiredIds?: readonly number[];
}
const configDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function parseConfigText(text: string): ScriptConfig {
  return parseConfig(JSON.parse(text.replace(/^\uFEFF/, '')));
}

async function readOrderConfig(path: string): Promise<string> {
  const stat = await lstat(path);
  if (!stat.isFile || stat.isSymlink) throw new Error('Script configuration must be a regular file, not a link');
  return configDecoder.decode(await readFile(path));
}

async function byteRevision(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}
function scriptFilenames(sections: readonly { id: number; name: string; source: string }[], reserved: readonly string[] = []): readonly (string | null)[] {
  const stems = sections.map(section => {
    const name = Array.from(section.name, character => character.charCodeAt(0) < 32 || /[<>:"/\\|?*]/.test(character) ? '_' : character).join('').trim().replace(/[. ]+$/, '');
    const stem = name || `Unnamed_${section.id}`;
    return /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(stem) ? `${stem}_${section.id}` : stem;
  });
  const used = new Set(reserved.map(file => file.toLowerCase()));
  return sections.map((section, index) => {
    if (section.source === '') return null;
    const stem = stems[index];
    const repeated = stems.filter((candidate, i) => sections[i].source !== '' && candidate.toLowerCase() === stem.toLowerCase()).length > 1;
    let file = `${stem}${repeated && section.name.trim() ? `_${section.id}` : ''}.rb`;
    if (used.has(file.toLowerCase())) file = `${stem}_${section.id}.rb`;
    if (used.has(file.toLowerCase())) throw new Error(`Script filename collision: ${file}`);
    used.add(file.toLowerCase());
    return file;
  });
}
export function rmvaScriptDirectory(project: GameProject): string {
  return project.settings?.backendEngineId === 'godot-rmva'
    ? joinPaths(project.projectPath, 'RGSS', 'GameScripts')
    : joinPaths(project.projectPath, 'GameScripts');
}
export async function prepareRmvaScriptDirectory(project: GameProject): Promise<string> {
  const directory = rmvaScriptDirectory(project);
  const configPath = joinPaths(directory, 'scripts.config.json');
  if (await exists(configPath)) {
    await migrateNumberedScripts(directory, configPath, project.projectPath);
    return directory;
  }
  if (await exists(directory) && (await readDir(directory)).length) throw new Error(`Script directory contains files but has no scripts.config.json: ${directory}`);
  const root = await resolveRmvaProjectRoot(project.projectPath);
  const sections = await exportRmvaScripts(joinPaths(root, 'Data', 'Scripts.rvdata2'));
  await mkdir(directory, { recursive: true });
  const filenames = scriptFilenames(sections);
  for (let index = 0; index < sections.length; index++) {
    const file = filenames[index];
    if (file !== null) await safeWriteFile(joinPaths(directory, file), sections[index].source, project.projectPath);
  }
  const config: ScriptConfig = { version: 1, scripts: sections.map((section, index) => ({ id: section.id, name: section.name, file: filenames[index] })) };
  await safeWriteFile(configPath, JSON.stringify(config, null, 2), project.projectPath);
  return directory;
}
function parseConfig(value: unknown): ScriptConfig {
  if (typeof value !== 'object' || value === null || !('version' in value) || value.version !== 1 || !('scripts' in value) || !Array.isArray(value.scripts)) throw new Error('Invalid scripts.config.json');
  const files = new Set<string>();
  const scripts = value.scripts.map((entry: unknown) => {
    if (typeof entry !== 'object' || entry === null || !('id' in entry) || typeof entry.id !== 'number' || !Number.isSafeInteger(entry.id) || !('name' in entry) || typeof entry.name !== 'string' || !('file' in entry) || (entry.file !== null && (typeof entry.file !== 'string' || !entry.file.endsWith('.rb') || /[\\/:]/.test(entry.file)))) throw new Error('Invalid script entry in scripts.config.json');
    if (entry.file === null) return { ...entry, id: entry.id, name: entry.name, file: null };
    if (files.has(entry.file)) throw new Error(`Duplicate script file: ${entry.file}`);
    files.add(entry.file);
    return { ...entry, id: entry.id, name: entry.name, file: entry.file };
  });
  const retiredIds: unknown = 'retiredIds' in value ? value.retiredIds : undefined;
  if (retiredIds !== undefined && (!Array.isArray(retiredIds) || !retiredIds.every(id => typeof id === 'number' && Number.isSafeInteger(id)))) throw new Error('Invalid retired script IDs');
  return { ...value, version: 1, scripts, ...(retiredIds === undefined ? {} : { retiredIds }) };
}
async function migrateNumberedScripts(directory: string, configPath: string, allowedRoot: string): Promise<void> {
  const config = parseConfigText(await readOrderConfig(configPath));
  const numbered = config.scripts.filter(entry => entry.file !== null && /^\d+\.rb$/.test(entry.file));
  if (!numbered.length) return;
  const sections = [];
  for (const entry of numbered) sections.push({ ...entry, source: await readTextFile(joinPaths(directory, String(entry.file))) });
  const reserved = config.scripts.filter(entry => entry.file !== null && !/^\d+\.rb$/.test(entry.file)).map(entry => String(entry.file));
  const filenames = scriptFilenames(sections, reserved);
  const replacements = new Map(sections.map((section, index) => [section.file, filenames[index]]));
  // Copy first, commit the config second, remove old files last. A failed copy
  // leaves the original config and source valid; a retry accepts identical copies.
  for (let index = 0; index < sections.length; index++) {
    const file = filenames[index];
    if (file === null) continue;
    const path = joinPaths(directory, file);
    if (await exists(path)) {
      if (await readTextFile(path) !== sections[index].source) throw new Error(`Script destination already contains different content: ${path}`);
    } else await safeWriteFile(path, sections[index].source, allowedRoot);
  }
  const updated: ScriptConfig = { ...config, scripts: config.scripts.map(entry => replacements.has(entry.file) ? { ...entry, file: replacements.get(entry.file) ?? null } : entry) };
  await safeWriteFile(configPath, JSON.stringify(updated, null, 2), allowedRoot);
  for (const entry of numbered) await remove(joinPaths(directory, String(entry.file)));
}
function toMtimeMs(value: unknown): number | null {
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return null;
}

export async function packRmvaScriptDirectory(
  project: GameProject,
  document?: ProjectScriptOrderDocument,
  context?: ToolInvocationContext,
  options?: { readonly skipIfUpToDate?: boolean }
): Promise<readonly { path: string; revision: string }[]> {
  if (document) await assertCurrentScriptOrder(project, document);
  const directory = document?.directory ?? await prepareRmvaScriptDirectory(project);
  const configPath = joinPaths(directory, 'scripts.config.json');
  const orderRevision = document?.revision ?? await readOrderConfig(configPath);
  const config = parseConfigText(orderRevision);
  const root = await resolveRmvaProjectRoot(project.projectPath);
  const path = joinPaths(root, 'Data', 'Scripts.rvdata2');
  const stat = await lstat(path);
  if (!stat.isFile || stat.isSymlink) throw new Error('Native script archive must be a regular file, not a link');
  if (options?.skipIfUpToDate) {
    const archiveMtime = toMtimeMs((stat as { mtime?: unknown }).mtime);
    const configMtime = toMtimeMs(((await lstat(configPath)) as { mtime?: unknown }).mtime);
    if (archiveMtime !== null && configMtime !== null && configMtime <= archiveMtime) {
      const mtimes = await Promise.all(
        config.scripts.map(async (entry) => {
          if (entry.file === null) return 0;
          const fileStat = await lstat(joinPaths(directory, entry.file));
          return toMtimeMs((fileStat as { mtime?: unknown }).mtime);
        })
      );
      if (mtimes.every((ms) => ms !== null && ms <= archiveMtime)) {
        return [{ path, revision: '' }];
      }
    }
  }
  const sections: RmvaScriptSection[] = await Promise.all(
    config.scripts.map(async (entry) => ({
      ...entry,
      file: entry.file ?? '',
      source: entry.file === null ? '' : configDecoder.decode(await readFile(joinPaths(directory, entry.file)))
    }))
  );
  const baseline = await readFile(path);
  const [bytes, expectedHash] = await Promise.all([packRmvaScripts(baseline, sections), byteRevision(baseline)]);
  await assertCurrentScriptOrder(project, { directory, revision: orderRevision, entries: config.scripts });
  context?.signal?.throwIfAborted();
  await safeWriteFile(path, bytes, project.projectPath, context?.nativeAuthority, expectedHash);
  return [{ path, revision: await byteRevision(bytes) }];
}
export async function loadRmvaScriptOrder(project: GameProject): Promise<ProjectScriptOrderDocument> {
  const directory = await prepareRmvaScriptDirectory(project);
  const revision = await readOrderConfig(joinPaths(directory, 'scripts.config.json'));
  const entries = parseConfigText(revision).scripts;
  return { directory, revision, entries, unregistered: await findUnregisteredScripts(directory, entries) };
}
export async function loadExistingRmvaScriptOrder(project: GameProject): Promise<ProjectScriptOrderDocument | null> {
  const directory = rmvaScriptDirectory(project);
  const path = joinPaths(directory, 'scripts.config.json');
  if (!await exists(path)) return null;
  const revision = await readOrderConfig(path);
  const entries = parseConfigText(revision).scripts;
  return { directory, revision, entries, unregistered: await findUnregisteredScripts(directory, entries) };
}
export async function listUnregisteredRmvaScripts(project: GameProject): Promise<readonly string[]> {
  const directory = rmvaScriptDirectory(project);
  const configPath = joinPaths(directory, 'scripts.config.json');
  if (!await exists(configPath)) return [];
  const { scripts } = parseConfigText(await readOrderConfig(configPath));
  return findUnregisteredScripts(directory, scripts);
}
async function findUnregisteredScripts(directory: string, entries: readonly ScriptEntry[]): Promise<readonly string[]> {
  const registered = new Set(entries.map(entry => entry.file));
  return (await readDir(directory)).filter(entry => entry.isFile && !entry.isSymlink && entry.name.endsWith('.rb') && !registered.has(entry.name)).map(entry => entry.name).sort((a, b) => a.localeCompare(b));
}
async function assertCurrentScriptOrder(project: GameProject, document: ProjectScriptOrderDocument): Promise<void> {
  if (document.directory !== rmvaScriptDirectory(project)) throw new Error('Script source changed. Reload the script list.');
  if (await readOrderConfig(joinPaths(document.directory, 'scripts.config.json')) !== document.revision) throw new Error('Script configuration changed outside Medot. Reload before saving.');
}
export async function saveRmvaScriptOrder(project: GameProject, document: ProjectScriptOrderDocument, context?: ToolInvocationContext): Promise<ProjectScriptOrderDocument> {
  await assertCurrentScriptOrder(project, document);
  const baseline = parseConfigText(document.revision);
  const remainingIds = new Set(document.entries.map(entry => entry.id));
  const retiredIds = [...new Set([...(baseline.retiredIds ?? []), ...baseline.scripts.filter(entry => !remainingIds.has(entry.id)).map(entry => entry.id)])];
  const config = parseConfig({ ...baseline, scripts: document.entries, ...(retiredIds.length ? { retiredIds } : {}) });
  for (const entry of config.scripts) {
    if (entry.file !== null && !await exists(joinPaths(document.directory, entry.file))) throw new Error(`Missing script: ${entry.file}`);
  }
  const revision = JSON.stringify(config, null, 2);
  const expectedHash = await byteRevision(new TextEncoder().encode(document.revision));
  context?.signal?.throwIfAborted();
  await safeWriteFile(joinPaths(document.directory, 'scripts.config.json'), revision, project.projectPath, context?.nativeAuthority, expectedHash);
  return { ...document, revision, entries: config.scripts, unregistered: await findUnregisteredScripts(document.directory, config.scripts) };
}
export async function includeRmvaScript(project: GameProject, document: ProjectScriptOrderDocument, index: number, file: string, context?: ToolInvocationContext): Promise<ProjectScriptOrderDocument> {
  await assertCurrentScriptOrder(project, document);
  if (!Number.isInteger(index) || index < 0 || index > document.entries.length) throw new Error('Invalid script insertion position.');
  if (!(await findUnregisteredScripts(document.directory, document.entries)).includes(file)) throw new Error(`Unregistered script is no longer available: ${file}`);
  const ids = new Set([...document.entries.map(entry => entry.id), ...(parseConfigText(document.revision).retiredIds ?? [])]);
  let id = 1;
  while (ids.has(id)) id++;
  const entries = [...document.entries];
  entries.splice(index, 0, { id, name: file.slice(0, -3), file });
  return saveRmvaScriptOrder(project, { ...document, entries }, context);
}
export async function insertRmvaScript(project: GameProject, document: ProjectScriptOrderDocument, index: number, name: string, context?: ToolInvocationContext): Promise<ProjectScriptOrderDocument> {
  await assertCurrentScriptOrder(project, document);
  if (!name.trim()) throw new Error('Enter a script name.');
  if (!Number.isInteger(index) || index < 0 || index > document.entries.length) throw new Error('Invalid script insertion position.');
  const ids = new Set([...document.entries.map(entry => entry.id), ...(parseConfigText(document.revision).retiredIds ?? [])]);
  let id = 1;
  while (ids.has(id)) id++;
  const reserved = (await readDir(document.directory)).map(entry => entry.name);
  const file = scriptFilenames([{ id, name: name.trim(), source: '\n' }], reserved)[0];
  if (file === null) throw new Error('New script needs a file.');
  const path = joinPaths(document.directory, file);
  context?.signal?.throwIfAborted();
  await safeWriteFile(path, '', project.projectPath, context?.nativeAuthority, 'missing');
  const entries = [...document.entries];
  entries.splice(index, 0, { id, name: name.trim(), file });
  try {
    return await saveRmvaScriptOrder(project, { ...document, entries }, context);
  } catch (error: unknown) {
    await remove(path);
    throw error;
  }
}
