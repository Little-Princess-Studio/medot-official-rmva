# A/B Report: RMVA Walk-Sheet Node 0.4.0 -> 0.5.2

## Baseline (Before)

| Item | Value |
|---|---|
| Package version | `rmva-walk-sheet-node@0.4.0` |
| Skill | `walk-sheet-node`, owner `rmva-walk-sheet-node`, packageVersion `0.4.0` |
| Default sampling | `lanczos` |
| Gates | 5 gates: height 60–64 / cross-frame height delta <= 2 / `y+h==64` / horizontal <= 2px / 192x256 |
| Missing | unique colors, semi-transparency, green residue, empty frames, same-row height delta, profile, fix instructions, lesson ledger |

The baseline contract was reproduced line for line (`evaluateBaselineV040()`) in the original plugin's A/B harness, copying the 0.4.0 `evaluateMeasurement` exactly without strengthening it.

## Candidate (After)

`rmva-walk-sheet-node@0.5.2`: default `sampling=box` (`nearest` optional); G0–G9 ten gates; canonical/legacy dual profiles; per-gate `fix`; 32-item ledger; internalized tools `rmva-support.walkSheet.guard`, `rmva-support.walkSheet.selftest`, and `rmva-support.walkSheet.ledger`.

## A/B Method

On the same batch of **15 fixtures** (3 real-project measured snapshots + 12 single-gate synthetic fixtures), both the baseline contract and the candidate guard were evaluated, and the number of verdicts matching the expected result was compared. Reproducible via the `ab` field returned by `rmva-support.walkSheet.selftest`.

## Quantitative Results (Reproducible via `rmva-support.walkSheet.selftest`)

| Metric | Baseline 0.4.0 | Candidate 0.5.x |
|---|---|---|
| Correct verdicts / total | 8 / 15 | **15 / 15** |
| Missed fixtures | 7: two real snapshots (`real.legacy-nearest@auto->legacy`, `real.resampled-lanczos@auto->canonical`), `synth.colors-13`, `synth.semi-4.88pct`, `synth.green-palette`, `synth.empty-frame-7`, `synth.green-pixels-12` | 0 |
| A/B gate | — | **PASS** (candidate fully correct and strictly better than baseline) |

The 7 missed baseline cases are exactly the pitfalls that actually occurred during walk-sheet iteration: the 12-color lock (15,357 colors), semi-transparency, green residue, empty frames, and legacy assets being misjudged (the 12-color legacy snapshot was wrongly marked FAIL under the 0.4.0 contract).

## Rollback Path

1. **Package-level rollback (preferred)**: 0.4.0 remains in the PackageStore; re-activate `packageVersion: "0.4.0"` for plugin `rmva-walk-sheet-node`.
2. **Source rollback**: the 0.4.0 snapshot can be obtained from the plugin workspace revision (`core.pluginWorkspace.verify` or package unpacking).
3. 0.5.x is an additive change: the `rmva-walk-sheet-4dir` node id is unchanged, no project data is modified, and no project PNG/data/script is touched.

## Open Risk

- A/B is quantified on 15 fixtures only. If the `rmva-support.walkSheet.*` operations are not exposed on the host, the machine gate can only be shown by a plugin panel; verify the tool call chain before relying on it.
