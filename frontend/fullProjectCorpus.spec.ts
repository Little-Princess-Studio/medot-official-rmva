import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unwrapInvoke } from './testing/unwrapInvoke';

const nativeBridge = vi.hoisted(() => ({
  graphs: new Map<string, unknown>()
}));

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(async (rawCommand: string, rawArgs: Record<string, unknown>) => {
    const { command, args } = unwrapInvoke(rawCommand, rawArgs);
    if (command === 'parse_rvdata2') {
      const path = String(args['path']).replace(/\\/gu, '/');
      const graph = nativeBridge.graphs.get(path);
      if (graph === undefined) throw new Error(`No parsed corpus graph for ${path}`);
      return structuredClone(graph);
    }
    if (command === 'template_export_batch') {
      const files = args['files'];
      if (!Array.isArray(files)) throw new Error('Expected RMVA export files');
      for (const file of files) {
        if (!isRecord(file)) throw new Error('Expected RMVA export file');
        const payload = file['payload'];
        if (!isRecord(payload)) throw new Error('Expected RMVA export payload');
        const outputPath = String(file['path']).replace(/\\/gu, '/');
        const graph = structuredClone(payload['jsonGraph']);
        nativeBridge.graphs.set(outputPath, graph);
        writeFileSync(outputPath, JSON.stringify(graph));
      }
      return undefined;
    }
    throw new Error(`Unexpected Tauri command: ${command}`);
  })
}));

vi.mock('@tauri-apps/plugin-fs', async () => {
  const fs = await import('node:fs');
  return {
    exists: async (path: string) => fs.existsSync(path),
    readFile: async (path: string) => new Uint8Array(fs.readFileSync(path))
  };
});

import { exportRmvaProject } from './exporter';
import { importRmvaMaps, importRmvaProject, RMVA_DATABASE_FILES } from './importer';

const corpusDir = process.env['MEDOT_RMVA_CORPUS'];
const corpusEnabled = corpusDir !== undefined && corpusDir.length > 0;
const manifestPath = join(
  process.cwd(),
  'vendor',
  'medot-rmva-support',
  'backend',
  'Cargo.toml'
);
const temporaryDirectories: string[] = [];

type GraphRecord = Record<string, unknown>;

function isRecord(value: unknown): value is GraphRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePath(path: string): string {
  return path.replace(/\\/gu, '/');
}

function directoryHash(directory: string): string {
  const hash = createHash('sha256');
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort((left, right) => relative(directory, left).localeCompare(relative(directory, right)));
  for (const path of files) {
    hash.update(relative(directory, path).replace(/\\/gu, '/'));
    hash.update('\0');
    hash.update(readFileSync(path));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function dataFileNames(directory: string): string[] {
  return readdirSync(join(directory, 'Data'), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.rvdata2'))
    .map((entry) => entry.name)
    .filter((name) => name === 'MapInfos.rvdata2' || /^Map\d+\.rvdata2$/u.test(name) ||
      RMVA_DATABASE_FILES.some((file) => basename(file.path) === name))
    .sort();
}

function loadNativeGraphs(projectDirectory: string, fileNames: readonly string[]): void {
  const inspectionDirectory = mkdtempSync(join(tmpdir(), 'medot-rmva-full-corpus-inspect-'));
  temporaryDirectories.push(inspectionDirectory);
  const inspectionNames = new Map<string, string>();
  fileNames.forEach((fileName, index) => {
    const inspectionName = `Map${String(index + 1).padStart(3, '0')}.rvdata2`;
    cpSync(join(projectDirectory, 'Data', fileName), join(inspectionDirectory, inspectionName));
    inspectionNames.set(inspectionName, fileName);
  });

  const result = spawnSync(
    'cargo',
    ['run', '--quiet', '--manifest-path', manifestPath, '--bin', 'rmva-fixtures', '--', 'inspect-maps', inspectionDirectory],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120_000, windowsHide: true }
  );
  if (result.status !== 0) {
    throw new Error(`rmva-fixtures inspect-maps failed (${result.status ?? 'signal'}): ${result.stderr}`);
  }
  const parsed: unknown = JSON.parse(result.stdout);
  if (!isRecord(parsed)) throw new Error('rmva-fixtures inspect-maps returned a non-object JSON value');

  for (const [inspectionName, graph] of Object.entries(parsed)) {
    const fileName = inspectionNames.get(inspectionName);
    if (fileName === undefined) throw new Error(`Unexpected inspected corpus file ${inspectionName}`);
    nativeBridge.graphs.set(normalizePath(join(projectDirectory, 'Data', fileName)), graph);
  }
}

function copyRuntimeProject(source: string, output: string): void {
  cpSync(source, output, {
    recursive: true,
    filter: (path) => !normalizePath(path).includes('/Data/')
  });
  mkdirSync(join(output, 'Data'), { recursive: true });
}

afterEach(() => {
  nativeBridge.graphs.clear();
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('full-project RMVA golden corpus fidelity', () => {
  it.skipIf(!corpusEnabled)(
    'imports and exports every map, MapInfos, and all database tables to a fresh project directory',
    async () => {
      if (corpusDir === undefined || corpusDir.length === 0) {
        throw new Error('MEDOT_RMVA_CORPUS must name the external corpus directory');
      }
      const sourceHash = directoryHash(corpusDir);
      const workspace = mkdtempSync(join(tmpdir(), 'medot-rmva-full-corpus-'));
      temporaryDirectories.push(workspace);
      const workingSource = join(workspace, 'source');
      const outputDir = join(workspace, 'fresh-export');
      cpSync(corpusDir, workingSource, { recursive: true });
      copyRuntimeProject(workingSource, outputDir);

      const fileNames = dataFileNames(workingSource);
      loadNativeGraphs(workingSource, fileNames);
      const importedProject = await importRmvaProject(workingSource);
      expect(importedProject.ok).toBe(true);
      if (!importedProject.ok) throw new Error('Real corpus failed database integrity validation');
      const mapFileNames = fileNames.filter((name) => /^Map\d+\.rvdata2$/u.test(name));
      const importedMaps = await importRmvaMaps(workingSource, mapFileNames);
      const rawTables = new Map(importedProject.rawTables.map((table) => [table.tableId, table.raw]));

      const result = await exportRmvaProject(
        importedMaps.maps,
        importedProject.mapInfos,
        outputDir,
        { sourceDir: workingSource, rawTables, rows: importedProject.database }
      );

      console.info(JSON.stringify({
        maps: importedMaps.maps.length,
        mapInfosFound: Object.keys(importedProject.mapInfos.entries).length > 0,
        databaseTables: rawTables.size,
        fidelity: {
          roundTripEqual: result.roundTripEqual,
          filesExpected: result.filesExpected,
          filesWritten: result.filesWritten,
          filesCompared: result.filesCompared,
          droppedFields: result.droppedFields,
          unsupportedFields: result.unsupportedFields,
          mismatches: result.fileResults.filter((file) => !file.marshalEqual).map((file) => ({
            outputPath: file.outputPath,
            diffSummary: file.diffSummary
          }))
        }
      }));

      expect(importedMaps.maps).toHaveLength(mapFileNames.length);
      expect(importedProject.mapInfos.entries).not.toEqual({});
      expect(rawTables.size).toBe(RMVA_DATABASE_FILES.length);
      expect(result.roundTripEqual).toBe(true);
      expect(result.filesExpected).toBeGreaterThan(0);
      expect(result.filesWritten).toBe(result.filesExpected);
      expect(result.filesCompared).toBe(result.filesExpected);
      expect(result.droppedFields).toEqual([]);
      expect(result.unsupportedFields).toEqual([]);
      expect(directoryHash(corpusDir), 'MEDOT_RMVA_CORPUS source directory hash changed').toBe(sourceHash);

    },
    120_000
  );
});
