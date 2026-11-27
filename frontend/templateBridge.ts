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

/** Serialize without writing any project file; core owns the final transaction. */
export async function serializeRvdata2Bytes(jsonGraph: unknown): Promise<Uint8Array> {
  return new Uint8Array(await callTemplate<number[]>('serialize_rvdata2_bytes', { jsonGraph }));
}

/** Defaults instantiated by the backend's actual RGSS3 classes. */
export async function createRmvaSeed(): Promise<Record<string, Record<string, unknown>>> {
  return callTemplate('create_rmva_seed', {});
}
export interface RmvaScriptSection {
  readonly id: number;
  readonly name: string;
  readonly file: string;
  readonly source: string;
}
export async function exportRmvaScripts(path: string): Promise<readonly RmvaScriptSection[]> {
  return callTemplate('export_scripts', { path });
}
export async function packRmvaScripts(baseline: Uint8Array, sections: readonly RmvaScriptSection[]): Promise<Uint8Array> {
  return new Uint8Array(await callTemplate<number[]>('pack_scripts', { baseline: Array.from(baseline), sections }));
}

export interface RmvaDefaultProject {
  readonly installationPath: string;
  readonly files: Readonly<Record<string, readonly number[]>>;
}

export interface RmvaNativeRuntimeFiles {
  readonly executableSource: string;
  readonly files: Readonly<Record<string, readonly number[]>>;
}

export async function readRmvaNativeRuntime(installationPath: string, executablePath?: string): Promise<RmvaNativeRuntimeFiles> {
  return callTemplate('read_rmva_native_runtime', { installationPath, ...(executablePath ? { executablePath } : {}) });
}

/** Read the complete default game from the user's installed VX Ace editor. */
export async function readRmvaDefaultProject(installationPath?: string): Promise<RmvaDefaultProject> {
  return callTemplate('read_rmva_default_project', installationPath ? { installationPath } : {});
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
  await dumpRvdata2Batch([{ path, jsonGraph }], allowedRoot);
}

export async function dumpRvdata2Batch(
  files: readonly { readonly path: string; readonly jsonGraph: unknown }[],
  allowedRoot: string
): Promise<void> {
  await invoke('template_export_batch', {
    templateId: TEMPLATE_ID,
    method: 'dump_rvdata2_serialize',
    files: files.map(({ path, jsonGraph }) => ({ path, payload: { jsonGraph } })),
    allowedRoot
  });
}

/**
 * Resolve an installed RTP's directory by name (e.g. "RPGVXAce").
 *
 * The lookup reads the registry key the VX Ace installer writes, which is RMVA
 * knowledge and so lives in the template rather than the editor core.
 */
export async function detectRtpPath(rtpName: string): Promise<string> {
  return callTemplate<string>('detect_rtp_path', { rtpName });
}

/**
 * The runtime resource supplied by the RMVA template package, or null if the
 * package is incomplete. The process resolves its own install/source location.
 */
export async function getSourceRoot(): Promise<string | null> {
  return callTemplate<string | null>('get_source_root', {});
}
