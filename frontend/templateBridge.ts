import { invoke } from '@tauri-apps/api/core';

/**
 * Client for the RMVA template PROCESS.
 *
 * The editor no longer hosts rvdata2 commands: mruby lives in a separate
 * binary, so these calls are forwarded by the editor's `template_invoke`
 * command over its RPC socket (see `docs/plans/template-process-rpc.md`).
 */
const TEMPLATE_ID = 'rmva';

async function callTemplate<T>(method: string, params: Record<string, unknown>): Promise<T> {
  return invoke<T>('template_invoke', { templateId: TEMPLATE_ID, method, params });
}

/** Parse an `.rvdata2` file into its JSON object graph. */
export async function parseRvdata2<T = unknown>(path: string): Promise<T> {
  return callTemplate<T>('parse_rvdata2', { path });
}

/**
 * Write one `.rvdata2` file.
 *
 * Routed through the BATCH command rather than the template: staging, backup,
 * commit and rollback stay in the editor so a template crash can never leave a
 * half-written file. A single write is just a batch of one.
 */
export async function dumpRvdata2(
  path: string,
  jsonGraph: unknown,
  allowedRoot: string
): Promise<void> {
  await invoke('dump_rvdata2_batch', {
    files: [{ path, jsonGraph }],
    allowedRoot
  });
}
