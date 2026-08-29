import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { beforeAll, describe, expect, it } from 'vitest';

const FIXTURE_NAMES = ['Actors.rvdata2', 'Map001.rvdata2', 'System.rvdata2'] as const;
const FIXTURE_DIR = __dirname;
const MANIFEST_PATH = join(__dirname, '..', '..', '..', '..', 'src-tauri', 'Cargo.toml');
const RTP_ASSET_NAMES = [
  'Actor1',
  'Actor2',
  'People1',
  'People2',
  'Monster1',
  'Monster2',
  'Dungeon1',
  'Field1',
  'Battle1',
  'Theme1',
  'Town1'
] as const;

type FixtureInspection = {
  readonly graphs: Record<string, unknown>;
  readonly roundTripStable: Record<string, boolean>;
};

function runFixtureTool(command: 'generate' | 'inspect', fixtureDir: string): string {
  const result = spawnSync(
    'cargo',
    ['run', '--quiet', '--manifest-path', MANIFEST_PATH, '-p', 'medot-template-rmva', '--bin', 'rmva-fixtures', '--', command, fixtureDir],
    { encoding: 'utf8', timeout: 120_000, windowsHide: true }
  );
  if (result.status !== 0) {
    throw new Error(`rmva-fixtures ${command} failed (${result.status ?? 'signal'}): ${result.stderr}`);
  }
  return result.stdout;
}

function inspectFixtures(): FixtureInspection {
  return JSON.parse(runFixtureTool('inspect', FIXTURE_DIR)) as FixtureInspection;
}

function collectObjects(value: unknown, objects: Record<string, unknown>[]): void {
  if (Array.isArray(value)) {
    for (const item of value) collectObjects(item, objects);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  const object = value as Record<string, unknown>;
  objects.push(object);
  for (const child of Object.values(object)) collectObjects(child, objects);
}

function collectStrings(value: unknown, strings: string[]): void {
  if (typeof value === 'string') {
    strings.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, strings);
    return;
  }
  if (typeof value !== 'object' || value === null) return;
  for (const child of Object.values(value)) collectStrings(child, strings);
}

function fixtureHashes(fixtureDir: string): Record<string, string> {
  return Object.fromEntries(FIXTURE_NAMES.map((name) => [
    name,
    createHash('sha256').update(readFileSync(join(fixtureDir, name))).digest('hex')
  ]));
}

describe('synthetic RMVA fixtures', () => {
  let inspection: FixtureInspection | null = null;

  beforeAll(() => {
    inspection = inspectFixtures();
  }, 30_000);

  function parsedFixtures(): FixtureInspection {
    if (inspection === null) throw new Error('Fixture inspection did not complete');
    return inspection;
  }

  it('contains the verifier edge cases in parsed fixture data', () => {
    const inspection = parsedFixtures();
    const objects: Record<string, unknown>[] = [];
    const strings: string[] = [];
    collectObjects(inspection.graphs, objects);
    collectStrings(inspection.graphs, strings);
    const eventCommands = objects.filter((object) => object['__class'] === 'RPG::EventCommand');
    const scriptCodes = eventCommands
      .map((command) => (command['ivars'] as Record<string, unknown>)['@code'])
      .filter((code) => code === 355 || code === 655);
    const cjkScriptLines = strings.filter((value) => /[\u3400-\u9fff]/u.test(value) && value.includes('脚本'));
    const unknownIvars = objects.filter((object) => {
      const ivars = object['ivars'];
      return typeof ivars === 'object' && ivars !== null && '@medot_unknown' in ivars;
    });
    const unknownCodes = eventCommands.filter((command) => {
      const ivars = command['ivars'] as Record<string, unknown>;
      return ivars['@code'] === 987;
    });

    expect(scriptCodes).toEqual([355, 655]);
    expect(cjkScriptLines).toHaveLength(2);
    expect(unknownIvars).toHaveLength(1);
    expect(unknownCodes).toHaveLength(1);
  });

  it('keeps every parsed graph stable through parse, dump, and parse', () => {
    const inspection = parsedFixtures();
    expect(inspection.roundTripStable).toEqual({
      'Actors.rvdata2': true,
      'Map001.rvdata2': true,
      'System.rvdata2': true
    });
  });

  it('contains no well-known RTP asset names', () => {
    const inspection = parsedFixtures();
    const strings: string[] = [];
    collectStrings(inspection.graphs, strings);
    const matches = strings.filter((value) => RTP_ASSET_NAMES.some((name) => value.includes(name)));
    expect(matches).toEqual([]);
  });

  it('regenerates byte-identically in independent directories', () => {
    const firstDir = mkdtempSync(join(tmpdir(), 'medot-rmva-fixtures-first-'));
    const secondDir = mkdtempSync(join(tmpdir(), 'medot-rmva-fixtures-second-'));
    try {
      runFixtureTool('generate', firstDir);
      const firstHashes = fixtureHashes(firstDir);
      runFixtureTool('generate', firstDir);
      runFixtureTool('generate', secondDir);
      expect(readdirSync(firstDir).sort()).toEqual([...FIXTURE_NAMES].sort());
      expect(readdirSync(secondDir).sort()).toEqual([...FIXTURE_NAMES].sort());
      expect(fixtureHashes(firstDir)).toEqual(firstHashes);
      expect(fixtureHashes(secondDir)).toEqual(firstHashes);
    } finally {
      rmSync(firstDir, { recursive: true, force: true });
      rmSync(secondDir, { recursive: true, force: true });
    }
  }, 30_000);
});
