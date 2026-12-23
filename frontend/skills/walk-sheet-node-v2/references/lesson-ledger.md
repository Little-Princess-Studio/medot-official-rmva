# Walk-Sheet Lesson Ledger

> Two weeks of repeated trial-and-error on 4-direction walk sheets, internalized in one pass into the RMVA template layer.
> Each row = **trigger criterion** (how you know you hit it) + **only correct fix** + **template landing** (which skill section / gate / tool).
> Machine-readable version: `rmva-support.walkSheet.ledger` (returns the same 32 entries).
> Source snapshots: legacy sample (12 colors, alpha=0, height 50–54) and resampled sample (15,357 colors, 175px semi-transparent, height 61–63, `y+h=64`).

| ID | Area | Trigger Criterion | Only Correct Fix | Template Landing |
|---|---|---|---|---|
| L01 | `frameAdjust.cell` | Each output cell is a near-meter-wide empty canvas with the character as a tiny dot in the middle, and no error is raised | `cell` is the output canvas = 64x64; the content size is `resize=68x68`; `offset=-3,-3` | skill §2 · canonical chain §1 · guard G0/G2 fix |
| L02 | `frameAdjust.resize` | `resize` is also set to 64 -> character shrinks below 60 or does not reach the bottom | `resize=68x68` (= cell+4), letting 68 content overflow the 64 canvas and then be cropped | canonical chain §1 step 2 · guard G2 |
| L03 | `frameAdjust.offset` | Content shifts to one side / is not horizontally centered | `offset={-3,-3}`: center 68 content inside the 64 canvas | canonical chain §1 step 2 |
| L04 | `sampling` | Output edges look blurry and the color count explodes (measured 15,357 colors with lanczos vs 12 colors with nearest) | `sampling=box` by default (`nearest` is an optional crisp alternative); never `lanczos` or `bilinear` | skill §2 · guard G7 fix |
| L05 | `chromaKey` | Semi-transparent green fuzz on edges, visible over dark terrain | `keyColor=#00ff00`, `tolerance=60`, `smoothness=0`, `spill=0` | skill §1 · guard G8/G9 |
| L06 | Column order | Character walking animation twitches (middle frame is played twice) | Each row is `[Step A, Neutral, Step B]`; RMVA plays 1 -> 2 -> 3 -> 2, so the middle column plays twice | skill §2 · panel column-order table |
| L07 | `right` row | `right` row does not look like the same character as `left` / costs an extra generation | Always mirror `left` horizontally via `mirrorFrames{axis:"horizontal"}`; never generate `right` separately | skill §2 · canonical chain §1 |
| L08 | `up` row (back lock) | `up` row tail is on the same side in every frame -> twitching | Back-lock the `up` row: mirror only the neutral frame of the `up` row (middle column, `columns:[1]`) | canonical chain §1 · skill §1 |
| L09 | `mirrorFrames` position | Mirroring before resizing -> phase mismatch / distortion | `mirrorFrames` must sit after `frameAdjust` and before `frameAlign` | canonical chain §1 step order · skill §1 |
| L10 | 12-color palette lock | Unique colors > 12; the sheet looks washed out on screen | Unique colors <= 12 (12-color palette lock) | guard G7 |
| L11 | Semi-transparency | Alpha-blended transition pixels appear on edges | Semi-transparent pixels <= 2%; semi-transparent = `sum(nonTransp@alpha16 - nonTransp@alpha255)` | guard G8 (`core.image.measure` run twice) |
| L12 | Green residue | Background keying is incomplete; green fringe remains | Green residue = 0; source background must be pure `#00ff00` | guard G9 |
| L13 | Foot baseline | Character floats 4–8px above the cell bottom | Canonical: every frame `y+h==64`; legacy: foot baseline spread <= 4px | guard G5 |
| L14 | Horizontal center | Character jitters left and right | Per-frame `|center-32| <= 2px` and center spread <= 4px; `frameAlign` horizontal=center | guard G6 |
| L15 | `frameAlign` | Character floats or head is clipped | `horizontal=center`, `vertical=bottom`, `bottomPadding=0` | canonical chain §1 step 4 |
| L16 | Frame height | One frame is tall and another short | Canonical: per-frame height 60–64 | guard G2 |
| L17 | Cross-frame height delta | Three frames in the same row differ in height / proportions drift across directions | Same-row frame height delta <= 2; canonical whole-sheet delta <= 2, legacy whole-sheet delta <= 4 | guard G3 / G4 |
| L18 | `composeSpriteSheet.columns` | Output is not 192x256 | RMVA deliverable `columns=3` -> 192x256; 256px source board `columns=1` -> 768x1024; never mix the two targets | canonical chain §1 · guard G0 fix |
| L19 | `composeSpriteSheet` flags | 256x256 output / seams between cells / not PNG | `padding=0`, `powerOfTwo=false`, `outputFormat=png` | canonical chain §1 step 5 · guard G0 |
| L20 | Row order | Directions are misplaced (`down` plays as `up`) | Row order top to bottom is `down / left / right / up`; 3 columns x 4 rows = 12 cells | skill §2 · guard G1 |
| L21 | `canvas.landOutput` | `targetId` errors / output lands in the wrong place | `targetId` may only come from the `canvas.catalog` whitelist; `.medot/verification` is not a legal target | skill §4 landing rules |
| L22 | `board.submit` | Submit is rejected or output cannot be found | `outputs` paths must use the `RMProject/` prefix and the files must actually exist (write to disk before submitting) | skill §4 landing rules |
| L23 | `canvas.run` failure receipt | Reading the receipt does not reveal the reason (no `errorCode`) | Two forms: `{status:"blocked"}` or a ~2000-character error text; the real error lives only in the node-level `error` field; do not quote "Please enter a prompt of 1–2000 characters and select a supported size." (a false lead) | skill §4 |
| L24 | `waitingApproval` | Stuck / approval revoked | Never poll `waitingApproval`; wait for the approval-completed event | skill §4 |
| L25 | Canvas epoch | Repeated retries after `canvas_scope_changed` | When the epoch increments, retry the same call at most once; never loop recreating canvases | skill §4 |
| L26 | `canvas.applyGraphSpec` | Canvas gets cleared / validation probe corrupts state | Never pass `setName` and never pass `clearFirst`; `applyGraphSpec` has a ~500ms automatic persist side effect, so never use it as a validation probe | skill §4 |
| L27 | Generation-node field combination | Generation node always errors (`completedTargets 0/1`, ComfyUI job never enqueued) | `referenceMode="templateAppearance"` + `pipeline="qwenTemplate"` must not be set together; normal node: `provider="comfyui"`, `model="qwen_image_2.1_int8_convrot.safetensors"`, `size="1024x1024"`, prompt <= 2000 characters | skill §1/§4 |
| L28 | Deliverable format | Static image submitted for an animation request is rejected | Animation / walk-sheet deliverables must be a GIF (or PNG frame sequence plus GIF); never substitute a static image | skill §4 |
| L29 | Canvas concurrency | Multiple `canvas.run` calls on one canvas invalidate the older job | One job per canvas at a time (artist canvases are serial) | skill §4 |
| L30 | Generation prompt | Prompt is too long and gets rejected | Prompt <= 2000 characters (including direction sentences) | skill §4 |
| L31 | Output file name | `$` prefix is lost -> RMVA does not treat the sheet as a single-character 3-frame atlas | `RMProject/Graphics/Characters/$<name>.png`; the `$` prefix must not be dropped | skill §2 landing rules |
| L32 | Input form | Assuming a generation model is required to make prototype strips | Form A (accepted): one 3-frame horizontal strip per direction, 4 strips total, pure `#00ff00` background; the chain is deterministic pixel processing; the three frames must be equal-width crops (exact 3-way crop) | skill §5 · `walk-sheet-node.md` §5 |

## Requirement Coverage Map

| Required coverage item | Ledger entries |
|---|---|
| `frameAdjust` cell (64x64 output canvas) vs resize (68x68) / offset (-3,-3) | L01 L02 L03 |
| Column order `[Step A, Neutral, Step B]` (RMVA plays 1-2-3-2) | L06 |
| `right` always `mirrorFrames`; `up` back lock | L07 L08 L09 |
| `box` sampling default (never lanczos) | L04 |
| 12-color palette lock | L10 |
| Semi-transparent pixels <= 2% | L11 |
| Green residue = 0 | L12 |
| Foot baseline spread <= 4px / `y+h==64` | L13 |
| Horizontal center spread <= 4px | L14 |
| `frameAlign` bottom | L15 |
| Frame height 60–64 | L16 |
| Cross-frame height delta <= 2 | L17 |
| `composeSpriteSheet` columns 1 -> 768x1024 / columns 3 -> 192x256 | L18 |
| `landOutput` target whitelist (`.medot/verification` illegal) | L21 |
| `board.submit` outputs need `RMProject/` prefix and real files | L22 |
| `canvas.run` two failure forms: blocked / 2000-character error | L23 |
| Never poll `waitingApproval` | L24 |
| Canvas epoch increment -> retry once (`canvas_scope_changed`) | L25 |
| GIF delivery (animation always GIF, no static substitute) | L28 |
| Artist canvas serial, no multiple runs on one canvas | L29 |
| Reference: `applyGraphSpec` ~500ms automatic persist side effect | L26 |
| Reference: `referenceMode=templateAppearance` + `pipeline=qwenTemplate` always errors | L27 |

Total: 32 entries. Required coverage: 22/22 items covered (the remaining 10 entries are measured extensions: `chromaKey` parameters, row order, flags, frame height, file name, input form, prompt length, and so on).
