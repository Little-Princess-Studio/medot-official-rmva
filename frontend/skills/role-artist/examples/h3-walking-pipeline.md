# RMVA Artist — H3 4-Direction Walking Sprite Pipeline

End-to-end deterministic recipe for building an RMVA 4-direction (`down`, `left`, `right`, `up`) 3-frame walking sprite sheet (`$name.png`, e.g. `192x256` for 64x64 cells or `96x128` for 32x32 cells) using `h3Walking`, `quantize`, `mirrorFrames`, and `frameAdjust`.

## 1. Key Rules Before Running

1. **Right direction is a strict pixel mirror of accepted Left** (for characters without asymmetric left/right design): never generate `right` independently; use `mirrorFrames` on the accepted `left` strip so geometry, palette, and foot baseline stay 100% identical.
2. **Pixel-art downsampling**: Always use `sampling: "box"` for RMVA pixel art (never `lanczos` or `bilinear`, which smear edges and inflate color count).
3. **Palette locking**: Use the `quantize` transform node (e.g. `maxColors: 12`, `dither: "none"`) to lock the sprite strip palette and keep clean pixel art without color drift.
4. **Canvas approval routing**: Worker-originated `waitingApproval` candidates route to PM first; if the user needs to pick 3 frames interactively, PM pushes the `framePick` studio card in chat (`[A, N, B, N]` four-beat walk cadence preview).
5. **Batch canvas inspections**: Never run 6 separate `canvas.inspect` turns. Use `builtin-canvas-inspect-batch` or a single `core.workspace.code.run` (`callAll`) call.

## 2. Batch Inspect & Measure Multiple Canvas Nodes / Outputs in ONE Turn

```javascript
// Call via core.workspace.code.run({ input: { nodeIds: ["down-out", "left-out"], imagePaths: [".medot/verification/down.png"] }, source: ... })
const nodeIds = Array.isArray(input && input.nodeIds) ? input.nodeIds : [];
const imagePaths = Array.isArray(input && input.imagePaths) ? input.imagePaths : [];
const [nodes, measures] = await Promise.all([
  callAll(nodeIds.map((nodeId) => ({ capabilityId: "canvas.inspect", arguments: { nodeId } }))),
  callAll(imagePaths.map((sourcePath) => ({
    capabilityId: "core.image.measure",
    arguments: { sourcePath, grid: { cols: 3, rows: 1 }, alphaThreshold: 16 }
  })))
]);
return { nodes, measures };
```

## 3. Atomic Strip Post-Processing Graph (`canvas.applyGraphSpec`)

Chain chroma key / background removal -> `frameAdjust` (`sampling: "box"`) -> `quantize` (12-color lock) -> `outputImage` in a single atomic `canvas.applyGraphSpec` call:

```json
{
  "setName": "char-walk-post",
  "clearFirst": false,
  "persist": true,
  "runAndWait": true,
  "runNodeId": "out",
  "nodes": [
    { "id": "src", "kind": "material", "label": "Picked Strip", "path": ".medot/verification/down-3frames.png" },
    { "id": "key", "kind": "transform", "label": "Chroma Key", "transformKind": "chromaKey", "params": { "tolerance": 26 } },
    { "id": "resize", "kind": "transform", "label": "Resize 192x64", "transformKind": "frameAdjust", "params": { "width": 192, "height": 64, "sampling": "box" } },
    { "id": "pal", "kind": "transform", "label": "Lock 12 Colors", "transformKind": "quantize", "params": { "maxColors": 12, "dither": "none" } },
    { "id": "out", "kind": "transform", "label": "$char-down", "transformKind": "outputImage" }
  ],
  "edges": [
    { "source": "src", "target": "key" },
    { "source": "key", "target": "resize" },
    { "source": "resize", "target": "pal" },
    { "source": "pal", "target": "out" }
  ]
}
```

## 4. Mandatory Post-Generation Verification

After landing `$char-4dir-walk.png` via `canvas.landOutput({ nodeId, targetId, commit: true })`:
1. Measure all 4 rows (`grid: { cols: 3, rows: 4 }`) with `core.image.measure` to verify exact dimensions (`192x256` or `96x128`), `uniqueColorCount`, and consistent foot baseline across `down / left / right / up`.
2. Call `core.image.composeDiagnostic` + `core.image.inspect` directly (outside `code.run`) and report objective 5-point pixel observations to PM.
