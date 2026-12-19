# Capability Gap Evidence & Blocker Handoff

**Applies to:** any role (`core.pm`, `rmva-support.programmer`, `rmva-support.artist`, `rmva-support.qa`) when a task requires a capability that does not exist on the platform capability surface — a genuine capability gap, not permission trimming and not a transient failure.

Typical triggers: deleting a file, renaming, creating a new database row, or writing directly to project files; or tools repeatedly returning `not_registered`, `Domain row does not exist`, or an enum that does not contain the target.

## Steps

### 1. Pre-Dispatch Check (PM)

1. Run `capability.dsearch` for the target action using English keywords (for example `"delete file remove unlink"`, `"database row create insert new row"`) and check the catalog fingerprint.
2. Compare against known gaps (no project-file delete, no database row create, no direct project-file write).
3. If a gap is confirmed, do **not** dispatch a card. Report directly to the user: what must be done manually, with an absolute-path list.

### 2. When the Gap Is Hit During Execution (Any Role)

1. **Stop immediately.** Do not run write probes, do not attempt workarounds (overwrite, rename, borrow another row, or fake it with a script patch), and do not retry the same call.
2. **Collect three pieces of evidence:**
   - a) Raw capability search output (`dsearch` result `items: []` plus `coverage`);
   - b) Target-side schema or enum raw text (for example the `database.edit` `table` enum, or `commands.edit` requiring `rowId`);
   - c) Current read state (row count, directory listing, revision) proving the impact scope.
3. Call `board.reportBlocker` with a clear `blockerReason` and paste the raw evidence above into the card. Mark each `ac` as `met` or `blocked`; for actions that did not happen, explicitly state **"not performed"**.

### 3. Handoff Contents

1. The exact manual actions the user must perform, with absolute paths or a concrete checklist.
2. Impact assessment: whether the current demo is blocked.
3. Minimal remediation plan: prefer adding a platform capability; next prefer an existing alternative surface (for example event-page appearance or a Ruby script hook). Explicitly state why borrowed-row or overwrite workarounds are not recommended.
4. Follow-up dispatch items left for PM.

### 4. Evidence Provenance for Missing Read Channels

When the read channel does not return a field (for example a map page's image name), quoting raw text someone else already read must be labeled **"quoted from a PM-approved read-back, not personally read this round"** — never pass it off as a fresh measurement.
