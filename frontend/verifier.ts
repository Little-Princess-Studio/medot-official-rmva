import { parseRvdata2 } from './templateBridge';
import { exists, readFile } from '@tauri-apps/plugin-fs';
import { marshalDiff } from './marshalEqual';

const fidelityResultBrand = Symbol('FidelityResult');

export type FidelityFileKind = 'map' | 'database' | 'mapInfos' | 'unknown';

export type FidelityFileResult = {
  readonly sourcePath: string;
  readonly outputPath: string;
  readonly kind: FidelityFileKind;
  readonly written: boolean;
  readonly compared: boolean;
  readonly marshalEqual: boolean;
  readonly byteEqual?: boolean;
  readonly sourceHash: string;
  readonly outputHash?: string;
  readonly diffSummary?: readonly string[];
};

export type FieldClassifications = {
  readonly mappedFields: readonly string[];
  readonly preservedOpaqueFields: readonly string[];
  readonly droppedFields: readonly string[];
  readonly unsupportedFields: readonly string[];
};

export type FidelityResult = {
  readonly roundTripEqual: boolean;
  readonly filesExpected: number;
  readonly filesWritten: number;
  readonly filesCompared: number;
  readonly fileResults: readonly FidelityFileResult[];
  readonly mappedFields: readonly string[];
  readonly preservedOpaqueFields: readonly string[];
  readonly droppedFields: readonly string[];
  readonly unsupportedFields: readonly string[];
  readonly [fidelityResultBrand]: true;
};

export type VerificationTarget = {
  readonly sourcePath: string;
  readonly sourceGraph: unknown;
  readonly outputPath: string;
  readonly kind: FidelityFileKind;
};

function sortedUnique(values: readonly string[]): readonly string[] {
  return Object.freeze([...new Set(values)].sort());
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

export function verifyFidelity(
  filesExpected: number,
  fileResults: readonly FidelityFileResult[],
  classifications: FieldClassifications
): FidelityResult {
  const frozenFiles = Object.freeze(fileResults.map((file) => Object.freeze({
    ...file,
    diffSummary: file.diffSummary === undefined ? undefined : Object.freeze([...file.diffSummary])
  })));
  const filesWritten = frozenFiles.filter((file) => file.written).length;
  const filesCompared = frozenFiles.filter((file) => file.compared).length;
  const mappedFields = sortedUnique(classifications.mappedFields);
  const preservedOpaqueFields = sortedUnique(classifications.preservedOpaqueFields);
  const droppedFields = sortedUnique(classifications.droppedFields);
  const unsupportedFields = sortedUnique(classifications.unsupportedFields);
  const roundTripEqual =
    filesExpected > 0 &&
    filesWritten === filesExpected &&
    filesCompared === filesExpected &&
    frozenFiles.every((file) => file.written && file.compared && file.marshalEqual) &&
    droppedFields.length === 0 &&
    unsupportedFields.length === 0;

  return Object.freeze({
    roundTripEqual,
    filesExpected,
    filesWritten,
    filesCompared,
    fileResults: frozenFiles,
    mappedFields,
    preservedOpaqueFields,
    droppedFields,
    unsupportedFields,
    [fidelityResultBrand]: true as const
  });
}

async function verifyFile(target: VerificationTarget): Promise<FidelityFileResult> {
  const sourceBytes = await exists(target.sourcePath) ? await readFile(target.sourcePath) : undefined;
  const sourceHash = await sha256(sourceBytes ?? new TextEncoder().encode(JSON.stringify(target.sourceGraph)));
  if (!(await exists(target.outputPath))) {
    return Object.freeze({
      sourcePath: target.sourcePath,
      outputPath: target.outputPath,
      kind: target.kind,
      written: false,
      compared: false,
      marshalEqual: false,
      sourceHash
    });
  }

  const outputBytes = await readFile(target.outputPath);
  const outputGraph = await parseRvdata2<unknown>(target.outputPath);
  const outputHash = await sha256(outputBytes);
  const diffSummary = marshalDiff(target.sourceGraph, outputGraph);
  return Object.freeze({
    sourcePath: target.sourcePath,
    outputPath: target.outputPath,
    kind: target.kind,
    written: true,
    compared: true,
    marshalEqual: diffSummary.length === 0,
    ...(sourceBytes === undefined ? {} : { byteEqual: sourceHash === outputHash }),
    sourceHash,
    outputHash,
    diffSummary: Object.freeze(diffSummary)
  });
}

export async function verifyExportedFiles(
  targets: readonly VerificationTarget[],
  classifications: FieldClassifications,
  filesExpected = targets.length
): Promise<FidelityResult> {
  const fileResults = await Promise.all(targets.map(verifyFile));
  return verifyFidelity(filesExpected, fileResults, classifications);
}
