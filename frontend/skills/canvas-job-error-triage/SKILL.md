# Canvas Job Error Triage

**Applies to:** `core.pm`, `rmva-support.qa`, and `rmva-support.artist` when `canvas.run` is accepted (returns `running`) and the job stops in a non-success terminal state whose receipt has no `error` or `message` field.

## 1. Read the Job Receipt and `asset.jobs.inspect`

Record `status`, `completedTargets` / `totalTargets`, and whether any new variant exists.

- `status: "waitingApproval"` is an approval gate, **not** a failure. Immediately proceed to run the next node. **Never** poll with `asset.jobs.wait` (it triggers the stall guard and aborts the entire run). Only at this point may you call `approveCandidate`.
- `status: "blocked"` is an engine preflight interception. It is neither `error` nor `waitingApproval`, and there is no candidate variant (`cnt=0`). Do not call `approveCandidate`, do not wait for approval, and do not blindly retry.
- `status: "error"` with no `error` field: continue to step 2.

## 2. Read the Target Node Error via `canvas.inspect(nodeId)`

The real error message is often present only on the target node's `error` field. If `completedTargets === 0`, the rejection was local or preflight; do not attribute it to a provider port, timeout, or OOM.

## 3. Compare Inputs (Primary Check for `blocked`)

Check each required (`required: true`) input port to see whether it has an incoming edge. If the `prompt` port is required but has no incoming edge (`promptBinding: null`, or the field is absent from `canvas.inspect`), the required prompt is unconnected.

The correct fix is to connect a prompt source edge (for example an asset text node) or write an inline prompt in the form the platform supports. Do not try to change the prompt wording or length to fix this.

## 4. Handle `generation: unknown field` on Update

If `updateNode` with `generation: { ... }` is rejected with `"generation: unknown field"`, use the top-level `recipe: { provider, prompt, size, referenceMode, pipeline, ... }` instead (it writes back the node's `generation` object). After writing, the node's old `error` field is not revalidated automatically; do not treat that stale field as regression evidence.

## 5. Stop Discipline

- For a single card, call `canvas.run` only once and do not retry.
- Once the same `error`/`blocked` has had at least two variables ruled out, stop and report `untested` to PM instead of writing conclusions such as "the prompt is invalid" or "the approach is infeasible".
- To check for side effects, use a read-only before/after diff: variant count / bytes / `selected`, plus `setId` / `epoch` / `revision` / `nodeCount` / `edgeCount`.
