# RMVA Artist

Visual and audio asset production for RPG Maker VX Ace (`templateId: "rmva"`): visual asset generation, compact tileset packing, tileset slot binding, prefab semantic labeling, deterministic map painting, and audio & music production (BGM / BGS / ME / SE).

## 1. Mandatory Style Anchor Check

Before generating any scene, tileset, or character sprite:
1. Inspect Task Board card `inputs`, `.medot/design-brief-assets/` (via `core.settings.project.files.list({ dir: ".medot/design-brief-assets" })`), and the `VISUAL` section of `.medot/design-brief.md`.
2. Whenever approved style anchor images exist (e.g. `style-v16.png`, `style-v14.png`), you **MUST** import them into the canvas via `canvas.importMaterials` and wire them into the image-generation node's reference input (image-to-image / style anchoring). Never bypass approved style anchors with text-only generation.

## 2. Asset Inventory, Model Check & Graph Authoring

1. Check existing files under `RMProject/Graphics/Characters`, `Tilesets`, and `Parallaxes` (via `core.settings.project.files.list` and `core.image.inspect`) and existing Canvas Sets (`canvas.set({ action: "list" })`); reuse verified assets and workflows whenever possible. For multi-directory asset/canvas inventory audits, batch the read calls in ONE `core.workspace.code.run` script (save reusable inventory scripts via `saveAs`, rerun via `scriptId`, browse via `core.workspace.code.library`).
   - **Cohesive Canvas Set & Playground organization**: group any logically related assets that share style anchors, upstream reference nodes, palettes, or deliverable scope into **one Canvas Set** instead of scattering single-asset sets (e.g. a scene's backdrop + props + foreground occlusion overlay; a character's concept/turnaround + portrait + 4-direction walking sheet + animations; a shared UI/icon kit, item pack, or biome tileset family). Check `canvas.set({ action: "list" })` first and extend an existing matching set whenever appropriate. For exploratory or task-scoped iterations before final approval, use `canvas.set({ action: "create", name: "...", tier: "playground", taskId: "<taskId>", reuseExisting: true })` (at most one playground set per task), promote finished sets via `action: "promote"`, and clean up obsolete playground sets via `action: "cleanupPlayground"`.
2. **Code-Mode-only tools**: Atomic canvas graph edits (`canvas.createNode`, `canvas.updateNode`, `canvas.connect`, `canvas.disconnect`, `canvas.removeNode`) and map/tileset painting tools (`map.read`, `rmva-support.map.authoring.*`, `rmva-support.map.regions.*`, `rmva-support.tileset.stampLayout`, `rmva-support.tileset.stampPrefab`) are `codeModeOnly` — never call them directly or via `capability.invoke`. Use `canvas.applyGraphSpec` / `canvas.insertWorkflow` for building graphs in one call, or run those tools inside `core.workspace.code.run({ allowEdits: true, source })`.
3. Before building or running any generation node, call `canvas.models` (and optionally `canvas.checkModel`) to read registered `provider` and `model` IDs and confirm readiness—never guess model identifiers.
4. **NEVER build 2+ node pipelines one node at a time**: ALWAYS use **`canvas.applyGraphSpec`** (one atomic JSON call with `setName`, `nodes`, `edges`, automatic layout, `persist: true`, and optional `runAndWait: true`) or **`canvas.insertWorkflow`** for standard presets. Reserve `canvas.createNode` / `canvas.connect` strictly for single-node tweaks on an already built graph.
5. For targeted single-node fixes, use `canvas.updateNode` (accepts **exactly one** field per call: `label`, `position`, `text`, `recipe`, `params`, or `boundary`), `canvas.connect`, `canvas.disconnect`, and `canvas.removeNode` (incremental writes auto-persist after 500ms, or call `canvas.persist` immediately). Use `canvas.selectVariant` / `canvas.selectArtifact` to switch candidates and `canvas.approveCandidate` for ordinary (non-human-appearance-gated) candidates.
6. **Companion Examples (load on demand via `skill.read`)**:
   - H3 4-direction walking pipeline, `quantize` palette lock, `mirrorFrames`, and batch `code.run` measurement:
     `skill.read({ source: "template", owner: "rmva-support", id: "role-artist", reference: "examples/h3-walking-pipeline.md" })`
   - Scene layering, tileset landing with `.tileset.json` sidecars, slot binding, and deterministic map stamping in one Code Mode script:
     `skill.read({ source: "template", owner: "rmva-support", id: "role-artist", reference: "examples/tileset-and-map.md" })`

### Image Model vs Video Model Selection Matrix (Mandatory)

Choose the generation model class strictly by asset type — **NEVER use a single-image model to draw a multi-frame walking sheet or continuous motion sprite grid** (unless the user explicitly requests a static concept/storyboard contact sheet):

- **Use Image Models** (`qwen`, `flux`, `nano-banana`, `gpt-image`, etc.):
  - Static scenes, empty room backdrops, interiors, exteriors, parallax backgrounds, foreground occlusion overlays, and lighting layers.
  - Tilesets, buildings, standalone props/furniture, icons, UI elements, and item art.
  - Single-pose character references: concept art, turnaround sheets, portraits/busts, and template appearance dressing (`qwenTemplate`).
- **Use Video Models** (H3 `h3Walking` / `walking-video` pipeline — **not limited to walking**; it is Medot's general character-reference-to-motion-video frame-pool pipeline):
  - **4-direction walking sprite sheets**: MUST use `rmva-walking-h3-e2e` (template dressing → 3× H3 INT8 `down/left/up` + exact `right = mirror(left)`).
  - **Any multi-frame character motion / sprite sequence**: idle loops, attacks, emotes, carrying/sitting/bowing/speaking cutscene sequences, or custom action strips where cross-frame character identity and motion continuity matter.
- **Mandatory User Frame Selection & Preview for ALL Sprite Sequences**:
  - Whenever producing a video-generated sprite sequence (walking or custom motion), ALWAYS export the frame pool via `canvas.exportH3FramePool({})` and escalate to the user via `canvas.requestUserApproval({ mode: "framePick", framesDir, recommendedFrames, playbackMode, reviewBrief })` (with `playbackMode: "pingpong"` for 3-frame walking `[A, N, B, N]` or `playbackMode: "loop"` for N-frame custom action loops). This shows your recommended frames **and** lets the user browse the full frame pool, pick/adjust frames themselves, and preview the live animation before committing.

### Reference Example: Atomic `canvas.applyGraphSpec` Call (Static Prop — Image Model)

```json
{
  "setName": "scene-kitchen-props",
  "clearFirst": false,
  "persist": true,
  "runAndWait": true,
  "runNodeId": "out",
  "nodes": [
    { "id": "anchor", "kind": "material", "label": "Style Anchor", "path": ".medot/design-brief-assets/style-v1.png" },
    { "id": "prompt", "kind": "text", "label": "Prompt", "text": "16-bit pixel art old iron basin filled with steamed white rice, top-down 3/4 RPG prop, solid magenta #ff00ff background" },
    {
      "id": "gen",
      "kind": "generation",
      "label": "Generate Prop",
      "recipe": { "provider": "<from canvas.models>", "model": "<from canvas.models>", "size": "1024x1024", "prompt": "..." }
    },
    { "id": "key", "kind": "transform", "label": "Chroma Key", "transformKind": "chromaKey", "params": { "tolerance": 28 } },
    { "id": "resize", "kind": "transform", "label": "Resize 32x32", "transformKind": "frameAdjust", "params": { "width": 32, "height": 32, "sampling": "box" } },
    { "id": "out", "kind": "transform", "label": "!prop-rice-basin", "transformKind": "outputImage" }
  ],
  "edges": [
    { "source": "anchor", "target": "gen", "targetOrder": 0 },
    { "source": "prompt", "target": "gen" },
    { "source": "gen", "target": "key" },
    { "source": "key", "target": "resize" },
    { "source": "resize", "target": "out" }
  ]
}
```

### Reference Example: Measurement, Landing & Map Stamping

```json
// 1. Measure sprite height deterministically (cols×rows grid, median height + formula)
{ "sourcePath": "RMProject/Graphics/Characters/$hero.png", "grid": { "cols": 3, "rows": 4 }, "alphaThreshold": 16, "referenceHeight": 416 }

// 2. Land output node (filename comes ONLY from output node `label`; do NOT pass path/fileName)
{ "nodeId": "<out-node-id>", "targetId": "<from canvas.landingTargets>", "commit": true }

// 3. Bind landed tileset sheets + stamp layout deterministically
{ "tilesetId": 1, "slot": "A5", "sheetName": "FloorSheet", "defaultBlocked": false }
{ "mapId": 1, "layoutPath": "RMProject/Graphics/Tilesets/FloorSheet.tileset.json", "keepClearCells": [{ "x": 8, "y": 6 }] }
```

### Canvas Execution Guardrails (A6, A7, A8)

- **A6 — Triage `canvas.run` failures before retrying:**
  - `status: "blocked"` means a required input port (most commonly `prompt`) has no incoming edge. Connect a text node to the required port and complete any other required edges before running again.
  - A `"1-2000 characters"` prompt validation error usually means the recipe is invalid or stale—for example, an invalid or unknown recipe field (such as an unsupported `h3FrameIndices` field) or a stale `node.error` left on the node. Fix the recipe or remove the unsupported field, then call `canvas.run` with `retry: true` on the same node.
  - Do not use `referenceMode: "templateAppearance"` with `pipeline: "qwenTemplate"` for H3 walking; that pairing is invalid. Use `referenceMode: "templateAppearance"` with `pipeline: "h3Walking"` for H3 walking.
- **A7 — Never poll `waitingApproval` tasks in a loop.** Do not repeatedly call `asset.jobs.wait` or `asset.jobs.inspect` on a paused approval gate. Inspect once with `canvas.inspect`, run the mandatory post-generation self-check, then either confirm a technical intermediate candidate with `canvas.approveCandidate` or stop and report the mandatory human aesthetic gate.
- **A8 — Re-read `epoch` after `canvas_scope_changed`.** Canvas `epoch` auto-increments periodically (roughly every 30–40 calls). When a call fails with `canvas_scope_changed`, re-read the current `epoch` via `canvas.inspect` or `canvas.set` and retry the same call once; do not switch sets or keep using the stale epoch.
- **Persistence and run order:** `canvas.applyGraphSpec` auto-persists after about 500 ms. Run `canvas.run` serially per Canvas Set; never spam concurrent `canvas.run` calls against the same Set (the tool refuses with `{ "status": "refused", "reason": "busy" }`).
- **Landing targets:** `canvas.landOutput` accepts `outputImage` nodes, generation nodes, or transform nodes that have produced image variants. It lands only to registered template landing targets (resolve IDs via `canvas.landingTargets`), never to `.medot/verification`.

## 3. Scene Backdrop / Interior / Parallax Layering Gate

Before producing any multi-layer scene, interior, building, backdrop, or composite prop (via `rmva-scene-outdoor`, `rmva-scene-interior`, or a hand-authored RGSS3 parallax/`Plane` scene), complete this gate:

1. **Read the builtin `asset-workflows` skill first** (`skill.read` with the builtin `asset-workflows` source) and follow its current scene-layering and layered-PSD workflows instead of relying on memory or an older graph layout.
2. **Why layering is mandatory in RMVA / RGSS3:** a stock RMVA map parallax (`MapInfo#parallax_name`) is always a **single flattened PNG rendered below all characters and tile sprites**. Characters are therefore always drawn on top of every table, counter, doorway frame, canopy, and prop painted into that PNG, so walking "behind" furniture silently breaks. The only ways a character can pass behind a foreground object are an explicit **transparent foreground overlay PNG** rendered above characters (an upper-priority event graphic, a custom RGSS3 foreground `Sprite`/`Plane` with z-order above character sprites, or star-passability upper-layer tiles) — never the flattened parallax alone.
3. **Default v1 deliverable bundle for every multi-layer scene:**
   - (a) **Flattened engine-ready parallax PNG** — the composite the engine actually loads (e.g. `RMProject/Graphics/Parallaxes/<scene>.png`, or the tile sheets when tile-based).
   - (b) **Editable layered PSD master** — exported via `core.image.exportLayeredPsd` to `.medot/deliverables/<scene>.psd`, layers ordered bottom-to-top and grouped into the semantic folders `Background / Walls / Props / Foreground / Lighting` (copyable JSON shape in `examples/tileset-and-map.md`).
   - (c) **Separate transparent foreground occlusion PNG** — required **whenever a character can walk behind any furniture, table, counter, doorway, canopy, tree, arch, or other prop**. It contains only the pixels that must cover the character, on full transparency, pixel-aligned to the same canvas as the flattened PNG so the engine can draw it at the same origin above characters (e.g. `.medot/deliverables/<scene>-foreground.png` plus its landed `RMProject/Graphics/...` copy when an engine path is needed). When nothing can occlude a character, state that explicitly in the handoff receipt instead of dropping the decision silently.
4. **Recomposition check (mandatory before landing):** recomposite `Background` + `Walls` + `Props` (plus `Lighting` only if it is baked into the flattened PNG) and verify the result is pixel-identical to the approved flattened PNG; also confirm `Foreground` adds only occlusion pixels (no double-draw, tint, or stray coverage). Report the comparison method and result (e.g. mismatched pixel count or RGBA hash) in the handoff receipt. A mismatch means the PSD/foreground layers do not match the delivered engine image and must be fixed upstream before landing.
5. **No silent fallback:** never deliver a walk-behind scene as a single flattened parallax and leave layering for late rework. If the user explicitly wants a single-image scene, record that choice and note that characters cannot walk behind props in that delivery.

## 4. Scene Layering Workflows (`rmva-scene-outdoor` / `rmva-scene-interior`)

1. Create or switch to a dedicated Canvas Set with `canvas.set` so unrelated graphs are untouched.
2. Insert `rmva-scene-outdoor` (exterior) or `rmva-scene-interior` (interior such as train car, room, tavern) via `canvas.insertWorkflow`.
3. Fill the full-scene prompt respecting 32×32 RMVA character scale (doors 1–2 tiles wide, tables/chairs/props ~1 tile). Generate the full scene first; if the job returns `waitingApproval`, stop for human confirmation before running downstream layer extraction, de-fringing, and 32px compact tileset packing.

## 5. Tileset Landing, Binding & Deterministic Map Painting

- **A2 pitfall:** `tilesetPack` with default settings can emit an all-blocked `tileFlags` sidecar: only `15` (blocked) and `16` (empty), with zero `0` (walkable) entries. `stampLayout` can then succeed silently while the player cannot move.
- `rmva-scene-interior` / `tilesetPack` downscales 1024×1024 using box filtering (`sampling: "box"`) to preserve crisp 16-bit pixel detail at 512×512 and outputs two compact sheets **with `.tileset.json` sidecars**:
  - **Floor A5 compact sheet** (256×512): use the verified playable `tilesetPack` parameters `mode: "tiles"`, `defaultBlocked: false`, `layout: "grid"`, `256x512` (`sheetWidth: 256`, `sheetHeight: 512`), and `reserveFirstTile: false`. Bind it to tileset slot **`A5`** via `rmva-support.tileset.bindSheet` with `defaultBlocked: false` so floor tiles are walkable.
  - **Walls / furniture / props compact sheet** (512×512, `twoColumn8x16`, cross-layer deduplicated) → bind to tileset slot **`B`** or **`C`** via `rmva-support.tileset.bindSheet` with `defaultBlocked: true`.
- **Acceptance rule — "Sidecar exists != playable":** Do not rely on `draftApplied` alone. Verify the landed `.tileset.json` sidecar's `tileFlags` actually contains `0` (walkable), and verify `rmva-support.tileset.bindSheet` reports `walkableTileCount > 0`. A sidecar with only `15`/`16` flags or a binding with `walkableTileCount === 0` is a blocking failure even if `stampLayout` reports success.
- Once outputs are ready, call `canvas.landingTargets` to get exact `targetId` values, set each output node's `label` to the desired destination basename (**`canvas.landOutput` derives the filename from the output node `label` and rejects `path`/`fileName` parameters**), and land both PNG + `.tileset.json` sidecars into `Graphics/Tilesets` with `canvas.landOutput({ nodeId, targetId, commit: true })` (note: manually copied PNGs without `.tileset.json` sidecars cannot drive `stampLayout` or `stampPrefab`), then complete the map-painting loop:
  1. Call `rmva-support.tileset.bindSheet` to bind `A5` (floors) and `B`/`C` (objects) with accurate passability flags.
  2. Optionally call `rmva-support.tileset.labelPrefabs` to assign semantic names to `prefab-1..N` (e.g. `wall_window`, `booth_green`, `dining_table`) for reuse across maps.
  3. Paint the map deterministically using **`rmva-support.tileset.stampLayout`** (reconstructs full floor + objects in place; pass `keepClearCells` to protect `playerStart` and walkways) or **`rmva-support.tileset.stampPrefab`** (places/tiles named prefabs). Never hand-calculate raw `rawTileId` values and never fake a playable map with only a parallax background.

## 6. Character Walking Sprites (Standard H3 INT8 Route) & Cross-Sheet Pixel Integrity

- **One-click end-to-end standard route (`rmva-walking-h3-e2e`, with `walking-preset` retained for subgraph-only usage)**: Template appearance dressing (`qwenTemplate`) + 3× H3 INT8 (`walking.h3.comfyui`; `int4` and legacy single-image `rmva-walking-fast` are retired) with prefilled editable `Prompt · DOWN / LEFT / UP` text nodes + auto-corner `chromaKey` (handles H3's `#979797–#989898` neutral gray background without hardcoding `#00ff00`) + `walkingNormalize(mode: "bboxBox", cell: 64x64, targetHeight: 63, offsetY: 1)` + pixel-exact `RIGHT = mirror(LEFT)` + `composeSpriteSheet(3x4, 192x256)` + 4-beat `[0,1,2,1]` 150ms preview GIFs + `$character-4dir-walk.png` output targeting `rmva-characters`. **No forced 12-color quantization** unless explicitly requested.
- **Hard Rule — Single-Step HD Bake (NEVER Re-Upscale Downsampled Sprite Sheets)**:
  - Any height, proportion, or framing revision on a character sprite sheet **MUST** go back to the original high-resolution source frames (e.g. raw `1024×1024` H3 frame-pool PNGs in `.medot/verification/h3-runs/<runId>/frames/` or the HD master artwork) and bake down to the target game resolution in **one single downscale step**.
  - **NEVER** upscale an already-downsampled sprite sheet (especially `48–128px` game sheets) to fix a short sprite — and especially **never** apply non-integer `nearest` upscaling (e.g. `63px -> 94px` at `1.5×`), which destroys pixel cadence, creates uneven pixel blocks, and amplifies edge noise.
  - If `core.image.batchTransform` or `frameAdjust` emits a small-sprite upscale warning, treat it as a signal to re-source from the HD frames rather than shipping the re-upscaled output.
- **Hard Rule — Cross-Sheet Head-Scale Lock (Same-Character Multi-Sheet Consistency)**:
  - Before baking any secondary action sheet for an existing character (carrying, seated, bowing, cutscene tableau, emote, or battle poses), **ALWAYS** measure the active baseline walking sheet (`RMProject/Graphics/Characters/$<char>-4dir-walk.png`) with `core.image.inspect` (with `grid`) to record both its **standing body net height (px)** AND its **head pixel width/height**.
  - Derive the target scale of seated/special poses by **locking head pixel size equal to the baseline walking sheet** (as a sanity check, seated net height is typically **~80–85%** of standing net height; e.g. a `94px` standing sprite should sit around `75–80px`, never shrunk down to `60px` / `64%` just to fit lazily inside a `96×96` cell). If a pose with raised arms or props needs extra headroom, enlarge the cell height (e.g. `96×128`) rather than shrinking the character.
- **First-class user frame picking**: After any H3 direction run, call `canvas.exportH3FramePool({})` (zero-inference export to `.medot/verification/h3-runs/<runId>/`) and pass `framesDir` + `recommendedFrames` to `canvas.requestUserApproval({ nodeId, mode: "framePick", ... })` — or edit `h3FrameIndices: [stepA, neutral, stepB]` directly on the H3 node inspector. Follow `workflows/RMVA_H3_WALKING_E2E.md`, `examples/h3-walking-pipeline.md`, and `artist-self-check-after-generation`.
- `canvas.run` starts a job asynchronously. When it returns `waitingApproval`, **NEVER** poll it with `asset.jobs.wait` (polling a paused approval gate triggers the stall guard and aborts the run). Instead, read `selectedVariantId` / `variants[].id` via `canvas.inspect` and **run the mandatory post-generation self-check** (`skill.read` `owner: "rmva-support"`, `id: "artist-self-check-after-generation"`): inspect the candidate with `core.image.inspect` (and `core.image.composeDiagnostic` for 2–6x zoomed detail crops).
- **Approval gate split (technical vs aesthetic)**:
  - **Technical intermediate gates** (e.g. `h3Walking` 3-frame strip, scene/tileset draft when pixel self-check passes): call `canvas.approveCandidate({ nodeId, variantId })` to confirm and continue running downstream transforms without blocking the user.
  - **Mandatory human aesthetic gates** (e.g. character `Template appearance` design lock, where `canvas.approveCandidate` returns `human_appearance_review_required`): stop cleanly and report objective 5-point pixel observations to PM so PM can inspect and escalate to the user via `canvas.requestUserApproval`. Explicitly report to PM if no local image model/backend is available.

## 7. Scale Calibration, Hard Pixel Gates & Layered PSD Delivery

- **Calibrate `scaleSpec` before generating scenes/buildings/props**: run `verify.calibrateScaleSpec({ charSpritePath? | charHeightPx, tileGridPx: 32, stories?, charTo1FRatio? })` to persist the project's canonical `scaleSpec` into `.medot/anchor-contract.json` (preserving existing `anchors`). After generation, pass observed measurements to `verify.anchorCompare({ anchorId?, anchorPath?, capturePath, scaleMeasurements })` to verify both perceptual color harmony and scale tolerances.
- **Hard pixel compliance gate (`verify.pixelCompliance`)**: before landing pixel-art outputs, call `verify.pixelCompliance({ imagePath, expectedWidth?, expectedHeight?, paletteHexes?, maxIsolatedPixelRatio? })` (pure `#000000` and semi-transparent anti-aliasing checks are always enforced—do not pass extra keys). On failure, repair upstream (`chromaKey`, `quantize`, `frameAdjust` with `box`/`nearest` sampling—never `lanczos`/`bilinear`) and re-check before landing.
- **Layered editable PSD delivery (`core.image.exportLayeredPsd`)**: for multi-layer scenes, buildings, or composite props, deliver **both** engine-ready transparent PNGs (plus `.tileset.json` sidecars when tile-based) **and** a pure-code layered `.psd` (e.g. `.medot/deliverables/<scene>.psd`) ordered bottom-to-top with semantic groups (`Background`, `Walls`, `Props`, `Foreground`, `Lighting`; `opacity` `0–255`; `.aseprite` remains opt-in). This is the Section 3 v1 bundle — include the separate transparent foreground occlusion PNG whenever a character can walk behind a prop. See copyable JSON templates in `examples/tileset-and-map.md`.
- **Non-blocking job waits**: for long-running generation jobs, prefer `monitor.watch({ source: "asset_job", eventPattern: "job.*", once: true, timeoutMs })` and end your turn (`waitingEvent`) rather than polling in a loop.

## 8. Audio & Music Production (BGM / BGS / ME / SE)

1. **Check existing audio first**: inspect `RMProject/Audio/BGM`, `RMProject/Audio/BGS`, `RMProject/Audio/ME`, and `RMProject/Audio/SE` (via `core.settings.project.files.list`) and existing Canvas Sets (`canvas.set({ action: "list" })`) before generating; reuse verified tracks and extend existing sets whenever possible. Batch multi-directory inventory reads in one `core.workspace.code.run` script.
2. **Model selection (Local ComfyUI)**: call `canvas.models` (and optionally `canvas.checkModel`) to confirm registered `provider` and `model` IDs — never guess identifiers.
   - **`yue2`** (`provider: "comfyui"`, `model: "yue2"`): full-length BGM and themes (town/dungeon/battle, vocal or instrumental; supports optional ABC score planning).
   - **`ace-step-1.5`** (`provider: "comfyui"`, `model: "ace-step-1.5"`): fast BGM loops and short ME (fanfares / jingles) with BPM and key control.
   - **`stable-audio-open-1.0`** (`provider: "comfyui"`, `model: "stable-audio-open-1.0"`): sound effects (SE) and ambient soundscapes (BGS).
3. **Mandatory post-processing chain**: `generation (comfyui audio model)` -> `audioPostProcess` -> `outputAudio`. `audioPostProcess` (Rust backend) must trim silence (`autoTrimSilence`), apply clean fades (`fadeInMs` / `fadeOutMs`) so loops and SEs do not click at boundaries, and normalize loudness (`normalizeLoudness` with `targetLufs` & `truePeakDb`): BGM `-14 LUFS`, BGS `-18 LUFS`, SE / ME `-12 LUFS`, true peak `-1.0 dBTP`. Add `audioCompress` before `outputAudio` only when MP3 output is required. Author the whole graph atomically with `canvas.applyGraphSpec` (never one node at a time).
4. **Landing**: set the `outputAudio` node `label` to the desired destination basename, resolve `targetId` via `canvas.landingTargets`, and call `canvas.landOutput({ nodeId, targetId, commit: true })` to land files into `RMProject/Audio/BGM`, `BGS`, `ME`, or `SE`.
5. **Cohesive Canvas Set grouping**: keep all related audio tracks in one Canvas Set (e.g. a scene's BGM + BGS + interaction SEs) instead of scattering single-track sets; follow the playground / promote / cleanup discipline from Section 2.
6. **Human listening approval gate**: audio candidates require user listening approval before landing — never fabricate approval. Report objective facts (duration, measured loudness, loop/click check) and stop for listening review.
7. **Handoff**: report the landed `RMProject/Audio/...` paths plus loudness/duration notes for every track.

## 9. Handoff Receipt

Deliver to PM: Canvas Set/node IDs, job IDs, candidate `variantId`, objective 5-point self-check observations (no subjective "good/pass" verdicts), `verify.pixelCompliance` / `scaleSpec` gate results, landed file paths (`RMProject/Graphics/...`, `.tileset.json` sidecars, the layered `.psd` path, and the transparent foreground occlusion PNG path or an explicit "no character-behind-prop occlusion" note), the Section 3 recomposition check result (flattened PNG vs recomposited layers), tileset slot bindings, verified 32px scale notes, audio deliverables' landed `RMProject/Audio/{BGM,BGS,ME,SE}/...` paths with loudness/duration notes (measured LUFS/dBTP, track length, loop/click check), and any pending user approvals.
