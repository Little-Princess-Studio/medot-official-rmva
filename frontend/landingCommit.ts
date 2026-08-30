/**
 * Commit half of the RMVA landing adapter.
 *
 * Split from the planner because the two have different jobs. Planning is
 * advisory and feeds a dialog; committing is authoritative and must assume the
 * dialog is stale. Everything here exists to make sure a confirmation the user
 * gave several seconds ago cannot authorise a write it never described.
 */

import { invoke } from '@tauri-apps/api/core';
import { readFile } from '@tauri-apps/plugin-fs';
import type {
  AssetLandingAsset,
  AssetLandingCommitRequest,
  AssetLandingCommitResult,
  AssetLandingContext,
  AssetLandingPlan
} from '@core/plugins/types';

export type LandingPlanner = (
  context: AssetLandingContext,
  targetId: string,
  assets: readonly AssetLandingAsset[]
) => Promise<AssetLandingPlan>;

/** SHA-256 of a file on disk, hex-encoded to match what the backend computes. */
export async function sha256Hex(path: string): Promise<string> {
  const bytes = await readFile(path);
  const digest = await crypto.subtle.digest('SHA-256', bytes as unknown as ArrayBuffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export class LandingRejectedError extends Error {
  readonly conflictIds: readonly string[];

  constructor(message: string, conflictIds: readonly string[]) {
    super(message);
    this.name = 'LandingRejectedError';
    this.conflictIds = conflictIds;
  }
}

export async function commitLandingFiles(
  request: AssetLandingCommitRequest,
  plan: LandingPlanner
): Promise<AssetLandingCommitResult> {
  // Recompute rather than trusting the plan the caller saw. This is the whole
  // point of the two-phase split: between the dialog and this call, files can
  // appear, change, or be deleted.
  const fresh = await plan(request.context, request.targetId, request.assets);

  const blocking = fresh.conflicts.filter((conflict) => conflict.severity === 'block');
  if (blocking.length > 0) {
    throw new LandingRejectedError(
      `This landing cannot proceed: ${blocking.map((conflict) => conflict.message).join(' ')}`,
      blocking.map((conflict) => conflict.id)
    );
  }

  const acknowledged = new Set(request.acknowledgedConflictIds);
  const unacknowledged = fresh.conflicts.filter(
    (conflict) => conflict.severity === 'confirm' && !acknowledged.has(conflict.id)
  );
  if (unacknowledged.length > 0) {
    // Either the user never saw these, or they appeared after the dialog was
    // shown. Both mean the confirmation does not cover what is about to happen.
    throw new LandingRejectedError(
      `This landing changed since you reviewed it: ${unacknowledged
        .map((conflict) => conflict.message)
        .join(' ')}`,
      unacknowledged.map((conflict) => conflict.id)
    );
  }

  if (fresh.writes.length === 0) {
    return { written: [] };
  }

  // The backend re-evaluates every precondition under its write lock, so the
  // window between this check and the bytes hitting disk is closed there, not
  // here. Resolving only once it returns means a reported success is real.
  await invoke('asset_landing_commit', {
    projectRoot: request.context.projectPath,
    allowedRoot: request.context.projectPath,
    files: fresh.writes.map((write) => ({
      path: write.destinationPath,
      contents: Array.from(write.contents),
      preconditions: write.preconditions
    }))
  });

  return {
    written: fresh.writes.map((write) => ({
      assetId: write.assetId,
      destinationPath: write.destinationPath
    }))
  };
}
