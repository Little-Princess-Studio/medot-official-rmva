/**
 * RMVA asset landing adapter.
 *
 * Answers, for RPG Maker VX Ace specifically, where a canvas image belongs and
 * what would break once it gets there. The editor core asks; it never learns
 * any of this.
 *
 * Three things about VX Ace make landing hazardous:
 *
 * 1. Graphics are referenced by BARE BASENAME - no folder, no extension - so
 *    `Graphics/Characters/hero.png` is just "hero" to the data files.
 * 2. That namespace is CASE-INSENSITIVE. `Hero.png` and `hero.png` are the same
 *    asset to the engine, even though the filesystem keeps both.
 * 3. A project file SHADOWS the RTP file of the same name (see
 *    `graphicResolver`, which indexes project first). Nothing tells the user;
 *    the official asset simply stops resolving.
 *
 * The third is the one people lose hours to, so it gets its own conflict kind
 * rather than being folded into "file exists".
 */

import { exists, readDir } from '@tauri-apps/plugin-fs';
import { joinPaths, normalizePath } from '@core/utils/path';
import type {
  AssetLandingAsset,
  AssetLandingCommitRequest,
  AssetLandingConflict,
  AssetLandingContext,
  AssetLandingPlan,
  AssetLandingPrecondition,
  AssetLandingPrepareRequest,
  AssetLandingProvider,
  AssetLandingTarget,
  AssetLandingWrite
} from '@core/plugins/types';
import { readRmConf } from './readRmConf';
import { commitLandingFiles, sha256Hex } from '@core/assetLanding/commit';
import { resolveRmvaProjectRoot } from './rmvaProjectRoot';
import { resolveProjectRtpPath } from './rtpResolver';
import {
  AUDIO_TARGETS,
  GRAPHICS_TARGETS,
  type RmvaAssetRoot
} from './assetTargetDefinitions';

export const RMVA_ASSET_LANDING_ID = 'rmva-asset-landing';

const IMAGE_EXT_PATTERN = /\.(png|jpg|jpeg|webp)$/i;
const AUDIO_EXT_PATTERN = /\.(ogg|wma|mp3|wav|mid|midi)$/i;
const IMAGE_MIME_TYPES = ['image/png'] as const;
interface TargetDefinition {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly root: RmvaAssetRoot;
  readonly subfolder: string;
  readonly acceptedMimeTypes: readonly string[];
  readonly extensionPattern: RegExp;
}

const TARGET_DEFINITIONS = [
  ...GRAPHICS_TARGETS.map(([id, subfolder, description]) => ({
    id,
    label: subfolder,
    description,
    root: 'Graphics' as const,
    subfolder,
    acceptedMimeTypes: IMAGE_MIME_TYPES,
    extensionPattern: IMAGE_EXT_PATTERN
  })),
  ...AUDIO_TARGETS.map(([id, subfolder, acceptedMimeTypes]) => ({
    id,
    label: subfolder,
    description: `Audio/${subfolder}`,
    root: 'Audio' as const,
    subfolder,
    acceptedMimeTypes,
    extensionPattern: AUDIO_EXT_PATTERN
  }))
] satisfies readonly TargetDefinition[];

const TARGETS: readonly AssetLandingTarget[] = TARGET_DEFINITIONS.map((target) => ({
  id: target.id,
  label: target.label,
  description: target.description,
  acceptedMimeTypes: target.acceptedMimeTypes,
  pluginData: { root: target.root, subfolder: target.subfolder }
}));

interface FsEntry {
  name?: string;
  isFile?: boolean;
}

function targetFor(targetId: string): TargetDefinition | undefined {
  return TARGET_DEFINITIONS.find((candidate) => candidate.id === targetId);
}

function stripExt(name: string, extensionPattern: RegExp): string {
  return name.replace(extensionPattern, '');
}

/** `<configured RMVA project>/<root>/<subfolder>` - where landed files go. */
async function projectAssetDir(projectPath: string, root: RmvaAssetRoot, subfolder: string): Promise<string> {
  return normalizePath(joinPaths(await resolveRmvaProjectRoot(projectPath), root, subfolder));
}

async function listAssetEntries(dir: string, extensionPattern: RegExp): Promise<FsEntry[]> {
  try {
    const entries = (await readDir(normalizePath(dir))) as FsEntry[];
    return entries.filter(
      (entry) => entry.isFile === true && entry.name !== undefined && extensionPattern.test(entry.name)
    );
  } catch {
    // A subfolder that does not exist yet holds nothing. Distinct from an RTP
    // lookup failure, which is reported rather than swallowed.
    return [];
  }
}

/**
 * The RTP root, or a reason it could not be determined.
 *
 * `absent` and `failed` are deliberately different. A project with no RTP has
 * nothing to shadow, so silence is correct. A lookup that FAILED means we do
 * not know whether shadowing would happen, and reporting no conflict would
 * claim a safety we cannot vouch for.
 */
type RtpLookup =
  | { readonly state: 'found'; readonly path: string }
  | { readonly state: 'absent' }
  | { readonly state: 'failed'; readonly cause: string };

async function lookupRtp(projectPath: string): Promise<RtpLookup> {
  try {
    const conf = await readRmConf(projectPath);
    if (conf === null) return { state: 'absent' };
    const path = await resolveProjectRtpPath(await resolveRmvaProjectRoot(projectPath), conf.rtpPath);
    if (path === '') return { state: 'absent' };
    return { state: 'found', path: normalizePath(path) };
  } catch (error) {
    return { state: 'failed', cause: error instanceof Error ? error.message : String(error) };
  }
}

interface DirectoryIndex {
  /** lowercase basename (no extension) -> actual absolute path */
  readonly byStem: ReadonlyMap<string, string>;
  /**
   * EXACT file name -> absolute path.
   *
   * Deliberately case-sensitive. Landing `hero.png` next to an existing
   * `Hero.png` is not an overwrite: the write would create a second file and
   * the engine would resolve one of them by rules the user cannot see. That
   * has to surface as a collision, so it must not match here.
   */
  readonly byFileName: ReadonlyMap<string, string>;
}

async function indexDirectory(dir: string, extensionPattern: RegExp): Promise<DirectoryIndex> {
  const byStem = new Map<string, string>();
  const byFileName = new Map<string, string>();
  for (const entry of await listAssetEntries(dir, extensionPattern)) {
    if (entry.name === undefined) continue;
    const absolute = normalizePath(joinPaths(dir, entry.name));
    const stem = stripExt(entry.name, extensionPattern).toLowerCase();
    if (!byStem.has(stem)) byStem.set(stem, absolute);
    byFileName.set(entry.name, absolute);
  }
  return { byStem, byFileName };
}

function conflictId(kind: string, assetId: string): string {
  return `${kind}:${assetId}`;
}

/**
 * Plan where each asset goes and what it would disturb.
 *
 * Shared by prepare and commit so the two cannot drift: commit recomputes with
 * this same function rather than trusting what prepare returned.
 */
export async function planRmvaLanding(
  context: AssetLandingContext,
  targetId: string,
  assets: readonly AssetLandingAsset[]
): Promise<AssetLandingPlan> {
  const target = targetFor(targetId);
  if (target === undefined) {
    return {
      contributionId: RMVA_ASSET_LANDING_ID,
      targetId,
      writes: [],
      conflicts: [
        {
          id: conflictId('conflictStateUnknown', 'target'),
          kind: 'conflictStateUnknown',
          severity: 'block',
          message: `'${targetId}' is not a landing target this project supports.`
        }
      ],
      commitBlocked: true
    };
  }

  const destinationDir = await projectAssetDir(context.projectPath, target.root, target.subfolder);
  const projectIndex = await indexDirectory(destinationDir, target.extensionPattern);
  const rtp = await lookupRtp(context.projectPath);
  const rtpIndex =
    rtp.state === 'found'
      ? await indexDirectory(
          normalizePath(joinPaths(rtp.path, target.root, target.subfolder)),
          target.extensionPattern
        )
      : undefined;

  const writes: AssetLandingWrite[] = [];
  const conflicts: AssetLandingConflict[] = [];

  if (rtp.state === 'failed') {
    // Block rather than land blind: we cannot tell whether these files would
    // hide official assets.
    conflicts.push({
      id: conflictId('conflictStateUnknown', 'rtp'),
      kind: 'conflictStateUnknown',
      severity: 'block',
      message: `Could not read this project's RTP path, so shadowing of official assets cannot be checked (${rtp.cause}).`
    });
  }

  for (const asset of assets) {
    if (
      target.id === 'tilesets' &&
      asset.role === 'sidecar' &&
      asset.mimeType === 'application/json' &&
      /\.(tileset|atlas)\.json$/i.test(asset.fileName)
    ) {
      const fileName = asset.fileName;
      const destinationPath = normalizePath(joinPaths(destinationDir, fileName));
      const exactMatch = projectIndex.byFileName.get(fileName);
      const preconditions: AssetLandingPrecondition[] = [];
      if (exactMatch !== undefined) {
        conflicts.push({
          id: conflictId('projectOverwrite', asset.id),
          kind: 'projectOverwrite',
          severity: 'confirm',
          assetId: asset.id,
          destinationPath,
          existingPath: exactMatch,
          message: `Replaces ${fileName} in ${target.root}/${target.subfolder}.`
        });
        preconditions.push({
          kind: 'pathHashEquals',
          path: exactMatch,
          sha256: await sha256Hex(exactMatch)
        });
      }
      writes.push({
        assetId: asset.id,
        destinationPath,
        displayPath: `${target.root}/${target.subfolder}/${fileName}`,
        contents: asset.bytes,
        preconditions
      });
      continue;
    }

    if (!target.acceptedMimeTypes.includes(asset.mimeType)) {
      const hasPrimaryAcceptedImage = assets.some(
        (candidate) => candidate.id !== asset.id && target.acceptedMimeTypes.includes(candidate.mimeType)
      );
      if (asset.role === 'sidecar' && asset.mimeType === 'application/json' && hasPrimaryAcceptedImage) {
        // Optional metadata sidecars (e.g. sheet.json from composeSpriteSheet) are skipped on image-only targets.
        continue;
      }
      conflicts.push({
        id: conflictId('unsupportedMimeType', asset.id),
        kind: 'unsupportedMimeType',
        severity: 'block',
        assetId: asset.id,
        mimeType: asset.mimeType,
        acceptedMimeTypes: target.acceptedMimeTypes,
        message: `${asset.fileName} has MIME type ${asset.mimeType}, but ${target.root}/${target.subfolder} accepts only ${target.acceptedMimeTypes.join(', ')}.`
      });
      continue;
    }

    const fileName = asset.fileName;
    const destinationPath = normalizePath(joinPaths(destinationDir, fileName));
    const preconditions: AssetLandingPrecondition[] = [];

    const exactMatch = projectIndex.byFileName.get(fileName);
    const stemMatch = projectIndex.byStem.get(stripExt(fileName, target.extensionPattern).toLowerCase());

    if (exactMatch !== undefined) {
      conflicts.push({
        id: conflictId('projectOverwrite', asset.id),
        kind: 'projectOverwrite',
        severity: 'confirm',
        assetId: asset.id,
        destinationPath,
        existingPath: exactMatch,
        message: `Replaces ${fileName} in ${target.root}/${target.subfolder}.`
      });
      preconditions.push({
        kind: 'pathHashEquals',
        path: exactMatch,
        sha256: await sha256Hex(exactMatch)
      });
      preconditions.push({
        kind: 'caseFoldNameAvailable',
        directory: destinationDir,
        fileName,
        allowPath: exactMatch
      });
    } else if (stemMatch !== undefined) {
      // Same asset name, different spelling or extension. The engine resolves
      // by stem, so both cannot coexist - and which one wins is not something
      // the user can control. Blocking rather than confirmable: there is no
      // outcome here that does what they meant.
      conflicts.push({
        id: conflictId('projectCaseCollision', asset.id),
        kind: 'projectCaseCollision',
        severity: 'block',
        assetId: asset.id,
        destinationPath,
        existingPath: stemMatch,
        message: `${target.root}/${target.subfolder} already contains ${stemMatch.split('/').pop() ?? stemMatch}, which RPG Maker treats as the same asset as ${fileName}. Rename one of them.`
      });
      preconditions.push({
        kind: 'caseFoldNameAvailable',
        directory: destinationDir,
        fileName
      });
    } else {
      preconditions.push({ kind: 'pathMissing', path: destinationPath });
      preconditions.push({
        kind: 'caseFoldNameAvailable',
        directory: destinationDir,
        fileName
      });
    }

    const shadowed = rtpIndex?.byStem.get(stripExt(fileName, target.extensionPattern).toLowerCase());
    if (shadowed !== undefined) {
      conflicts.push({
        id: conflictId('externalShadow', asset.id),
        kind: 'externalShadow',
        severity: 'confirm',
        assetId: asset.id,
        destinationPath,
        shadowedPath: shadowed,
        message: `Hides the RTP asset ${shadowed.split('/').pop() ?? shadowed}. The official version will stop being used anywhere it appears.`
      });
    }

    writes.push({
      assetId: asset.id,
      destinationPath,
      displayPath: `${target.root}/${target.subfolder}/${fileName}`,
      contents: asset.bytes,
      preconditions
    });
  }

  return {
    contributionId: RMVA_ASSET_LANDING_ID,
    targetId,
    writes,
    conflicts,
    commitBlocked: conflicts.some((conflict) => conflict.severity === 'block')
  };
}

export const rmvaAssetLandingProvider: AssetLandingProvider = {
  contributionId: RMVA_ASSET_LANDING_ID,

  async listTargets(context: AssetLandingContext): Promise<readonly AssetLandingTarget[]> {
    // Only offer subfolders this project can actually receive; a project whose
    // Graphics root is missing is not an RMVA project we should write into.
    const graphicsRoot = normalizePath(joinPaths(await resolveRmvaProjectRoot(context.projectPath), 'Graphics'));
    try {
      if (!(await exists(graphicsRoot))) return [];
    } catch {
      return [];
    }
    return TARGETS;
  },

  async prepareLanding(request: AssetLandingPrepareRequest): Promise<AssetLandingPlan> {
    return planRmvaLanding(request.context, request.targetId, request.assets);
  },

  async commitLanding(request: AssetLandingCommitRequest) {
    return commitLandingFiles(request, planRmvaLanding);
  }
};
