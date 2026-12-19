# RMVA Terrain Stamping Recipe

**Applies to:** `rmva-support.artist` (and any role granted `rmva-support.tileset.*` tools) when stamping walkable terrain onto an RMVA map layer and proving the result is actually walkable.

## Pre-Checks (Mandatory, Do Not Skip)

1. Run `capability.dsearch` for `rmva-support.tileset.bindSheet`, `listPrefabs`, `stampPrefab`, and `stampLayout`. Call `capability.describe` on each to obtain `schemaHandle` and the full `inputSchema`; quote the schema before invoking.
2. Do not assume the sidecar is already bound. A `bindSheet` receipt has `persistence: "memory"` and is lost when the workspace reloads. Rebind at the start of every round.

## Step A — Rebind the Tileset Sheet

```json
{
  "tilesetId": "2",
  "slot": "A5",
  "sheetName": "<sheet name>",
  "defaultBlocked": false,
  "alphaCoverageThreshold": 0.05,
  "expectedRevision": "<tileset 2 revision from rmva-support.database.read>"
}
```

Verify the receipt reports `status: "applied"`, `walkableTileCount > 0`, and `usedSidecarManifest: true`.

**If `walkableTileCount === 0`:** the sidecar contains only blocked/empty tiles. Do not proceed to stamping (it would silently produce an unwalkable map). Rebuild the floor sheet first with `canvas` `tilesetPack`:

```json
{ "mode": "tiles", "layout": "grid", "tileSize": 32, "sheetWidth": 256, "sheetHeight": 512, "reserveFirstTile": false }
```

## Step B — Verify the Prefab

Call `rmva-support.tileset.listPrefabs({ tilesetId: "2", slot: "A5" })` and confirm the target prefab (for example `floor_tile_1`) exists and has `blocked: false`.

## Step C — Obtain the Correct Revision (Biggest Pitfall)

Call `map.tiles.read({ mapId: "1", layer: 0, start: { x, y }, end: { x, y } })` and use the returned `revision` as `expectedRevision`.

- **Never** use the `revision` from `rmva-support.map.authoring.read` (it is a combined hash).
- **Never** use the `revision` from `map.read({ mapId })` (observed to stay static and always be rejected).

## Step D — Stamp the Terrain

```json
{
  "mapId": "1",
  "layer": 0,
  "slot": "A5",
  "prefab": "floor_tile_1",
  "expectedRevision": "<value from Step C>",
  "operationId": "<fresh globally unique id, e.g. stamp-<run8>-01>",
  "stamps": []
}
```

(Use `stamps` or `rects` per the schema.)

- Prefer stamping all cells atomically in a single call (`stampsApplied=N`, `cellsWritten=<total>`). Every write advances the revision, so per-cell writes require re-reading `map.tiles.read` after each one.
- `operationId` must be fresh and globally unique on every call; never reuse a historical ID.

## Step E — Read-Back Verification (Not Done Until Verified)

1. Call `map.tiles.read` to sample key cells: the tile IDs should equal the chosen base tile ID (for example the floor tile's `baseTileId`, distinct from an untouched default cell). Also sample along a path to confirm there are no gaps.
2. Call `rmva-support.map.authoring.read`: confirm `playability.playerStartWalkable: true` and `onlyDefaultOcean: false`, and that `playerStart` was not changed.

## Step F — Persistence Reminder

Stamped changes are an in-memory draft. Dispatch `rmva-support.programmer` (or another role holding `core.project.save`) to save the map into `.rvdata2`; the artist role usually lacks that capability.

## Failure Handling

- A receipt containing `"Edit rejected before mutation: <reason>"` or `"Map revision changed (...)"` means the revision source is wrong. Return to Step C and re-read the revision; do not randomly change coordinates or parameters.
- Retry the same terrain patch at most twice; if it still fails, stop, paste the full error JSON, and report unmet honestly.
- It is normal for `project.operations.get` not to find a rejected `operationId` (a preflight rejection writes no receipt). Do not conclude from this that the gate is deadlocked.
