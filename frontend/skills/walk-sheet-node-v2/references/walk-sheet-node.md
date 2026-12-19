# RMVA 4-Direction Walk-Sheet Node (`rmva-walk-sheet-node`)

The template layer for "prototype strips -> 4-direction walk sheet" after internalizing repeated walk-sheet trial-and-error: fixed chain + quantitative guard + 32-item lesson ledger.

- Node id: `rmva-walk-sheet-4dir`
- Target template: `rmva`
- Canonical skill: `walk-sheet-node-v2` (backward-compatible alias: `walk-sheet-node`)
- Internalized tools: `rmva-support.walkSheet.guard` / `rmva-support.walkSheet.selftest` / `rmva-support.walkSheet.ledger`

## 1. Node Semantics

Input: prototype strips (Form A: one 3-frame horizontal strip per direction, 4 strips total, pure `#00ff00` background). Output: a **192x256** RMVA 4-direction walk sheet, 3 columns x 4 rows, **64x64** per cell, row order `down / left / right / up`.

## 2. Canonical Chain (Order Is Fixed)

| # | Kind | Parameters |
|---|---|---|
| 1 | `chromaKey` | `keyColor=#00ff00`, `tolerance=60`, `smoothness=0`, `spill=0` |
| 2 | `frameAdjust` | `cell={64,64}` (output canvas), `resize={68,68}` (content), `offset={-3,-3}`, **`sampling=box`** (default; `nearest` optional) |
| 3 | `mirrorFrames` | `axis=horizontal`; for the `up` row apply only to the neutral middle column (`columns:[1]`), and mirror the accepted `left` row horizontally for `right`; must sit after `frameAdjust` and before `frameAlign` |
| 4 | `frameAlign` | `horizontal=center`, `vertical=bottom`, `bottomPadding=0` |
| 5 | `composeSpriteSheet` | `columns=3`, `rows=4`, `padding=0`, `powerOfTwo=false`, `outputFormat=png` |

The 192x256 deliverable uses `columns=3`; a 256px source board uses `columns=1` (768x1024). The two targets must not be mixed.

## 3. Top Three Pitfalls

1. **`cell` vs `resize`**: `cell` is the output canvas (64x64), `resize` is the content scale (68x68), and `offset` is -3,-3. Putting 980 into `cell` does not raise an error, but produces 980 empty cells.
2. **`sampling` must be `box` (default) or `nearest`**: the 0.4.0 default `lanczos` measured 15,357 colors plus 175px semi-transparent edges on a test sheet (breaking the 12-color lock); the `nearest` sheet measured 12 colors and 0 semi-transparent pixels. Never use `lanczos` or `bilinear`.
3. **Column order `[Step A, Neutral, Step B]`**: RMVA plays 1 -> 2 -> 3 -> 2, so the middle column plays twice; `right` is a horizontal mirror of `left`, and `up` mirrors only the middle column.

## 4. Quantitative Guard (G0–G9)

`rmva-support.walkSheet.guard({measurement, strictMeasurement, profile})` takes the raw output of `core.image.measure{grid:{cols:3,rows:4}}` run once at `alphaThreshold: 16` (`measurement`) and once at `alphaThreshold: 255` (`strictMeasurement`).

| Gate | Criterion | Canonical | Legacy |
|---|---|---|---|
| G0 | Sheet is 192x256 | yes | yes |
| G1 | 3 columns x 4 rows = 12 non-empty cells | yes | yes |
| G2 | Per-frame height 60–64 | enforced | skipped |
| G3 | Same-row cross-frame height delta <= 2 | yes | yes |
| G4 | Whole-sheet 12-frame height delta | <= 2 | <= 4 |
| G5 | Foot baseline | every frame `y+h==64` | baseline spread <= 4px |
| G6 | Horizontal | per-frame `|center-32| <= 2` and spread <= 4 | same |
| G7 | Unique colors <= 12 | yes | yes |
| G8 | Semi-transparent <= 2% (`sum(nonTransp@16 - nonTransp@255) / total pixels`) | yes | yes |
| G9 | Green residue = 0 (explicit green or no green-key hit in top palette) | yes | yes |

`profile:"auto"` (default): if all 12 frames satisfy `y+h == 64`, use canonical; otherwise use legacy. On failure, `report.fixes[]` gives a parameter-level fix per gate (never just a bare "fail").

Measured regression snapshots:
- The legacy-shaped snapshot (12 colors, alpha=0, height 50–54): auto -> legacy **all green** (10/10 evaluated gates pass, G2 skipped); direct canonical -> FAIL (G2 50–54, G4 span 4, G5 56–60) with 3 fixes.
- The resampled snapshot (15,357 colors, 175px semi-transparent, height 61–63, `y+h=64`): auto -> canonical -> FAIL G7 (15,357 colors), geometry gates green (61–63, `y+h=64`, span 2, semi-transparent 0.36%).

## 5. Input Contract

| Form | Prototype strips needed | Generation inside the node? |
|---|---|---|
| A (verified) | 1 strip of 3 frames per direction, 4 strips total | Yes (deterministic pixel processing, zero model calls) |
| B | 1 reference portrait expanded externally by AI into 4 directions x 3 frames = 12 frames | No |
| C | 12 single-frame images | No (first compose them into 4 horizontal strips) |

## 6. Parameters and Traps

- `sampling`: `box` (default, preferred) | `nearest` (optional crisp alternative) | `area` | `lanczos` (forbidden; `bilinear` also forbidden).
- `tolerance`: `0..255`, default 60; `smoothness` / `spill` are always 0 and not exposed.
- `cell`: default 64 (16..256); `resize = cell+4`; `offset` is always `-3,-3`.
- `sheetFile`: default `$<name>.png`; the `$` prefix must not be dropped.

## 7. Platform Constraints (Canvas / Approval / Delivery)

- `canvas.applyGraphSpec`: never pass `setName` and never pass `clearFirst`; it has a ~500ms automatic persist side effect, so never use it as a validation probe.
- `canvas.run` failure receipts take two forms: `{status:"blocked"}` or a ~2000-character error; the real error lives only in the node-level `error` field; do not quote "Please enter a prompt of 1–2000 characters..." (a false lead).
- `referenceMode="templateAppearance"` + `pipeline="qwenTemplate"` set together always errors.
- Never fire multiple `canvas.run` calls on the same canvas; never poll `waitingApproval`; when the epoch increments (`canvas_scope_changed`), retry the same call at most once.
- `canvas.landOutput` `targetId` may only come from the `canvas.catalog` whitelist; `.medot/verification` is illegal.
- `board.submit` `outputs` must use the `RMProject/` prefix and the files must actually exist.
- Animation / walk-sheet deliverables must be GIF; never substitute a static image.

## 8. Companion Documents

- `references/lesson-ledger.md` — 32-item lesson ledger L01–L32 and coverage map.
- `references/ab-report.md` — 0.4.0 baseline vs 0.5.x candidate A/B contract and rollback.
- `../SKILL.md` — authoritative skill instructions (`walk-sheet-node-v2`).
