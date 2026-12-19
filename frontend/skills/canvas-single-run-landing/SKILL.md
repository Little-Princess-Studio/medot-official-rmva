# Canvas Single-Run Landing Workflow

**Applies to:** `rmva-support.artist` (and PM when dispatching) whenever an image must be generated in Asset Canvas and landed into the project `Graphics/` tree (for example `Graphics/Tilesets` or `Graphics/Characters`), especially when the Canvas Set is an in-memory draft (`persisted: false`).

## Rule 1 — Complete the Whole Chain in One Dispatch

Canvas sets without a persist/save capability silently roll back the **entire set** between runs: edges, variants, crops, and parameters revert to the previous snapshot with no error. Therefore, within a single `task.dispatch` (or one continuous execution) complete this chain in order:

`updateNode` → `connect` → `run` → `landOutput` → `files.list` verification.

Any step deferred to a later round can be lost to rollback.

## Rule 2 — `landOutput` Has No `path` or `fileName` Parameter

The real schema is only `nodeId`, `graph`, `targetId`, and `commit` (with `nodeId` and `targetId` required). There is **no** `path` and no `fileName`:

- The destination filename is derived from the output node's `label`. A passed `path` is silently ignored with no error, so you can believe you renamed the file while still overwriting the old name.
- Resolve `targetId` first with `canvas.landingTargets` and use only returned values (RMVA examples include `tilesets`, `characters`). Never guess variants such as `graphics-tilesets`.
- `nodeId` must be the terminal node (`kind: outputImage`). Passing an intermediate transform returns a sanitized `tool_failed` and fails even on a `commit: false` preflight.

## Rule 3 — To Rename, Change the Output Node Label

When the destination file already exists, `landOutput` returns `status: "waitingApproval"` with `conflicts: [{ kind: "projectOverwrite" }]`. That approval gate is not addressable (no corresponding job is registered, `asset.jobs.list` returns `[]`, and notifications cannot target the node), so it is a dead end.

- Call `canvas.updateNode({ nodeId: <terminal node>, label: "<new-name>" })`, then call `landOutput` again. The derived filename changes and, if there is no name conflict, it commits directly.
- After changing the label, call `canvas.inspect` to confirm `stale` is not `true`. If `stale` became `true`, run the node once more.

## Rule 4 — Describe Before Calling

PM may have `canvas.landOutput` / `canvas.updateNode` describe access denied, so **never fabricate parameter names from memory**. In the dispatch, require the worker to call `capability.describe` first to obtain the real `schemaHandle` and full `inputSchema`, and to call strictly with those fields.

## Rule 5 — Double Verification After Landing, Never Trust the Receipt Alone

A `committed` receipt is not proof of success. Always verify both:

1. Call `core.settings.project.files.list({ dir: "graphics/Tilesets" })` (or the matching directory) and read `count` plus `entries`.
2. Call `core.image.inspect(path)` and read `rawBytes`, then compare against the canvas artifact's `byteLength`. Only a match proves the file truly landed.

## Anti-Vignette Cropping Tip

Generated images often carry a radial vignette that produces dark grid seams when tiled. Add a transform `crop` node to extract the center of the image (for example, for a 1024×1024 source, crop `{ x: 448, y: 448, width: 128, height: 128 }`), then `resize` to the target tile size with `sampling: "nearest"` to cut off the darkened corners. Downstream crop dimensions must match the upstream output dimensions: if the upstream node resized to 32×32, a downstream crop cannot be 64×64.

## Positioning

Once the workflow is finished, the canvas contents are not authoritative and must not be treated as the system of record. The truth about assets is the disk file plus the file-listing receipt.
