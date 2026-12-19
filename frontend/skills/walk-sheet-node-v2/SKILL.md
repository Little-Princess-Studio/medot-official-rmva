# RMVA Walk-Sheet Node v2

The authoritative entry point for RMVA 4-direction walk sheets (`walk-sheet-node-v2`). Following this page is intended to produce an accepted sheet on the first pass (zero retries). The complete 32-item lesson ledger is available from `rmva-support.walkSheet.ledger` or `references/lesson-ledger.md`.

**Companion references:**
- `references/walk-sheet-node.md` — node contract, chain table, gate matrix, input forms, and platform constraints.
- `references/lesson-ledger.md` — full lesson ledger L01–L32 plus the requirement coverage map.
- `references/ab-report.md` — A/B contract summary: 0.4.0 baseline vs 0.5.x guard.
- Backward-compatible alias id: `walk-sheet-node` (see `walk-sheet-node/SKILL.md`).

## 1. Canonical Chain (Fixed Order)

`sourceInput -> chromaKey{keyColor:"#00ff00",tolerance:60,smoothness:0,spill:0} -> frameAdjust{cell:64x64,resize:68x68,offset:{-3,-3},sampling:"box"} -> mirrorFrames{axis:"horizontal",rows:["up"],columns:[1]} -> frameAlign{horizontal:"center",vertical:"bottom",bottomPadding:0} -> composeSpriteSheet{columns:3,rows:4,padding:0,powerOfTwo:false,outputFormat:"png"} => 192x256`

The order must never be rearranged: `chromaKey`, then `frameAdjust`, then `mirrorFrames`, then `frameAlign`, then `composeSpriteSheet`. When producing the `right` row, mirror the accepted `left` row horizontally; that mirroring also belongs after `frameAdjust` and before `frameAlign`.

## 2. Semantics (Most Common Mistakes)

- `cell` is the output canvas (64x64); `resize` is the content scale (68x68); `offset` is `-3,-3`. Putting 980 into `cell` does not raise an error, but silently produces a blank sheet (L01).
- `sampling` defaults to `box`. `nearest` is an optional crisp alternative; never use `lanczos` or `bilinear` (or `bicubic`). A measured `lanczos` sheet had 15,357 colors plus 175 semi-transparent pixels, while the `nearest` sheet had 12 colors and 0 semi-transparent pixels (L04).
- Column order is `[Step A, Neutral, Step B]`: RMVA playback order is 1 -> 2 -> 3 -> 2, so the middle column is played twice (L06).
- The `right` row is always a horizontal mirror of the `left` row via `mirrorFrames{axis:"horizontal"}`; never generate it separately (L07). The `up` row is back-locked: mirror only the middle column of the `up` row (`columns:[1]`) (L08). `mirrorFrames` must sit after `frameAdjust` and before `frameAlign` (L09).
- Row order from top to bottom is `down / left / right / up`; 3 columns x 4 rows = 12 cells (L20).
- `composeSpriteSheet`: `columns=3` produces 192x256 (the RMVA deliverable); `columns=1` produces 768x1024 (a 256px source board, not a deliverable); use `padding=0` and `powerOfTwo=false` (L18/L19).
- The deliverable lands at `RMProject/Graphics/Characters/$<name>.png`. The `$` prefix marks a single-character 3-frame atlas; do not drop it when renaming (L31).

## 3. Acceptance Gates (No Visual Guesswork; Always Run the Guard)

Canonical profile (`auto` selects canonical when all 12 frames satisfy `y+h == 64`):
- G0: sheet is 192x256.
- G1: 3x4 = 12 non-empty cells.
- G2: per-frame height 60–64.
- G3: same-row height delta <= 2.
- G4: whole-sheet height delta <= 2.
- G5: `y+h == 64` for every frame.
- G6: per-frame `|center-32| <= 2px` and center spread <= 4px.
- G7: unique colors <= 12.
- G8: semi-transparent pixels <= 2%.
- G9: green residue = 0.

Legacy profile (regression for historical assets):
- G0, G1, G6, G7, G8, and G9 are the same as canonical.
- G3: same-row height delta <= 2.
- G4: whole-sheet height delta <= 4.
- G5: foot baseline spread <= 4px (do not require 60–64 height or `y+h == 64`).

Usage: call `core.image.measure{grid:{cols:3,rows:4}}` at `alphaThreshold: 16` to obtain `M16`, and again at `alphaThreshold: 255` to obtain `M255` (semi-transparent pixels = `sum(nonTransp@16 - nonTransp@255)`). Then call `rmva-support.walkSheet.guard({measurement:M16, strictMeasurement:M255})`; the tool can also take an explicit `profile` (`"canonical" | "legacy" | "auto"`). When `ok:false`, follow each entry in `report.fixes` (every entry carries a parameter-level fix); never just return "fail" without a fix. Use `rmva-support.walkSheet.ledger` for the 32-entry ledger and `rmva-support.walkSheet.selftest` for the self-test and A/B check (`fail` must be 0).

## 4. Platform Pitfalls (Canvas / Approval / Delivery; Hard Constraints)

- `canvas.applyGraphSpec`: never pass `setName`, and never pass `clearFirst` (they trigger `canvas_scope_changed` and clear the canvas). It also has a ~500ms automatic persist side effect, so never use it as a validation probe.
- `canvas.run` failure receipts have no `errorCode`: you get either `{status:"blocked"}` or a ~2000-character error text. The real cause lives only in the node-level `error` field. Do not quote "Please enter a prompt of 1–2000 characters and select a supported size." (a false lead).
- Normal generation node: `provider="comfyui"`, `model="qwen_image_2.1_int8_convrot.safetensors"`, `size="1024x1024"`, prompt <= 2000 characters; do not set `referenceMode` or `pipeline`. Setting `referenceMode="templateAppearance"` together with `pipeline="qwenTemplate"` always errors (`completedTargets 0/1`).
- Never fire multiple `canvas.run` calls on the same canvas (the older job is invalidated). Artist canvases are serial: one running job per canvas.
- Never poll the `waitingApproval` state. When the canvas epoch increments (`canvas_scope_changed`), retry the same call at most once; never loop recreating canvases.
- `canvas.landOutput` `targetId` may only come from the `canvas.catalog` whitelist; `.medot/verification` is not a legal target.
- `board.submit` outputs must use the `RMProject/` prefix and the files must actually exist (write to disk before submitting).
- Animation / walk-sheet deliverables must be a GIF (or PNG frame sequence plus GIF); never substitute a static image.

## 5. One-Pass Workflow

1. Build the canonical chain (include `mirrorFrames` on the `up` row and mirror the `left` row for `right`).
2. Run `composeSpriteSheet` to produce the 192x256 sheet.
3. Run `core.image.measure` twice (`alphaThreshold` 16 and 255).
4. Call `rmva-support.walkSheet.guard`; it must return `ok:true`.
5. Land to `RMProject/Graphics/Characters/$<name>.png`.
6. Call `board.submit` with `RMProject/...` paths.
7. Confirm `rmva-support.walkSheet.selftest` reports `fail 0`.

Form A (already accepted, zero model calls): one 3-frame horizontal prototype strip per direction (4 strips total), on a pure `#00ff00` background, with three equal-width centered frames split by an exact 3-way crop.

## 6. Tools

- `rmva-support.walkSheet.guard` — evaluate G0–G9 from `core.image.measure` results (`M16` + `M255`) and return parameter-level fixes.
- `rmva-support.walkSheet.selftest` — fixture self-test plus the 0.4.0 baseline A/B check; expect fail 0.
- `rmva-support.walkSheet.ledger` — the 32-entry lesson ledger (id, area, trigger criterion, only correct fix, template landing).
- Pixel measurement uses `core.image.measure`; visual review uses `core.image.inspect` / `core.image.composeDiagnostic`.

## 7. Legacy Entry Note

The skill id `walk-sheet-node` (owner `rmva-walk-sheet-node`, packageVersion 0.4.0) is obsolete: its default sampling was `lanczos`, it had no unique-color / semi-transparent / green-residue gates, and it had no profiles. Use `walk-sheet-node-v2` or package version >= 0.5.x. The id `walk-sheet-node` remains only as a backward-compatible alias that points here; its full instructions live in `walk-sheet-node-v2/SKILL.md`.
