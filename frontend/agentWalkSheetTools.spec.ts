import { describe, expect, it } from 'vitest';
import { createRmvaWalkSheetTools } from './agentWalkSheetTools';
import { SYNTH_COLORS_13, SYNTH_EMPTY_FRAME, SYNTH_GOOD, SYNTH_GOOD_STRICT } from './walkSheet/walkSheetFixtures';
import type { GuardReport } from './walkSheet/walkSheetGuard';
import type { SelftestCaseResult } from './walkSheet/walkSheetFixtures';
import type { LedgerEntry } from './walkSheet/walkSheetLedger';

interface SelftestPayload {
  passed: number;
  failed: number;
  total: number;
  results: SelftestCaseResult[];
}

interface LedgerPayload {
  total: number;
  count: number;
  entries: LedgerEntry[];
}

function tool(name: string) {
  const found = createRmvaWalkSheetTools().find(candidate => candidate.name === name);
  if (!found) throw new Error(`Missing walk-sheet tool: ${name}`);
  return found;
}

describe('rmva walk-sheet agent tools', () => {
  it('exposes three read-only reader tools', () => {
    const tools = createRmvaWalkSheetTools();
    expect(tools.map(entry => entry.name)).toEqual([
      'rmva-support.walkSheet.guard',
      'rmva-support.walkSheet.selftest',
      'rmva-support.walkSheet.ledger'
    ]);
    for (const entry of tools) {
      expect(entry.effect).toBe('read');
      expect(entry.audience).toBe('readers');
      expect(entry.persistence).toBe('none');
    }
  });

  it('passes all 15 built-in selftest fixtures', async () => {
    const result = await tool('rmva-support.walkSheet.selftest').invoke({}) as SelftestPayload;
    expect(result.total).toBe(15);
    expect(result.passed).toBe(15);
    expect(result.failed).toBe(0);
    expect(result.results).toHaveLength(15);
    expect(result.results.every(entry => entry.ok)).toBe(true);
    expect(result.results.filter(entry => !entry.ok)).toEqual([]);
  });

  it('passes a canonical 192x256 measurement', async () => {
    const report = await tool('rmva-support.walkSheet.guard').invoke({
      measurement: SYNTH_GOOD,
      strictMeasurement: SYNTH_GOOD_STRICT,
      profile: 'canonical'
    }) as GuardReport;
    expect(report.ok).toBe(true);
    expect(report.profile).toBe('canonical');
    expect(report.failed).toBe(0);
    expect(report.fixes).toEqual([]);
    expect(report.gates.map(gate => gate.id)).toEqual(['G0', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9']);
    expect(report.gates.every(gate => gate.status === 'pass')).toBe(true);
  });

  it('rejects violating measurements with actionable fix hints', async () => {
    const colorReport = await tool('rmva-support.walkSheet.guard').invoke({
      measurement: SYNTH_COLORS_13,
      strictMeasurement: SYNTH_GOOD_STRICT
    }) as GuardReport;
    expect(colorReport.ok).toBe(false);
    expect(colorReport.gates.find(gate => gate.id === 'G7')?.status).toBe('fail');
    const colorFix = colorReport.fixes.join('\n');
    expect(colorFix).toContain('sampling');
    expect(colorFix).toContain('box');
    expect(colorFix).toContain('nearest');
    expect(colorFix).toContain('smoothness=0');

    const emptyReport = await tool('rmva-support.walkSheet.guard').invoke({
      measurement: SYNTH_EMPTY_FRAME,
      strictMeasurement: SYNTH_GOOD_STRICT
    }) as GuardReport;
    expect(emptyReport.ok).toBe(false);
    expect(emptyReport.gates.find(gate => gate.id === 'G1')?.status).toBe('fail');
    expect(emptyReport.fixes.join('\n')).toContain('12 格');
  });

  it('returns the full 32-item ledger and supports id/tag filters', async () => {
    const ledger = tool('rmva-support.walkSheet.ledger');
    const all = await ledger.invoke({}) as LedgerPayload;
    expect(all.total).toBe(32);
    expect(all.count).toBe(32);
    expect(all.entries).toHaveLength(32);
    expect(new Set(all.entries.map(entry => entry.id)).size).toBe(32);

    const byId = await ledger.invoke({ id: 'l04' }) as LedgerPayload;
    expect(byId.count).toBe(1);
    expect(byId.entries[0]).toMatchObject({ id: 'L04', area: 'sampling' });
    expect(byId.entries[0].answer).toContain('box');
    expect(byId.entries[0].answer).toContain('nearest');

    const byTag = await ledger.invoke({ tag: 'chromakey' }) as LedgerPayload;
    expect(byTag.count).toBe(1);
    expect(byTag.entries[0].id).toBe('L05');

    const missing = await ledger.invoke({ id: 'L99' }) as LedgerPayload;
    expect(missing.count).toBe(0);
    expect(missing.entries).toEqual([]);
  });
});
