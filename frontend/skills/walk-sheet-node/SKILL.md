# Walk-Sheet Node (Legacy Alias)

`walk-sheet-node` is a backward-compatible alias for **`walk-sheet-node-v2`**. Use `walk-sheet-node-v2` as the authoritative entry point; the full instructions live in `walk-sheet-node-v2/SKILL.md`, with companion references under `walk-sheet-node-v2/references/`.

## Key Points

- **Canonical chain (fixed order)**: `sourceInput -> chromaKey{keyColor:"#00ff00",tolerance:60,smoothness:0,spill:0} -> frameAdjust{cell:64x64,resize:68x68,offset:{-3,-3},sampling:"box"} -> mirrorFrames{axis:"horizontal",rows:["up"],columns:[1]} -> frameAlign{horizontal:"center",vertical:"bottom",bottomPadding:0} -> composeSpriteSheet{columns:3,rows:4,padding:0,powerOfTwo:false,outputFormat:"png"} => 192x256`.
- **Sampling**: default `box`; `nearest` is an optional crisp alternative; never `lanczos` or `bilinear`.
- **Layout**: 3 columns x 4 rows, 64x64 cells, row order `down / left / right / up`, column order `[Step A, Neutral, Step B]` (RMVA playback 1-2-3-2). Mirror `left` horizontally for `right`; back-lock `up` by mirroring only its middle column.
- **G0–G9 gates**: G0 192x256, G1 12 non-empty cells, G2 per-frame height 60–64, G3 same-row height delta <= 2, G4 whole-sheet height delta <= 2 (legacy <= 4), G5 `y+h==64` (legacy baseline spread <= 4px), G6 `|center-32| <= 2` and spread <= 4, G7 unique colors <= 12, G8 semi-transparent <= 2%, G9 green residue = 0. `profile:"auto"` selects canonical when all 12 frames satisfy `y+h==64`, otherwise legacy.
- **Tool entry points**: `rmva-support.walkSheet.guard` (evaluate G0–G9 and return fixes), `rmva-support.walkSheet.selftest` (fixture self-test + A/B check, expect fail 0), `rmva-support.walkSheet.ledger` (32-item lesson ledger L01–L32). Use `core.image.measure` at alpha thresholds 16 and 255 to feed the guard.
- **Delivery**: land to `RMProject/Graphics/Characters/$<name>.png` (keep the `$` prefix); `board.submit` paths need the `RMProject/` prefix and real files; deliver a GIF for animation / walk-sheet requests.

Legacy note: the old 0.4.0 defaults (`lanczos` sampling, 5 gates, no profiles) are obsolete; follow `walk-sheet-node-v2`.
