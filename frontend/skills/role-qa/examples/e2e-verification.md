# RMVA QA — Deterministic E2E & Batch Verification Recipes

Always prefer deterministic in-process E2E (`rmva-support.e2e.native-script` / `rmva-support.e2e.headless-script`) and single-turn `core.workspace.code.run` (`callAll`) audits over serial manual probes.

## Recipe 1: Single-Turn Static Playability + Event Graphic + Sprite Measurement Audit

```javascript
// Call via core.workspace.code.run({ input: { mapId: "1", eventIds: ["EV_CLAUDE"], spritePaths: ["RMProject/Graphics/Characters/$claude-4dir-walk.png"] }, source: ... })
const mapId = String((input && input.mapId) || "1");
const eventIds = Array.isArray(input && input.eventIds) ? input.eventIds : [];
const spritePaths = Array.isArray(input && input.spritePaths) ? input.spritePaths : [];

const calls = [
  { capabilityId: "rmva-support.map.authoring.read", arguments: { mapId } },
  { capabilityId: "rmva-support.database.read", arguments: { table: "actors" } },
  ...eventIds.map((eventId) => ({ capabilityId: "rmva-support.event.pages.read", arguments: { mapId, eventId } })),
  ...spritePaths.map((sourcePath) => ({
    capabilityId: "core.image.measure",
    arguments: { sourcePath, grid: { cols: 3, rows: 4 }, alphaThreshold: 16, referenceHeight: 416, checkerboard: false }
  }))
];
const res = await callAll(calls);
const mapInfo = res[0];
const actors = res[1];
const events = res.slice(2, 2 + eventIds.length);
const measures = res.slice(2 + eventIds.length);
return {
  playability: mapInfo.playability,
  playerStart: mapInfo.playerStart,
  actors: (actors.rows || []).map(([id, a]) => ({ id, name: a?.name, characterName: a?.characterName })),
  events,
  measures
};
```

## Recipe 2: Deterministic Native RMVA E2E (`rmva-support.e2e.native-script`)

Captures real `Game.exe` framebuffer PNGs with `sha256` and exact Ruby VM state in ONE call, without modifying project files:

```json
{
  "runnerId": "rmva-support.e2e.native-script",
  "args": {
    "bootFrames": 60,
    "steps": [
      { "kind": "snapshot", "label": "title-boot" },
      { "kind": "screenshot", "label": "title", "filename": "qa_title.png" },
      { "kind": "keyPress", "key": "Enter", "holdFrames": 4, "repeat": 2, "label": "start-new-game" },
      { "kind": "waitFrames", "frames": 45, "label": "wait-map" },
      { "kind": "snapshot", "label": "map-spawn" },
      { "kind": "screenshot", "label": "map-spawn", "filename": "qa_map_spawn.png" },
      { "kind": "keyPress", "key": "Right", "holdFrames": 12, "label": "walk-right" },
      { "kind": "waitFrames", "frames": 15 },
      { "kind": "snapshot", "label": "after-walk-right" },
      { "kind": "screenshot", "label": "after-walk-right", "filename": "qa_after_walk.png" },
      { "kind": "ruby", "code": "ev = $game_map.events.values.find { |e| e.character_name && !e.character_name.empty? }; { map_id: $game_map.map_id, visible_event: ev ? [ev.id, ev.character_name, ev.x, ev.y] : nil }", "label": "check-visible-npc" }
    ]
  }
}
```

Then visually inspect all captured screenshots in ONE direct multimodal call (outside `code.run`):
`core.image.inspect({ paths: ["<path1>", "<path2>", "<path3>"] })`.

**Image tooling discipline**:
- Always run `core.image.measure` on **raw transparent images** with `checkerboard: false`; never measure a checkerboard diagnostic composite.
- `core.image.inspect` returning `ok` without an actually rendered/inspected image preview is **NOT** visual proof—confirm you actually viewed the rendered pixels.

## Recipe 3: Headless RGSS-Godot Logic E2E (`rmva-support.e2e.headless-script`)

Use when verifying `rmva-godot` switches, scenes, transfers, or Ruby script behavior without opening an OS window:

```json
{
  "runnerId": "rmva-support.e2e.headless-script",
  "args": {
    "bootFrames": 90,
    "steps": [
      { "kind": "keyPress", "key": "Enter", "holdFrames": 4, "repeat": 2 },
      { "kind": "waitFrames", "frames": 45 },
      { "kind": "snapshot", "label": "godot-map-loaded" },
      { "kind": "ruby", "code": "{ scene: SceneManager.scene.class.name, map_id: $game_map.map_id, player: [$game_player.x, $game_player.y] }", "label": "assert-godot-state" }
    ]
  }
}
```
