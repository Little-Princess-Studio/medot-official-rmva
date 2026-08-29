import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { marshalDiff } from './marshalEqual';
import { verifyFidelity, type FidelityFileResult } from './verifier';

const MANIFEST_PATH = join(__dirname, '..', '..', '..', 'src-tauri', 'Cargo.toml');
const FIXTURE_DIR = join(__dirname, '__fixtures__');

type GraphRecord = Record<string, unknown>;
let inspectedMapFixture: readonly [GraphRecord, GraphRecord] | undefined;

function isRecord(value: unknown): value is GraphRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const passingFile = (name: string): FidelityFileResult => ({
  sourcePath: `/source/${name}`,
  outputPath: `/output/${name}`,
  kind: 'map',
  written: true,
  compared: true,
  marshalEqual: true,
  sourceHash: `source-${name}`,
  outputHash: `output-${name}`,
  diffSummary: []
});

const classifications = {
  mappedFields: [],
  preservedOpaqueFields: [],
  droppedFields: [],
  unsupportedFields: []
};

function inspectMapFixture(): readonly [GraphRecord, GraphRecord] {
  if (inspectedMapFixture !== undefined) return inspectedMapFixture;
  const result = spawnSync(
    'cargo',
    ['run', '--quiet', '--manifest-path', MANIFEST_PATH, '-p', 'medot-template-rmva', '--bin', 'rmva-fixtures', '--', 'inspect', FIXTURE_DIR],
    { encoding: 'utf8', timeout: 120_000, windowsHide: true }
  );
  if (result.status !== 0) {
    throw new Error(`rmva-fixtures inspect-maps failed (${result.status ?? 'signal'}): ${result.stderr}`);
  }
  const parsed: unknown = JSON.parse(result.stdout);
  if (!isRecord(parsed)) {
    throw new Error('rmva-fixtures inspect-maps returned a non-object JSON value');
  }
  const graphs = parsed['graphs'];
  const roundTripGraphs = parsed['roundTripGraphs'];
  if (!isRecord(graphs) || !isRecord(roundTripGraphs)) {
    throw new Error('Fixture inspection omitted graph collections');
  }
  const graph = graphs['Map001.rvdata2'];
  const roundTripGraph = roundTripGraphs['Map001.rvdata2'];
  if (!isRecord(graph) || !isRecord(roundTripGraph)) {
    throw new Error('Map001.rvdata2 was absent from fixture inspection');
  }
  inspectedMapFixture = [graph, roundTripGraph];
  return inspectedMapFixture;
}

describe('verifyFidelity', () => {
  it('rejects A: three expected files when only two were written', () => {
    const result = verifyFidelity(3, [passingFile('a'), passingFile('b')], classifications);

    expect(result.roundTripEqual).toBe(false);
  });

  it('rejects B: one semantic mismatch among three written and compared files', () => {
    const mismatch: FidelityFileResult = {
      ...passingFile('b'),
      marshalEqual: false,
      diffSummary: ['RPG::Map.@display_name']
    };
    const result = verifyFidelity(3, [passingFile('a'), mismatch, passingFile('c')], classifications);

    expect(result.roundTripEqual).toBe(false);
  });

  it('rejects C: an empty expected file set', () => {
    const result = verifyFidelity(0, [], classifications);

    expect(result.roundTripEqual).toBe(false);
  });

  it('rejects D: a dropped field despite complete file equality', () => {
    const result = verifyFidelity(1, [passingFile('a')], {
      ...classifications,
      droppedFields: ['x']
    });

    expect(result.roundTripEqual).toBe(false);
  });
});

describe('marshalDiff fixture paths', () => {
  it('reports no differences for an unchanged parsed Map001 graph', () => {
    const [source, unchanged] = inspectMapFixture();

    expect(marshalDiff(source, unchanged)).toEqual([]);
  }, 30_000);

  it('reports exactly the mutated Map001 display-name ivar', () => {
    const [source] = inspectMapFixture();
    const mutated = structuredClone(source);
    const ivars = mutated['ivars'];
    if (!isRecord(ivars)) {
      throw new Error('Map001 fixture root has no ivars object');
    }
    ivars['@display_name'] = 'Verifier mutation';

    expect(marshalDiff(source, mutated)).toEqual(['RPG::Map.@display_name']);
  }, 30_000);
});
