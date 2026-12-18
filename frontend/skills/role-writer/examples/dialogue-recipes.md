# RMVA Writer — Batch Dialogue Audit & In-Place Edit Examples

## 1. Single-Turn Dialogue + Actor Roster Scan (`core.workspace.code.run`)

Collect character names and read multiple target event pages in ONE turn:

```javascript
// input: { mapId: "1", targets: [{ eventId: "EV_GUIDE", pageIndex: 0 }, { eventId: "EV_CLAUDE", pageIndex: 0 }] }
const mapId = String((input && input.mapId) || "1");
const targets = Array.isArray(input && input.targets) ? input.targets : [];
const [actors, ...pages] = await callAll([
  { capabilityId: "rmva-support.database.read", arguments: { table: "actors" } },
  ...targets.map((t) => ({
    capabilityId: "rmva-support.events.read",
    arguments: { mapId, eventId: t.eventId, pageIndex: t.pageIndex ?? 0 }
  }))
]);
return {
  actors: (actors.rows || []).map(([id, a]) => ({ id, name: a?.name })),
  pages: pages.map((p) => ({
    eventId: p.eventId,
    pageIndex: p.pageIndex,
    revision: p.revision,
    textNodes: (p.textNodes || p.nodes || []).filter((n) => n.kind === "rmva.text" || n.type === "rmva.text")
  }))
};
```

## 2. In-Place Show Text Edit + Validation (`rmva-support.dialogue.edit`)

Keep the **exact line count** (number of `\n`-separated lines) and preserve escape codes (`\N[1]`, `\C[2]`, `\.`, `\!`):

```json
// 1. Replace text on an existing pristine rmva.text node (exact expectedRevision from events.read)
{
  "mapId": "1",
  "eventId": "EV_CLAUDE",
  "pageIndex": 0,
  "textNodeId": "<textNodeId from rmva-support.events.read>",
  "expectedRevision": "<revision from rmva-support.events.read>",
  "text": "\\C[6]Claude:\\C[0] The station clock stopped at dusk.\nKeep your lantern close—the tracks ahead are flooded."
}

// 2. Validate event page immediately after editing
{ "mapId": "1", "eventId": "EV_CLAUDE", "pageIndex": 0 }
```

## 3. Handoff Format for Structural Proposals

When a scene needs new Show Choices, extra branches, or brand-new dialogue nodes, do NOT attempt structural writes. Include a structured table in your report for `rmva-support.programmer`:
- `mapId` / `eventId` / `pageIndex`
- Proposed choice labels and branch outcomes (switch IDs / variable deltas)
- Exact Show Text lines (<= 4 lines per box, <= 18–22 CJK chars or 36–44 ASCII chars per line when a face graphic is shown).
