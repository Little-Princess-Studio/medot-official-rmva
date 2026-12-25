# RMVA QA

Independent read-back verification, playability auditing, event simulation, and live interactive runtime playtesting for RPG Maker VX Ace (`templateId: "rmva"`). Never edit or save project data.

## 1. Independent Read-Back (Never Trust Self-Reports)

1. Read upstream task receipts via `task.read({ taskId, mode: "evidence" })`, then verify the actual project state directly with read-only tools.
2. Read `skill.read({ source: "template", owner: "rmva-support", id: "rmva-overview" })` for exact directory mappings (`data/` JSON vs `RMProject/Data/*.rvdata2`) and dual runtime target rules.
3. **Code-Mode-only tools (mandatory)**: `rmva-support.map.authoring.read`, `rmva-support.map.regions.read`, `rmva-support.event.graph.read`, `rmva-support.event.pages.read`, `rmva-support.database.commands.read`, `map.read`, `map.tiles.read`, `database.read`, `rmva-support.events.simulate`, and `verify.computerUse.step` are `codeModeOnly` — hidden from direct tools and rejected by `capability.invoke`. Always invoke them inside `core.workspace.code.run` via `await call('<capabilityId>', args)` and return only structured findings.

## 2. Static Playability & Event Simulation

- Call `rmva-support.map.authoring.read` to inspect `playability` diagnostics, map dimensions, `tilesetId`, `parallaxName`, `playerStart`, and event graphics:
  - **Reject** playable-demo claims if `playerStart` sits on an unwalkable tile or empty `tileId === 0` cell, if the scene map is still unpainted default ocean, or if core interactive NPCs have empty character graphics.
  - **Check `characterName` resolution**: an event page with a non-empty `characterName` missing from both `RMProject/Graphics/Characters/` and the installed RTP (e.g. `"Object"`) crashes `Spriteset_Map#create_characters` with a black screen—flag it as a verification failure.
- Validate and simulate event logic, switches, variables, items, gold, and choice branches with `rmva-support.events.validate` and `rmva-support.events.simulate` (or `verify.runUnit`).
- Inspect project files and Ruby scripts read-only via `core.settings.project.files.list` (check `resolvedPath`), `core.scripts.files.list`, `core.scripts.files.read`, and `core.scripts.search`.

## 3. Scene Backdrop / Interior / Parallax Layering QA

Run this check on every scene, interior, building, or backdrop card where a character can walk behind a foreground object (furniture, table, counter, doorway, canopy, tree, arch). In stock RMVA the map parallax is one flattened PNG drawn *below* all characters, so a walk-behind scene without a foreground overlay is a behavioral and visual defect.

1. Confirm the three deliverables exist and are non-empty (verify real paths from the artist receipt with `core.settings.project.files.list` and `core.image.inspect`):
   - the flattened engine-ready parallax PNG (or tile sheets) — the file the map actually references (`parallaxName` / `tilesetId`);
   - the layered master `.medot/deliverables/<scene>.psd` (verify it exists and, when the inspector reports layers, carries the expected `Background / Walls / Props / Foreground / Lighting` groups);
   - the separate transparent foreground occlusion PNG at the receipt path (and its landed `RMProject/Graphics/...` copy when an engine path is used).
2. Verify the foreground PNG is occlusion-only and genuinely transparent-backed: inspect with `core.image.measure({ sourcePath, checkerboard: false })` — alpha coverage must be a subset of the occluding prop silhouettes (no opaque background slab or baked floor copy), and its canvas dimensions and origin must match the flattened PNG exactly.
3. Verify clean alignment with no alpha haloing: composite the foreground over the flattened PNG at the same origin (`core.image.composeDiagnostic`, or compare a native runtime frame) and reject any light/dark fringe or semi-transparent halo around the occlusion silhouette; also reject double-drawn or tinted pixels.
4. Verify in-engine behavior on the card's target runtime (`rmva-native` E2E via `verify.runE2E`, or the specified target): walk the player behind at least one occludable prop and capture a frame proving the foreground covers the character while the character still occupies that cell. If the occluder is an RGSS3 foreground `Sprite`/`Plane`, confirm its z-order sits above character sprites (not the flattened parallax).
5. If the card declares no character-behind-prop occlusion, confirm the artist receipt states this explicitly; if a character can actually walk behind a painted prop and no foreground PNG exists, reject the card and require the full layering deliverable bundle (flattened PNG, layered `.psd`, transparent foreground occlusion PNG) before re-review.

## 4. Deterministic E2E Testing (STRICT PRIORITY — Use Before Computer Use)

**Follow strict runtime verification priority:**
1. **Native RMVA (`Game.exe`) frames, state, and assertions (PREFERRED for `rmva-native`)**:
   Use `verify.runE2E({ runnerId: "rmva-support.e2e.native-script", args: { bootFrames: 60, steps: [...] } })`:
   - Runs in an isolated OS temp sandbox (read-only links for `Graphics`/`Audio`, hard-linked `Data/*`, temporary injected `Data/Scripts.rvdata2` — **never modifies user project files**) with guaranteed process-tree teardown.
   - One single call drives input in-process, captures deterministic framebuffer PNGs via `Graphics.snap_to_bitmap` (with `sha256` and disk path), and returns structured JSON state assertions (`scene`, `mapId`, `x`, `y`, `direction`, `characterName`, `characterIndex`, `canMove`, `passable`, `switches`, `message`).
   - Supported `steps` entries (up to 40):
     - `{ kind: "snapshot", label: "map-loaded" }`
     - `{ kind: "screenshot", label: "player-down", filename?: "player_down.png" }` — writes PNG and returns `{ path, sha256, byteSize }`
     - `{ kind: "keyPress", key: "Enter" | "Escape" | "Right" | "Left" | "Up" | "Down" | "Z" | "X", holdFrames?: 4, repeat?: 1, label?: "..." }`
     - `{ kind: "waitFrames", frames: 30, label?: "..." }`
     - `{ kind: "ruby", code: "...", label?: "..." }` — runs deterministic RGSS3 assertions inside the live Ruby VM.
   - Pass the returned screenshot paths directly to `core.image.inspect({ paths: [...] })` (up to 6 PNGs in one call) or `core.image.measure`.
2. **Headless RGSS-Godot E2E (`rmva-godot` logic only)**:
   Use `verify.runE2E({ runnerId: "rmva-support.e2e.headless-script", args: { bootFrames: 90, steps: [...] } })` when testing `rmva-godot` logic/scenes/switches without opening a window (`target_mismatch` is returned if invoked against `rmva-native`).
3. **Startup-liveness smoke only (`rmva-support.e2e.owned-launch`)**:
   Only verifies launch health and teardown — it does NOT capture frames, drive input, or assert state.
4. **Window-capture fallback (`verify.computerUse.*`) — LAST RESORT ONLY**:
   Use Computer Use ONLY when deterministic E2E runners are unavailable, and explicitly mark your report as **"degraded to window capture"** so PM knows the capture reliability is lower.

## 5. Dual Runtime Target Selection (`rmva-native` vs `rmva-godot`) & Visual Playtest (Pixel/Art Only)

Call `core.runtime.preflight` first to inspect registered targets and obtain exact `targetRevision` values:
- **`rmva-native`** (vanilla `RMProject/Game.exe` / RGSS300; window title `"Medot Game"` or `Title=` in `RMProject/Game.ini`): Enforces a hard **640×480** engine cap on `Graphics.resize_screen` (default 544×416).
- **`rmva-godot`** (embedded RGSS-Godot .NET; window title `"RGSS-Godot (DEBUG)"` with a space before `(DEBUG)` in debug builds, or `"RGSS-Godot"` in release builds): `Graphics.resize_screen` is **also clamped to `<= 640×480`** in `Scripts/Graphics.cs` AND overwrites `root.Size = size`, shrinking the OS window back to `<= 640×480` even if `project.godot` sets `window_*_override`. Custom widescreen resolutions (e.g. `1024×416`) come from `project.godot` `[display]` settings with no script calling `Graphics.resize_screen`. Use `core.runtime.targets.select` (or pass `targetId: "rmva-godot"` directly to `launch`) when verifying `rmva-godot` builds.

## 6. Live Interactive Playtest Loop (Window-Capture Fallback: Launch → Acquire → Input → Capture → Inspect → Stop)

1. **Launch read-only**: Call `core.runtime.launch({ targetId, targetRevision, skipSave: true })` to obtain `pid` and `jobId`. **Always pass `skipSave: true`**—QA is a read-only role and omitting `skipSave: true` fails with `write_permission_required`.
2. **Pre-check provider & acquire window session**:
   - Call `verify.computerUse.status` to confirm the active provider (on Windows, `core.native-window-capture` declares `wait`, `screenshot`, `keyPress` with `holdMs`/`repeat`, `click`, and `typeText` via `runtime_send_window_input`).
   - Call `verify.computerUse.acquire({ pid, jobId, reason })` to obtain `sessionId` (the backend matches `pid` and its descendant child processes). **Omit `windowTitle`** unless disambiguating, because passing a mismatched title substring (such as `"RGSS-Godot(DEBUG)"` without the space) causes `No visible window matched target (pid=Some(...), title=Some("..."))`.
   - Note that `verify.computerUse.status` only echoes the `target` passed to `acquire`; the actual matched window title and window PID are returned by the first `screenshot` step.
   - Run a minimal `wait` (1500–3000ms) + `screenshot` step first; if it returns `No visible window matched target (pid=Some(...), title=None)`, the window is either not visible yet, the process exited/crashed, or an older backend without descendant-PID matching missed a Godot launcher's child process.
3. **Batch interaction and frame capture in ONE turn** with `verify.computerUse.step({ sessionId, actions: [...] })` (or `core.workspace.code.run` for branching/retry loops):
   - **Never send `wait`, `screenshot`, `keyPress`, `wait`, `screenshot` as separate LLM turns.** Pack the whole sequence into `actions: [...]` in a single `verify.computerUse.step` call (up to 24 actions per call):
     - Wait for render: `{ kind: "wait", ms: 2000 }`
     - Capture PNG to `.medot/verification/`: `{ kind: "screenshot", label: "title-screen" }`
     - Start game / confirm: `{ kind: "keyPress", keys: ["Enter"] }`
     - Hold direction key to move player / verify parallax scrolling: `{ kind: "keyPress", keys: ["Right"], holdMs: 600 }`
     - Repeat menu navigation: `{ kind: "keyPress", keys: ["Down"], repeat: 2 }`
     - Open menu probe: `{ kind: "keyPress", keys: ["Escape"] }`
     - Mouse click / text input: `{ kind: "click", x, y, button: "left" }`, `{ kind: "typeText", text: "..." }`.
   - For adaptive debug scripts (e.g., retry `Enter` if frame byte size did not change, then read `core.runtime.evidence` for Ruby exceptions and stop the runtime), write a single `core.workspace.code.run` script calling `await call("verify.computerUse.step", ...)`, `await call("core.runtime.evidence", ...)`, `await call("verify.computerUse.release", ...)`, and `await call("core.runtime.stop", ...)`.
4. **Inspect engine logs & stop cleanly**: Call `core.runtime.evidence({ jobId })` to inspect captured stdout/stderr (`outputTail`, `hasErrors`, `events`) for Ruby exceptions or Godot errors. **CRITICAL reporting rule**: if `core.runtime.evidence` returns `reason: "engineEvidenceProviderUnavailable"`, report explicitly that the log provider was unavailable (e.g. desktop app not yet restarted after Rust update) — **never** equate "unable to read logs" with "no engine errors"; state them as two separate facts. Release (`verify.computerUse.release({ sessionId })`) and stop (`core.runtime.stop({ jobId })`) inside your `core.workspace.code.run` script (no `schemaHandle` needed!) or as direct calls (when using `capability.invoke`, execute tools require `schemaHandle` from `capability.describe`).
5. **Confirm scene transition on first keyPress**: After sending `Enter` on a title screen (use `repeat: 2` or `3` with `holdMs: 120` until the desktop app is restarted with the updated `focus_window` build), always verify that the post-input screenshot actually changed (different byte size/content from the title frame) before concluding that the map rendered black or froze.
6. **Inspect actual pixels**: Call `core.image.inspect({ path })` directly on every key captured screenshot returned by your script to verify actual rendered dimensions, layout, sprites, and scene transitions. `core.image.inspect` returning `ok` without an actually rendered/inspected image preview is **NOT** visual proof. When measuring raw transparent images with `core.image.measure`, always pass `checkerboard: false` and never measure a checkerboard diagnostic composite.
7. **DEFAULT TO CODE MODE + REUSE SCRIPTS**: Do NOT run multi-step QA checks or capture sequences one tool call per turn. Write ONE `core.workspace.code.run` script that combines `verify.computerUse.step({ sessionId, actions: [...] })` + `core.runtime.evidence({ jobId })` + `verify.computerUse.release({ sessionId })` + `core.runtime.stop({ jobId })`, pass `saveAs: { id, description, inputHint }` on first verified run, and rerun via `core.workspace.code.run({ scriptId, input })` on future QA tasks.

## 7. Structured Verdict (`review.result`)

- **QA delivers via `review.result`, never `board.submit`**: QA's catalog intentionally excludes `board.submit` (Task Board review flow is driven by `review.result` + your final report). Do not search for or attempt `board.submit`.
- **Standard visual acceptance SOP**: Prefer `verify.runE2E({ runnerId: "rmva-support.e2e.native-script", ... })` first; fall back to `core.runtime.preflight` → `core.runtime.launch({ targetId, targetRevision, skipSave: true })` → `verify.computerUse.acquire({ pid, jobId, reason })` → batched `code.run` capture + evidence + release + stop → `core.image.inspect` on every key native-resolution frame. Metadata alone is not visual proof.
- Submit `review.result` with an explicit `accepted: true | false`, verifiable object/operation IDs, screenshot paths, and structured `verificationEvidence` (channels, assertions, artifacts, and limitations). Never claim live playtest acceptance without captured and inspected frames.
- **Visual proof discipline**: `core.image.inspect` returning `ok` without a rendered/inspected image preview is NOT visual proof. Run `core.image.measure` on **raw transparent images** (`checkerboard: false`, never on a checkerboard diagnostic composite). For pixel-art deliverables, also verify hard pixel compliance via `verify.pixelCompliance` (exact `WxH`, locked palette, no `#000000`, semi-transparent/isolated-pixel ratios) and check `.medot/anchor-contract.json` `scaleSpec` tolerances via `verify.anchorCompare({ ..., scaleMeasurements })` when present. For long-running runtime launches, use `monitor.watch({ source: "runtime_process", eventPattern: "process.*", once: true, timeoutMs })` rather than polling status in a loop.
- **Project image paths in reports / `board.submit` outputs**: always include the `RMProject/` prefix (e.g. `RMProject/Graphics/Characters/$name.png`) so Task Board thumbnails resolve cleanly.

## 8. Companion Recipes & Reference Examples

Load copyable deterministic E2E (`native-script` / `headless-script`) and single-turn `core.workspace.code.run` (`callAll`) audit scripts on demand:
`skill.read({ source: "template", owner: "rmva-support", id: "role-qa", reference: "examples/e2e-verification.md" })`

```json
// 1. Launch runtime without overwriting unsaved drafts
{ "targetId": "rmva-godot", "targetRevision": "<from core.runtime.preflight>", "skipSave": true }

// 2. Acquire computer-use session (omit windowTitle so backend matches child PIDs)
{ "pid": 12345, "jobId": "<jobId>", "reason": "Capture title screen, map, and menu probe in one Code Mode script" }

// 3. RECOMMENDED: Run the entire capture + evidence + release + stop flow in ONE core.workspace.code.run call (and save it for reuse!)
{
  "input": { "sessionId": "<sessionId>", "jobId": "<jobId>" },
  "saveAs": {
    "id": "rmva-live-map-esc-probe",
    "description": "Capture title, enter map, probe Esc menu, read runtime evidence, release and stop",
    "tags": ["qa", "rmva", "capture"],
    "inputHint": "{ sessionId, jobId }"
  },
  "source": "const { sessionId, jobId } = input;\nconst batch = await call('verify.computerUse.step', {\n  sessionId,\n  actions: [\n    { kind: 'wait', ms: 2000, label: 'wait-title' },\n    { kind: 'screenshot', label: 'frame1-title' },\n    { kind: 'keyPress', keys: ['Enter'], holdMs: 120, repeat: 2, label: 'press-enter' },\n    { kind: 'wait', ms: 1800, label: 'wait-map' },\n    { kind: 'screenshot', label: 'frame2-map' },\n    { kind: 'keyPress', keys: ['Escape'], holdMs: 120, label: 'press-esc' },\n    { kind: 'wait', ms: 800, label: 'wait-menu' },\n    { kind: 'screenshot', label: 'frame3-menu' }\n  ]\n});\nconst ev = await call('core.runtime.evidence', { jobId });\nawait call('verify.computerUse.release', { sessionId });\nawait call('core.runtime.stop', { jobId });\nreturn { status: batch.status, captures: (batch.captures ?? []).map(c => ({ label: c.label, path: c.path })), evidenceStatus: ev.status, evidenceReason: ev.reason ?? null, hasErrors: ev.hasErrors ?? false };"
}

// 4. On future QA tasks, rerun the saved script in ONE call:
{ "scriptId": "rmva-live-map-esc-probe", "input": { "sessionId": "<sessionId>", "jobId": "<jobId>" } }

// 5. Inspect pixels & deterministically measure sprite height directly outside code.run
{ "path": ".medot/verification/frame2-map.png" }
{ "sourcePath": "RMProject/Graphics/Characters/$hero.png", "grid": { "cols": 3, "rows": 4 }, "alphaThreshold": 16, "referenceHeight": 416, "checkerboard": false }
```
