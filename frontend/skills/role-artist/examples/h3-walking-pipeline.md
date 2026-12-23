# RMVA Artist — H3 4-Direction Walking Sprite Pipeline

End-to-end deterministic recipe for an RMVA 4-direction walking sprite sheet (`$name.png`) built with `h3Walking`, `frameAdjust`, `mirrorFrames`, `frameAlign`, `quantize`, and `composeSpriteSheet`. The canonical target is a `192x256` PNG: 3 columns × 4 rows of `64x64` cells, row order `down`, `left`, `right`, `up`, and column order `[Step A, Neutral, Step B]` for RMVA's `1-2-3-2` playback loop.

## 1. Direction, Pose, and Playback Contract

1. **Directions:** Generate `down`, `left`, and `up` individually from the accepted appearance and template references. `right` is ALWAYS a strict horizontal pixel mirror of accepted `left` via `mirrorFrames(horizontal)`—never generate `right` independently. Geometry, silhouette, palette, and foot baseline must remain pixel-identical to the accepted `left` row after mirroring.
2. **Rear-facing `up` lock:** `up` must lock the rear-facing view: no face, eyes, or front-facing facial features may be visible. Reject any `up` candidate that shows a face or eyes.
3. **Column order:** `[Step A, Neutral, Step B]` (RMVA loops `1-2-3-2`). Do not reorder to `[Step A, Step B, Neutral]`.
4. **Sampling:** Preserve crisp pixel-art sampling with `box` (default) or `nearest`. NEVER use `lanczos` or `bilinear`; they smear pixel edges, introduce semi-transparent halos, and inflate color counts.
5. **Palette lock:** Quantize the final frames to at most 12 colors with no dithering (`dither: false`, i.e. dither: none) so frames do not drift or shimmer.
6. **Approval routing:** Worker-originated `waitingApproval` candidates route to PM first. If the user needs to pick 3 frames interactively, PM pushes the `framePick` studio card in chat with an `[A, N, B, N]` cadence preview. Never poll a `waitingApproval` task in a loop.

## 2. Canonical Post-Processing Chain

Apply the chain in this exact order. Each transform node must honor its input arity: single-image transforms such as `frameAdjust` and `quantize` run per frame, while many-frame transforms such as `mirrorFrames`, `frameAlign`, and `composeSpriteSheet` consume ordered frame inputs.

1. **`chromaKey`** — `keyColor: "#00ff00"`, `tolerance: 60`, `smoothness: 0`, `spill: 0`.
2. **`frameAdjust`** — output canvas `cell` `64x64` (`{ "width": 64, "height": 64 }`), content `resize` `68x68` (`{ "width": 68, "height": 68 }`), offset `(-3, -3)` (`{ "x": -3, "y": -3 }`), `sampling: "box"` (or `"nearest"`).
   - **Crop warning:** Configure the three-way crop explicitly. A default/unconfigured 3-way crop can silently produce blank frames; inspect every output frame for non-transparent pixels before continuing.
3. **`mirrorFrames(horizontal)`** — mirror middle/right frames as required; the `right` direction must come only from the accepted `left` frames. Keep `mirrorFrames` after `frameAdjust` and before `frameAlign`.
4. **`frameAlign`** — `horizontalAlign: "center"`, `verticalAlign: "bottom"`, `bottomPadding: 0` (keep `offsetX: 0`, `offsetY: 0`, and `minAlpha: 128` unless a measured correction is required).
5. **`quantize`** — `maxColors: 12` (must be `<= 12`), `dither: false` (dither: none).
6. **`composeSpriteSheet`** — `columns: 3`, `padding: 0`, `powerOfTwo: false` => `192x256` for 12 frames (3 columns × 4 rows of `64x64` cells). Note: `columns: 1` yields `768x1024` and is not the RMVA 3-column sheet; keep `columns: 3`.

### Canonical Transform Parameters (in chain order)

```json
[
  {
    "transformKind": "chromaKey",
    "params": { "keyColor": "#00ff00", "tolerance": 60, "smoothness": 0, "spill": 0 }
  },
  {
    "transformKind": "frameAdjust",
    "params": {
      "cell": { "width": 64, "height": 64 },
      "resize": { "width": 68, "height": 68 },
      "offset": { "x": -3, "y": -3 },
      "sampling": "box"
    }
  },
  {
    "transformKind": "mirrorFrames",
    "params": { "axis": "horizontal" }
  },
  {
    "transformKind": "frameAlign",
    "params": { "horizontalAlign": "center", "verticalAlign": "bottom", "bottomPadding": 0 }
  },
  {
    "transformKind": "quantize",
    "params": { "maxColors": 12, "dither": false }
  },
  {
    "transformKind": "composeSpriteSheet",
    "params": { "columns": 3, "padding": 0, "powerOfTwo": false }
  }
]
```

Build multi-node pipelines atomically with `canvas.applyGraphSpec` (it auto-persists after about 500 ms). Run `canvas.run` serially per Canvas Set and never issue concurrent `canvas.run` calls against the same Set. If a call fails with `canvas_scope_changed`, re-read the current `epoch` via `canvas.inspect` or `canvas.set` and retry the same call once.

## 3. Quantitative Acceptance Gates

Run `core.image.measure` with `checkerboard: false` on the final sheet so transparency and pixel measurements are not contaminated by a checkerboard composite.

```json
{
  "sourcePath": "RMProject/Graphics/Characters/$name.png",
  "grid": { "cols": 3, "rows": 4 },
  "alphaThreshold": 16,
  "checkerboard": false
}
```

All gates are mandatory for the 64×64-cell H3 sheet:

| Gate | Requirement |
| --- | --- |
| Frame height | `60-64px` for every frame |
| Cross-frame height delta | `<= 2px` (max frame height minus min frame height) |
| Foot baseline | `y + h == 64` for every frame |
| Horizontal center spread | `<= 4px` across frames (`max(centerX) - min(centerX)`, where `centerX = x + width / 2`) |
| Unique color count | `uniqueColorCount <= 12` |
| Semi-transparent pixels | `<= 2%` of opaque/visible sprite pixels |
| Green chroma residue | `0` (no residual `#00ff00` or key-green fringe pixels) |

`core.image.measure` supplies per-frame `x`, `y`, `width`, and `height`, plus the top-level `uniqueColorCount`; compute the cross-frame height delta, foot baseline, and center spread from `perFrame`. Verify the semi-transparent pixel fraction and green chroma residue with a raw RGBA pixel check. If any gate fails, report **unmet** with the measured values and fix the upstream source or pipeline; do not claim acceptance.

## 4. Animated Review, Landing, and Path Reporting

- **Animated review deliverable:** Provide a GIF preview with `[A, N, B, N]` cadence (for a three-frame strip, `gifCompose.sequence: [0, 1, 2, 1]`). Store review GIFs under `.medot/verification/`.
- **Landing:** Use `canvas.landOutput` only after the quantitative gates pass. It accepts `outputImage`, generation, or transform nodes with produced image variants, and lands only to registered template landing targets (resolve exact IDs with `canvas.landingTargets`), never to `.medot/verification`.
- **Task Board paths:** Every image path submitted through `board.submit` must include the `RMProject/` prefix (for example `RMProject/Graphics/Characters/$name.png`). Never submit a bare `Graphics/Characters/...` path.
- **Handoff:** Report the sheet path, GIF review path, direction/mirror compliance, and the measured values for every gate above.

## 5. Batch Inspect and Measure Multiple Canvas Nodes / Outputs in ONE Turn

```javascript
// Call via core.workspace.code.run({ input: { nodeIds: ["down-out", "left-out"], imagePaths: ["RMProject/Graphics/Characters/$name.png"] }, source: ... })
const nodeIds = Array.isArray(input && input.nodeIds) ? input.nodeIds : [];
const imagePaths = Array.isArray(input && input.imagePaths) ? input.imagePaths : [];
const [nodes, measures] = await Promise.all([
  callAll(nodeIds.map((nodeId) => ({ capabilityId: "canvas.inspect", arguments: { nodeId } }))),
  callAll(imagePaths.map((sourcePath) => ({
    capabilityId: "core.image.measure",
    arguments: { sourcePath, grid: { cols: 3, rows: 4 }, alphaThreshold: 16, checkerboard: false }
  })))
]);
return { nodes, measures };
```
