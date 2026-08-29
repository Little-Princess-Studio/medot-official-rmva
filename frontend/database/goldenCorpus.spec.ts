import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exportEventCommands, importEventCommands, type JsonGraph } from '../eventCommands';
import { marshalEqual } from '../marshalEqual';
import { commandListToFlow, flowToCommandList } from './eventConvert';

const corpusDir = process.env['MEDOT_RMVA_CORPUS'];
const corpusEnabled = corpusDir !== undefined && corpusDir.length > 0;
const manifestPath = join(
  process.cwd(),
  'vendor',
  'medot-rmva-support',
  'backend',
  'Cargo.toml'
);

type GraphRecord = Record<string, unknown>;

interface CorpusPage {
  readonly mapName: string;
  readonly eventId: string;
  readonly pageIndex: number;
  readonly list: JsonGraph[];
}

function isRecord(value: unknown): value is GraphRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function arrayItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && value['__class'] === 'Array' && Array.isArray(value['items'])) {
    return value['items'];
  }
  return [];
}

function hashEntries(value: unknown): readonly unknown[] {
  return isRecord(value) && value['__class'] === 'Hash' && Array.isArray(value['entries'])
    ? value['entries']
    : [];
}

function ivarsOf(value: unknown): GraphRecord {
  return isRecord(value) && isRecord(value['ivars']) ? value['ivars'] : {};
}

function graphList(value: unknown): JsonGraph[] {
  return arrayItems(value).filter(isRecord);
}

function mapEventPages(mapName: string, mapGraph: unknown): CorpusPage[] {
  const pages: CorpusPage[] = [];
  const events = hashEntries(ivarsOf(mapGraph)['@events']);

  for (const [eventIndex, eventEntry] of events.entries()) {
    if (!Array.isArray(eventEntry) || eventEntry.length < 2) continue;
    const eventGraph = eventEntry[1];
    const eventIvars = ivarsOf(eventGraph);
    const eventId = typeof eventIvars['@id'] === 'number'
      ? String(eventIvars['@id'])
      : `hash-index-${eventIndex}`;
    for (const [pageIndex, pageGraph] of graphList(eventIvars['@pages']).entries()) {
      pages.push({
        mapName,
        eventId,
        pageIndex,
        list: graphList(ivarsOf(pageGraph)['@list'])
      });
    }
  }

  return pages;
}

function firstCommandDifference(source: JsonGraph[], exported: JsonGraph[]): string {
  const limit = Math.min(source.length, exported.length);
  for (let index = 0; index < limit; index += 1) {
    const original = source[index];
    const actual = exported[index];
    if (!marshalEqual(original, actual)) {
      return `index ${index}: original code ${commandCode(original)}, exported code ${commandCode(actual)}`;
    }
  }
  if (source.length !== exported.length) {
    return `list length differs: original ${source.length}, exported ${exported.length}`;
  }
  return 'Marshal graphs differ without an individually differing top-level command';
}

function commandCode(command: JsonGraph | undefined): string {
  const code = ivarsOf(command)['@code'];
  return typeof code === 'number' ? String(code) : '<missing>';
}

function corpusMapPaths(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /^Map\d+\.rvdata2$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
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

function inspectCorpusMaps(directory: string): GraphRecord {
  const result = spawnSync(
    'cargo',
    ['run', '--quiet', '--manifest-path', manifestPath, '--bin', 'rmva-fixtures', '--', 'inspect-maps', directory],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 120_000, windowsHide: true }
  );
  if (result.status !== 0) {
    throw new Error(`rmva-fixtures inspect-maps failed (${result.status ?? 'signal'}): ${result.stderr}`);
  }
  const parsed: unknown = JSON.parse(result.stdout);
  if (!isRecord(parsed)) throw new Error('rmva-fixtures inspect-maps returned a non-object JSON value');
  return parsed;
}

function loadCorpusPages(sourceDir: string): CorpusPage[] {
  const sourceHash = directoryHash(sourceDir);
  const tempDir = mkdtempSync(join(tmpdir(), 'medot-rmva-corpus-'));
  let sourceHashAfter: string;
  try {
    const mapPaths = corpusMapPaths(sourceDir);
    for (const mapPath of mapPaths) copyFileSync(mapPath, join(tempDir, basename(mapPath)));
    const mapGraphs = inspectCorpusMaps(tempDir);

    return Object.entries(mapGraphs)
      .sort()
      .flatMap(([mapName, mapGraph]) => mapEventPages(mapName, mapGraph));
  } finally {
    sourceHashAfter = directoryHash(sourceDir);
    rmSync(tempDir, { recursive: true, force: true });
    expect(sourceHashAfter, 'MEDOT_RMVA_CORPUS source directory hash changed').toBe(sourceHash);
  }
}

describe('L0 golden corpus event-command round-trip', () => {
  it.skipIf(!corpusEnabled)(
    'round-trips every external RMVA corpus event page through the complete flow pipeline',
    () => {
      if (corpusDir === undefined || corpusDir.length === 0) {
        throw new Error('MEDOT_RMVA_CORPUS must name the external corpus directory');
      }
      const corpusPages = loadCorpusPages(corpusDir);
      const codeHistogram = new Map<number, number>();
      const commandCount = corpusPages.reduce((count, page) => count + page.list.length, 0);

      expect(corpusPages.length, 'MEDOT_RMVA_CORPUS must contain at least one event page').toBeGreaterThan(0);
      expect(commandCount, 'MEDOT_RMVA_CORPUS event pages must contain at least one command').toBeGreaterThan(0);

      for (const page of corpusPages) {
        for (const command of page.list) {
          const code = ivarsOf(command)['@code'];
          if (typeof code === 'number') {
            codeHistogram.set(code, (codeHistogram.get(code) ?? 0) + 1);
          }
        }
        const exported = exportEventCommands(
          flowToCommandList(commandListToFlow(importEventCommands(page.list)))
        );
        expect(
          marshalEqual(
            { __class: 'Array', items: exported },
            { __class: 'Array', items: page.list }
          ),
          `${page.mapName}, event ${page.eventId}, page ${page.pageIndex}: ${firstCommandDifference(page.list, exported)}`
        ).toBe(true);
      }

      const histogram = [...codeHistogram.entries()]
        .sort(([left], [right]) => left - right)
        .map(([code, count]) => `${code}:${count}`)
        .join(', ');
      console.info(
        `external RMVA event corpus: ${corpusPages.length} pages, ${commandCount} commands, command-code histogram: ${histogram}`
      );
    },
    120_000
  );

  it.skipIf(corpusEnabled)(
    'explains how to enable the local copyrighted golden corpus',
    () => {
      console.info(
        'SKIP external RMVA event corpus: set MEDOT_RMVA_CORPUS to a real RMVA project directory containing Map*.rvdata2 files.'
      );
    }
  );
});
