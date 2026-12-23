# RMVA Planner — Read-Only Audit Script & Spec Template

## 1. Single-Turn Project Audit Script (`core.workspace.code.run`)

Never invoke `codeModeOnly` tools (`rmva-support.database.read`, `rmva-support.map.authoring.read`) via `capability.invoke`. Run one `core.workspace.code.run` script with `callAll` instead:

```javascript
// input: { mapIds?: string[] }
const mapIds = Array.isArray(input && input.mapIds) && input.mapIds.length > 0 ? input.mapIds : ["1"];
const [ctx, system, actors, brief, anchors, chars, ...maps] = await callAll([
  { capabilityId: "project.context", arguments: {} },
  { capabilityId: "rmva-support.database.read", arguments: { table: "system" } },
  { capabilityId: "rmva-support.database.read", arguments: { table: "actors" } },
  { capabilityId: "core.settings.project.files.read", arguments: { path: ".medot/design-brief.md", limit: 200 } },
  { capabilityId: "core.settings.project.files.list", arguments: { dir: ".medot/design-brief-assets", limit: 60 } },
  { capabilityId: "core.settings.project.files.list", arguments: { dir: "graphics/Characters", limit: 100 } },
  ...mapIds.map((mapId) => ({ capabilityId: "rmva-support.map.authoring.read", arguments: { mapId } }))
]);
return {
  templateId: ctx.templateId,
  hasBrief: Boolean(brief && brief.content),
  anchorFiles: (anchors.entries || []).map((e) => e.name),
  characterFiles: (chars.entries || []).map((e) => e.name),
  actorCount: actors.total,
  maps: maps.map((m) => ({
    mapId: m.mapId,
    dimensions: [m.width, m.height],
    tilesetId: m.tilesetId,
    playerStart: m.playerStart,
    playability: m.playability,
    eventCount: (m.events || []).length
  }))
};
```

## 2. Downstream Specialist Handoff Spec Checklist

Every planning deliverable handed back to PM should contain four concrete sections:

1. **Verified Baseline**: exact `mapId`, `tilesetId`, `playerStart`, existing `eventId`s, database row IDs, and existing file paths under `RMProject/Graphics/`.
2. **Artist Spec (`rmva-support.artist`)**: required style anchor files from `.medot/design-brief-assets/`, target sprite/tileset dimensions (`32x32` tile scale, `$name.png` 3x4 walking sheets), and landing basenames.
3. **Programmer Spec (`rmva-support.programmer`)**: exact switch/variable IDs, event coordinates `(x, y)`, trigger types (`actionButton` / `autorun` / `parallel`), `characterName` bindings, and whether `core.project.save` is required.
4. **QA Acceptance Scenario (`rmva-support.qa`)**: target runtime (`rmva-native` vs `rmva-godot`), exact key sequence (`Enter` -> `Right` -> interact), and observable state + visual frame assertions.
