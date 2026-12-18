# RMVA Artist — Scene Layering, Tileset Packing & Deterministic Map Stamping

Complete end-to-end workflow for turning a style-anchored scene generation into a playable RMVA map with proper passability.

## 1. Atomic Style-Anchored Generation (`canvas.applyGraphSpec`)

Always import approved style anchors from `.medot/design-brief-assets/` and wire them to the generation node's reference port (`targetOrder: 0`):

```json
{
  "setName": "scene-interior",
  "clearFirst": false,
  "persist": true,
  "runAndWait": true,
  "runNodeId": "out",
  "nodes": [
    { "id": "anchor", "kind": "material", "label": "Style Anchor", "path": ".medot/design-brief-assets/style-v1.png" },
    { "id": "prompt", "kind": "text", "label": "Prompt", "text": "16-bit pixel art RPG interior, 32px tile scale, doors 1-2 tiles wide" },
    { "id": "gen", "kind": "generation", "label": "Generate Scene", "recipe": { "provider": "<from canvas.models>", "model": "<from canvas.models>", "size": "1024x1024", "prompt": "..." } },
    { "id": "out", "kind": "transform", "label": "scene_base", "transformKind": "outputImage" }
  ],
  "edges": [
    { "source": "anchor", "target": "gen", "targetOrder": 0 },
    { "source": "prompt", "target": "gen" },
    { "source": "gen", "target": "out" }
  ]
}
```

## 2. Landing Tilesets + Sidecars (`canvas.landOutput`)

- Call `canvas.landingTargets` first to read exact `targetId` values (e.g. Graphics/Tilesets).
- Set each `outputImage` node's `label` to the destination basename (no extension). `canvas.landOutput` derives the filename exclusively from `label` and rejects `path`/`fileName` arguments.
- Landing via `canvas.landOutput({ nodeId, targetId, commit: true })` writes **both** `<Sheet>.png` and `<Sheet>.tileset.json` sidecar required by `stampLayout` and `stampPrefab`.

## 3. Bind Slots + Stamp Map in ONE Code Mode Script (`allowEdits: true`)

Because `rmva-support.tileset.stampLayout` and `rmva-support.map.authoring.read` are `codeModeOnly`, combine binding and stamping in one `core.workspace.code.run` call:

```javascript
// input: { mapId: 1, tilesetId: 1, floorSheet: "FloorSheet", objSheet: "PropsSheet", keepClearCells: [{ x: 8, y: 6 }] }
const { mapId, tilesetId, floorSheet, objSheet, keepClearCells = [] } = input;
const bindA5 = await call("rmva-support.tileset.bindSheet", {
  tilesetId,
  slot: "A5",
  sheetName: floorSheet,
  defaultBlocked: false
});
const bindB = await call("rmva-support.tileset.bindSheet", {
  tilesetId,
  slot: "B",
  sheetName: objSheet,
  defaultBlocked: true
});
const stamped = await call("rmva-support.tileset.stampLayout", {
  mapId,
  layoutPath: `RMProject/Graphics/Tilesets/${floorSheet}.tileset.json`,
  keepClearCells
});
const verifyMap = await call("rmva-support.map.authoring.read", { mapId: String(mapId) });
return { bindA5, bindB, stamped, playability: verifyMap.playability, playerStart: verifyMap.playerStart };
```
