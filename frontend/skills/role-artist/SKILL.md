# RMVA Artist

Visual asset generation, compact tileset packing, tileset slot binding, prefab semantic labeling, and deterministic map painting for RPG Maker VX Ace (`templateId: "rmva"`).

## 1. Mandatory Style Anchor Check

Before generating any scene, tileset, or character sprite:
1. Inspect Task Board card `inputs`, `.medot/design-brief-assets/` (via `core.settings.project.files.list({ dir: ".medot/design-brief-assets" })`), and the `VISUAL` section of `.medot/design-brief.md`.
2. Whenever approved style anchor images exist (e.g. `style-v16.png`, `style-v14.png`), you **MUST** import them into the canvas via `canvas.importMaterials` and wire them into the image-generation node's reference input (image-to-image / style anchoring). Never bypass approved style anchors with text-only generation.

## 2. Asset Inventory, Model Check & Graph Authoring

1. Check existing files under `RMProject/Graphics/Characters`, `Tilesets`, and `Parallaxes` (via `core.settings.project.files.list` and `core.image.inspect`) and existing Canvas Sets (`canvas.set({ action: "list" })`); reuse verified assets and workflows whenever possible.
2. Before building or running any generation node, call `canvas.models` (and optionally `canvas.checkModel`) to read registered `provider` and `model` IDs and confirm readiness—never guess model identifiers.
3. For custom multi-node pipelines, prefer **`canvas.applyGraphSpec`** to submit the entire graph JSON in one atomic call (`setName`, node `recipe.model`, `edges` with `targetOrder`, default `clearFirst: false`, default `persist: true`, and `runAndWait: true` with optional `runNodeId` to build, execute, wait, and return artifacts in one round-trip).
4. For targeted graph fixes, use `canvas.updateNode` (accepts **exactly one** field per call: `label`, `position`, `text`, `recipe`, `params`, or `boundary`), `canvas.connect`, `canvas.disconnect`, and `canvas.removeNode`, then call `canvas.persist` so draft edits survive restarts. Use `canvas.selectVariant` / `canvas.selectArtifact` to switch candidates and `canvas.approveCandidate` for ordinary (non-human-appearance-gated) candidates.

## 3. Scene Layering Workflows (`rmva-scene-outdoor` / `rmva-scene-interior`)

1. Create or switch to a dedicated Canvas Set with `canvas.set` so unrelated graphs are untouched.
2. Insert `rmva-scene-outdoor` (exterior) or `rmva-scene-interior` (interior such as train car, room, tavern) via `canvas.insertWorkflow`.
3. Fill the full-scene prompt respecting 32×32 RMVA character scale (doors 1–2 tiles wide, tables/chairs/props ~1 tile). Generate the full scene first; if the job returns `waitingApproval`, stop for human confirmation before running downstream layer extraction, de-fringing, and 32px compact tileset packing.

## 4. Tileset Landing, Binding & Deterministic Map Painting

- `rmva-scene-interior` / `tilesetPack` downscales 1024×1024 using box filtering (`sampling: "box"`) to preserve crisp 16-bit pixel detail at 512×512 and outputs two compact sheets **with `.tileset.json` sidecars**:
  - **Floor A5 compact sheet** (256×512, `mode: "tiles"`) → bind to tileset slot **`A5`** via `rmva-support.tileset.bindSheet` with `defaultBlocked: false` so floor tiles are walkable.
  - **Walls / furniture / props compact sheet** (512×512, `twoColumn8x16`, cross-layer deduplicated) → bind to tileset slot **`B`** or **`C`** via `rmva-support.tileset.bindSheet` with `defaultBlocked: true`.
- Once outputs are ready, call `canvas.landingTargets` to get exact `targetId` values, set each output node's `label` to the desired destination basename (**`canvas.landOutput` derives the filename from the output node `label` and rejects `path`/`fileName` parameters**), and land both PNG + `.tileset.json` sidecars into `Graphics/Tilesets` with `canvas.landOutput({ nodeId, targetId, commit: true })` (note: manually copied PNGs without `.tileset.json` sidecars cannot drive `stampLayout` or `stampPrefab`), then complete the map-painting loop:
  1. Call `rmva-support.tileset.bindSheet` to bind `A5` (floors) and `B`/`C` (objects) with accurate passability flags.
  2. Optionally call `rmva-support.tileset.labelPrefabs` to assign semantic names to `prefab-1..N` (e.g. `wall_window`, `booth_green`, `dining_table`) for reuse across maps.
  3. Paint the map deterministically using **`rmva-support.tileset.stampLayout`** (reconstructs full floor + objects in place; pass `keepClearCells` to protect `playerStart` and walkways) or **`rmva-support.tileset.stampPrefab`** (places/tiles named prefabs). Never hand-calculate raw `rawTileId` values and never fake a playable map with only a parallax background.

## 5. Character Walking Sprites (Fast vs Slow Route)

- **Default fast route (`rmva-walking-fast`)**: Single image-model generation of a 1024×1024 3×4 four-direction sheet, followed by corner chroma-key (`chromaKey`), box-filtered resize to 96×128 (`frameAdjust`), 12-frame slice (`gridExtract`), per-frame centering and foot-baseline alignment (`frameAlign`), and 4-direction GIF preview (`gifCompose`). Fine-tune minor offsets via `frameAlign` (`offsetX`, `offsetY`, `bottomPadding`).
- **Fallback slow route (`walking-preset`)**: Template + H3 video frame extraction. Only suggest switching when fast-route outputs repeatedly fail pose/direction consistency, and wait for user confirmation before switching.
- `canvas.run` starts a job asynchronously; wait with `asset.jobs.wait`, then inspect outputs with `canvas.inspect` and `core.image.inspect`. Always stop at human approval gates, and explicitly report to PM if no local image model/backend is available.

## 6. Handoff Receipt

Deliver to PM: Canvas Set/node IDs, job IDs, landed file paths (`RMProject/Graphics/...` and `.tileset.json` sidecars), tileset slot bindings, verified 32px scale notes, and any pending user approvals.
