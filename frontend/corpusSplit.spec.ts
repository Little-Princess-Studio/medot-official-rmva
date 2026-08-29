import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const syntheticFixtureSpec = readFileSync(join(__dirname, '__fixtures__', 'fixtures.spec.ts'), 'utf8');
const conditionalTestPattern = /\b(?:describe|it|test)\s*\.\s*(?:runIf|skip|skipIf)\b/u;

describe('RMVA corpus test split', () => {
  it('keeps the synthetic fixture suite independent from opt-in corpus settings', () => {
    expect(syntheticFixtureSpec).not.toMatch(/MEDOT_RMVA_CORPUS|RMVA_TEST_PROJECT/u);
    expect(syntheticFixtureSpec).not.toMatch(conditionalTestPattern);
  });
});
