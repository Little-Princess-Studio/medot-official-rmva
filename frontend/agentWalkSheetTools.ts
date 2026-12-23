import type { ToolDefinition } from '@core/agent/ToolRegistry';
import {
  evaluateGuard,
  type GuardOptions,
  type GuardProfileRequest,
  type MeasuredFrame,
  type SheetMeasurement
} from './walkSheet/walkSheetGuard';
import { runSelftest } from './walkSheet/walkSheetFixtures';
import { WALK_SHEET_LEDGER, type LedgerEntry } from './walkSheet/walkSheetLedger';

const namespace = 'rmva-support.walkSheet';
const metadata = { owner: 'rmva-support', scope: 'app', majorVersion: 1 } as const;
const measurementSchema = {
  type: 'object',
  additionalProperties: true,
  description: 'Raw measurement output from the image-measurement capability.'
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function finiteNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${field} must be a finite number.`);
  return value;
}

function parseFrame(value: unknown, field: string): MeasuredFrame {
  if (!isRecord(value)) throw new Error(`${field} must be an object.`);
  const frame: MeasuredFrame = {
    frameIndex: finiteNumber(value.frameIndex, `${field}.frameIndex`),
    col: finiteNumber(value.col, `${field}.col`),
    row: finiteNumber(value.row, `${field}.row`),
    x: finiteNumber(value.x, `${field}.x`),
    y: finiteNumber(value.y, `${field}.y`),
    width: finiteNumber(value.width, `${field}.width`),
    height: finiteNumber(value.height, `${field}.height`)
  };
  if (value.rawAlphaZeroHeight !== undefined) frame.rawAlphaZeroHeight = finiteNumber(value.rawAlphaZeroHeight, `${field}.rawAlphaZeroHeight`);
  if (value.edgeNoiseDelta !== undefined) frame.edgeNoiseDelta = finiteNumber(value.edgeNoiseDelta, `${field}.edgeNoiseDelta`);
  if (value.nonTransparentPixels !== undefined) frame.nonTransparentPixels = finiteNumber(value.nonTransparentPixels, `${field}.nonTransparentPixels`);
  return frame;
}

function parseMeasurement(value: unknown, field: string): SheetMeasurement {
  if (!isRecord(value)) throw new Error(`${field} must be an object.`);
  if (!isRecord(value.grid)) throw new Error(`${field}.grid must be an object.`);
  if (!Array.isArray(value.perFrame)) throw new Error(`${field}.perFrame must be an array.`);
  const grid = value.grid;
  const measurement: SheetMeasurement = {
    imageWidth: finiteNumber(value.imageWidth, `${field}.imageWidth`),
    imageHeight: finiteNumber(value.imageHeight, `${field}.imageHeight`),
    grid: {
      cols: finiteNumber(grid.cols, `${field}.grid.cols`),
      rows: finiteNumber(grid.rows, `${field}.grid.rows`)
    },
    perFrame: value.perFrame.map((frame, index) => parseFrame(frame, `${field}.perFrame[${index}]`))
  };
  if (grid.cellWidth !== undefined) measurement.grid.cellWidth = finiteNumber(grid.cellWidth, `${field}.grid.cellWidth`);
  if (grid.cellHeight !== undefined) measurement.grid.cellHeight = finiteNumber(grid.cellHeight, `${field}.grid.cellHeight`);
  if (value.uniqueColorCount !== undefined) measurement.uniqueColorCount = finiteNumber(value.uniqueColorCount, `${field}.uniqueColorCount`);
  if (value.topPalette !== undefined) {
    if (!Array.isArray(value.topPalette) || value.topPalette.some(color => typeof color !== 'string')) {
      throw new Error(`${field}.topPalette must be an array of strings.`);
    }
    measurement.topPalette = [...value.topPalette];
  }
  if (value.alphaThreshold !== undefined) measurement.alphaThreshold = finiteNumber(value.alphaThreshold, `${field}.alphaThreshold`);
  if (value.minHeight !== undefined) measurement.minHeight = finiteNumber(value.minHeight, `${field}.minHeight`);
  if (value.maxHeight !== undefined) measurement.maxHeight = finiteNumber(value.maxHeight, `${field}.maxHeight`);
  return measurement;
}

function parseProfile(value: unknown): GuardProfileRequest {
  if (value === undefined) return 'auto';
  if (value === 'auto' || value === 'canonical' || value === 'legacy') return value;
  throw new Error('profile must be one of auto, canonical, legacy.');
}

function optionalNonNegative(value: unknown, field: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = finiteNumber(value, field);
  if (parsed < 0) throw new Error(`${field} must be non-negative.`);
  return parsed;
}

function guardOptions(args: Record<string, unknown>): GuardOptions {
  const options: GuardOptions = { profile: parseProfile(args.profile) };
  if (args.strictMeasurement !== undefined) options.strictMeasurement = parseMeasurement(args.strictMeasurement, 'strictMeasurement');
  const semi = optionalNonNegative(args.semiTransparentPixels, 'semiTransparentPixels');
  if (semi !== undefined) options.semiTransparentPixels = semi;
  const green = optionalNonNegative(args.greenResidualPixels, 'greenResidualPixels');
  if (green !== undefined) options.greenResidualPixels = green;
  if (args.sheetName !== undefined) {
    if (typeof args.sheetName !== 'string' || args.sheetName.length === 0) throw new Error('sheetName must be a non-empty string.');
    options.sheetName = args.sheetName;
  }
  return options;
}

function parseLedgerId(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error('id must be a non-empty string.');
  return value.trim();
}

function parseLedgerTag(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0) throw new Error('tag must be a non-empty string.');
  return value.trim();
}

function filterLedger(args: Record<string, unknown>): LedgerEntry[] {
  const id = parseLedgerId(args.id);
  const tag = parseLedgerTag(args.tag);
  let entries = WALK_SHEET_LEDGER;
  if (id !== undefined) {
    const needle = id.toLowerCase();
    entries = entries.filter(entry => entry.id.toLowerCase() === needle);
  }
  if (tag !== undefined) {
    const needle = tag.toLowerCase();
    entries = entries.filter(entry => entry.area.toLowerCase().includes(needle) || entry.id.toLowerCase() === needle);
  }
  return entries;
}

const guardInputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    measurement: measurementSchema,
    strictMeasurement: {
      ...measurementSchema,
      description: 'Same sheet measured with alphaThreshold 255, used to derive the semi-transparent pixel count.'
    },
    profile: {
      type: 'string',
      enum: ['auto', 'canonical', 'legacy'],
      description: 'auto: canonical when all 12 frame bottoms equal 64, otherwise legacy.'
    },
    semiTransparentPixels: { type: 'number', minimum: 0 },
    greenResidualPixels: { type: 'number', minimum: 0 },
    sheetName: { type: 'string', minLength: 1, maxLength: 192 }
  },
  required: ['measurement']
};

const ledgerInputSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    id: { type: 'string', minLength: 1, maxLength: 16, description: 'Exact lesson ID such as L04.' },
    tag: { type: 'string', minLength: 1, maxLength: 128, description: 'Case-insensitive match against lesson area or ID.' }
  }
};

export function createRmvaWalkSheetTools(): ToolDefinition[] {
  return [
    { ...metadata, name: `${namespace}.guard`, effect: 'read', audience: 'readers', persistence: 'none',
      description: 'Evaluate the quantitative G0–G9 walk-sheet guard on an image measurement (plus optional alphaThreshold 255 re-measurement, semi-transparent pixel count, green residual count, and auto/canonical/legacy profile). Returns each gate pass/fail/skip with actionable parameter fixes. Read-only.',
      inputSchema: guardInputSchema,
      async invoke(args) {
        const measurement = parseMeasurement(args.measurement, 'measurement');
        return evaluateGuard(measurement, guardOptions(args));
      } },
    { ...metadata, name: `${namespace}.selftest`, effect: 'read', audience: 'readers', persistence: 'none',
      description: 'Run the 15 built-in walk-sheet fixtures (including real project measurement snapshots) through the G0–G9 guard. Returns passed, failed, total, and per-fixture results. Read-only.',
      inputSchema: { type: 'object', additionalProperties: false, properties: {} },
      async invoke() {
        const selftest = runSelftest();
        return {
          passed: selftest.total - selftest.fail,
          failed: selftest.fail,
          total: selftest.total,
          results: selftest.cases
        };
      } },
    { ...metadata, name: `${namespace}.ledger`, effect: 'read', audience: 'readers', persistence: 'none',
      description: 'Return the 32-item walk-sheet lesson ledger, optionally filtered by exact lesson id or by tag (case-insensitive area/ID match). Read-only.',
      inputSchema: ledgerInputSchema,
      async invoke(args) {
        const entries = filterLedger(args);
        return { total: WALK_SHEET_LEDGER.length, count: entries.length, entries };
      } }
  ];
}
