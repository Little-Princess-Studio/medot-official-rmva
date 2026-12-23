# RMVA Programmer — Copyable Code Mode Recipes

Use `core.workspace.code.run` with `callAll` to batch reads and edits in ONE turn instead of running 5–10 serial 1-call probes. Parameterize IDs via `input.*` and pass `saveAs` when creating a reusable script.

## Recipe 1: Single-Turn Map + Actors + Characters + Scripts Audit (Read-Only)

```javascript
// Call via core.workspace.code.run({ input: { mapId: "1" }, source: ... })
const mapId = String((input && input.mapId) || "1");
const [mapInfo, actors, charsDir, scripts] = await callAll([
  { capabilityId: "rmva-support.map.authoring.read", arguments: { mapId } },
  { capabilityId: "rmva-support.database.read", arguments: { table: "actors" } },
  { capabilityId: "core.settings.project.files.list", arguments: { dir: "graphics/Characters", limit: 100 } },
  { capabilityId: "core.scripts.files.list", arguments: {} }
]);
return {
  mapRevision: mapInfo.revision,
  playerStart: mapInfo.playerStart,
  playability: mapInfo.playability,
  events: (mapInfo.events || []).map((e) => ({ id: e.eventId ?? e.id, name: e.name, x: e.x, y: e.y })),
  actorsRevision: actors.revision,
  actors: (actors.rows || []).map(([id, a]) => ({ id, name: a?.name, characterName: a?.characterName, characterIndex: a?.characterIndex })),
  characterFiles: (charsDir.entries || []).map((e) => e.name),
  scriptCount: (scripts.files || scripts.entries || []).length
};
```

## Recipe 2: Inspect Multiple Event Pages on a Map in One Call (Read-Only)

```javascript
// input: { mapId: "1", eventIds: ["EV_CLAUDE", "EV_GUIDE"] }
const mapId = String((input && input.mapId) || "1");
const eventIds = Array.isArray(input && input.eventIds) ? input.eventIds : [];
const pages = await callAll(
  eventIds.map((eventId) => ({
    capabilityId: "rmva-support.event.pages.read",
    arguments: { mapId, eventId }
  }))
);
return pages;
```

## Recipe 3: Read → Edit Event Graphic → Validate in One Code Mode Turn (`allowEdits: true`)

```javascript
// input: { mapId: "1", eventId: "EV_CLAUDE", pageIndex: 0, characterName: "$claude-4dir-walk", characterIndex: 0 }
const { mapId, eventId, pageIndex = 0, characterName, characterIndex = 0 } = input;
const before = await call("rmva-support.event.pages.read", { mapId, eventId });
const edit = await call("rmva-support.eventGraphic.edit", {
  mapId,
  eventId,
  pageIndex,
  expectedRevision: before.revision,
  characterName,
  characterIndex
});
const validation = await call("rmva-support.events.validate", { mapId, eventId, pageIndex });
return { edit, validation };
```

## Recipe 4: Deterministic Self-Verification After Saving (`verify.runE2E`)

After `core.project.save({})`, verify runtime behavior directly via `verify.runE2E` before handing off to QA:

```json
{
  "runnerId": "rmva-support.e2e.native-script",
  "args": {
    "bootFrames": 60,
    "steps": [
      { "kind": "snapshot", "label": "title" },
      { "kind": "keyPress", "key": "Enter", "holdFrames": 4, "repeat": 2 },
      { "kind": "waitFrames", "frames": 45 },
      { "kind": "snapshot", "label": "map-loaded" },
      { "kind": "screenshot", "label": "map-start", "filename": "map_start.png" },
      { "kind": "keyPress", "key": "Right", "holdFrames": 12 },
      { "kind": "waitFrames", "frames": 15 },
      { "kind": "snapshot", "label": "after-move-right" }
    ]
  }
}
```
